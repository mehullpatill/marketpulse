import mongoose from 'mongoose';
import { Campaign } from '../models/Campaign.js';
import { Company } from '../models/Company.js';
import { LEAD_STATUSES, Lead } from '../models/Lead.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import {
  DEFAULT_TIMEZONE,
  endOfCalendarDay,
  startOfCalendarDay,
} from '../utils/timezone.js';
import { computeCampaignMetrics } from './campaignService.js';

function getCallerId(caller) {
  return (caller._id ?? caller.id).toString();
}

function toObjectId(id) {
  return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
}

function resolveNow(options = {}) {
  if (options.now instanceof Date) return options.now;
  if (typeof options.nowProvider === 'function') return options.nowProvider();
  return new Date();
}

function parseDateBounds(query = {}, timeZone = DEFAULT_TIMEZONE) {
  return {
    fromDate: query.from ? startOfCalendarDay(query.from, timeZone) : null,
    toDate: query.to ? endOfCalendarDay(query.to, timeZone) : null,
  };
}

function buildDateRangeFilter(field, { fromDate, toDate }) {
  if (!fromDate && !toDate) return {};
  const range = {};
  if (fromDate) range.$gte = fromDate;
  if (toDate) range.$lte = toDate;
  return { [field]: range };
}

/**
 * Parse a non-negative Decimal128 / decimal string / finite number into an exact
 * `{ scaled: BigInt, scale: number }` representation without truncation or floating-point loss.
 */
export function parseExactDecimal(value) {
  if (value === null || value === undefined) {
    return { scaled: 0n, scale: 0 };
  }

  let raw;
  if (typeof value === 'object' && typeof value.toString === 'function') {
    raw = value.toString().trim();
  } else if (typeof value === 'string') {
    raw = value.trim();
  } else if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid non-finite monetary value: ${value}`);
    }
    raw = value.toString();
  } else {
    throw new Error(`Unsupported monetary value type: ${typeof value}`);
  }

  if (raw.length === 0) {
    throw new Error('Monetary value cannot be an empty string.');
  }

  const standardMatch = /^(\d+)(?:\.(\d+))?$/.exec(raw);
  if (standardMatch) {
    const intPart = standardMatch[1];
    const fracPart = standardMatch[2] || '';
    return {
      scaled: BigInt(`${intPart}${fracPart}`),
      scale: fracPart.length,
    };
  }

  const sciMatch = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(raw);
  if (sciMatch) {
    const intPart = sciMatch[1];
    const fracPart = sciMatch[2] || '';
    const exp = Number.parseInt(sciMatch[3], 10) - fracPart.length;
    const digits = BigInt(`${intPart}${fracPart}`);
    if (exp >= 0) {
      return {
        scaled: digits * (10n ** BigInt(exp)),
        scale: 0,
      };
    }
    return {
      scaled: digits,
      scale: -exp,
    };
  }

  throw new Error(`Unsupported monetary decimal representation: "${raw}"`);
}

export function addExactDecimals(left, right) {
  const targetScale = Math.max(left.scale, right.scale);
  const leftAligned = left.scaled * (10n ** BigInt(targetScale - left.scale));
  const rightAligned = right.scaled * (10n ** BigInt(targetScale - right.scale));
  return {
    scaled: leftAligned + rightAligned,
    scale: targetScale,
  };
}

export function formatExactDecimal({ scaled, scale }) {
  const safeScaled = scaled < 0n ? 0n : scaled;
  const digits = safeScaled.toString().padStart(scale + 1, '0');
  const splitIdx = digits.length - scale;
  const intPart = digits.slice(0, splitIdx);
  const fracPart = digits.slice(splitIdx);

  if (scale === 0) {
    return `${intPart}.00`;
  }
  if (scale === 1) {
    return `${intPart}.${fracPart}0`;
  }
  return `${intPart}.${fracPart}`;
}

export function computeWinRate(convertedCount, lostCount) {
  const closed = convertedCount + lostCount;
  if (closed === 0) return 0;
  return Number(((convertedCount / closed) * 100).toFixed(2));
}

/**
 * Aggregate a Map<currency|null, { scaled: BigInt, scale: number }> into B9 scalar + per-currency breakdown.
 */
export function summarizeMonetaryBuckets(bucketMap) {
  const entries = Array.from(bucketMap.entries()).sort(([a], [b]) => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a.localeCompare(b);
  });

  const byCurrency = entries.map(([currency, exactDecimal]) => ({
    currency,
    amount: formatExactDecimal(exactDecimal),
  }));

  if (byCurrency.length === 0) {
    return {
      scalarAmount: '0.00',
      currency: null,
      byCurrency: [],
    };
  }

  if (byCurrency.length === 1) {
    return {
      scalarAmount: byCurrency[0].amount,
      currency: byCurrency[0].currency,
      byCurrency,
    };
  }

  return {
    scalarAmount: null,
    currency: null,
    byCurrency,
  };
}

function addToBucket(bucketMap, currency, exactDecimal) {
  const key = currency ?? null;
  const existing = bucketMap.get(key) ?? { scaled: 0n, scale: 0 };
  bucketMap.set(key, addExactDecimals(existing, exactDecimal));
}

function assertSalesAnalyticsRole(caller) {
  if (
    !caller ||
    (caller.role !== 'Admin' &&
      caller.role !== 'Sales Manager' &&
      caller.role !== 'Sales Representative')
  ) {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'You do not have permission to access sales analytics.'
    );
  }
}

function assertMarketingAnalyticsRole(caller) {
  if (
    !caller ||
    (caller.role !== 'Admin' &&
      caller.role !== 'Sales Manager' &&
      caller.role !== 'Marketing Manager')
  ) {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'You do not have permission to access marketing analytics.'
    );
  }
}

export async function getSalesAnalytics(query = {}, caller, options = {}) {
  assertSalesAnalyticsRole(caller);

  const timeZone = options.timeZone || DEFAULT_TIMEZONE;
  const now = resolveNow(options);
  const todayStart = startOfCalendarDay(now, timeZone);
  const dateBounds = parseDateBounds(query, timeZone);
  const callerId = getCallerId(caller);
  const callerObjectId = toObjectId(callerId);

  let scope = 'own';
  let directReportUsers = [];
  let teamAssigneeObjectIds = [callerObjectId];

  if (caller.role === 'Admin') {
    scope = 'global';
  } else if (caller.role === 'Sales Manager') {
    scope = 'team';
    directReportUsers = await User.find({
      managerId: callerObjectId,
      role: 'Sales Representative',
    })
      .select('_id name role')
      .sort({ name: 1, _id: 1 })
      .lean();
    teamAssigneeObjectIds = [
      callerObjectId,
      ...directReportUsers.map((u) => u._id),
    ];
  }

  // 1. Company summary (current active snapshot, strict role scope)
  const companyMatch = { archivedAt: null };
  if (caller.role === 'Sales Manager') {
    companyMatch.ownerId = { $in: teamAssigneeObjectIds };
  } else if (caller.role === 'Sales Representative') {
    companyMatch.ownerId = callerObjectId;
  }

  const companyAggPromise = Company.aggregate([
    { $match: companyMatch },
    {
      $project: {
        tier: {
          $switch: {
            branches: [
              { case: { $gte: ['$intentScore', 70] }, then: 'High' },
              { case: { $gte: ['$intentScore', 40] }, then: 'Medium' },
            ],
            default: 'Low',
          },
        },
      },
    },
    { $group: { _id: '$tier', count: { $sum: 1 } } },
  ]);

  // 2. Lead summary + per-rep Lead stats (strict assignedTo scope + active Company)
  const leadMatch = {
    ...buildDateRangeFilter('createdAt', dateBounds),
  };
  if (caller.role === 'Sales Manager') {
    leadMatch.assignedTo = { $in: teamAssigneeObjectIds };
  } else if (caller.role === 'Sales Representative') {
    leadMatch.assignedTo = callerObjectId;
  }

  const leadAggPromise = Lead.aggregate([
    { $match: leadMatch },
    {
      $lookup: {
        from: 'companies',
        localField: 'companyId',
        foreignField: '_id',
        as: 'company',
      },
    },
    { $unwind: '$company' },
    { $match: { 'company.archivedAt': null } },
    {
      $group: {
        _id: {
          assignedTo: '$assignedTo',
          status: '$status',
          currency: '$currency',
        },
        count: { $sum: 1 },
        amount: { $sum: '$estimatedValue' },
      },
    },
  ]);

  // 3. Task summary + per-rep Task stats (strict assignedTo scope + active Company)
  const taskMatch = {
    ...buildDateRangeFilter('dueAt', dateBounds),
  };
  if (caller.role === 'Sales Manager') {
    taskMatch.assignedTo = { $in: teamAssigneeObjectIds };
  } else if (caller.role === 'Sales Representative') {
    taskMatch.assignedTo = callerObjectId;
  }

  const taskAggPromise = Task.aggregate([
    { $match: taskMatch },
    {
      $lookup: {
        from: 'companies',
        localField: 'companyId',
        foreignField: '_id',
        as: 'company',
      },
    },
    { $unwind: '$company' },
    { $match: { 'company.archivedAt': null } },
    {
      $group: {
        _id: {
          assignedTo: '$assignedTo',
          status: '$status',
          isOverdue: {
            $and: [
              { $in: ['$status', ['Pending', 'In Progress']] },
              { $lt: ['$dueAt', todayStart] },
            ],
          },
        },
        count: { $sum: 1 },
      },
    },
  ]);

  const adminRepsPromise =
    caller.role === 'Admin'
      ? User.find({ role: 'Sales Representative' })
          .select('_id name role')
          .sort({ name: 1, _id: 1 })
          .lean()
      : Promise.resolve(null);

  const [companyRows, leadRows, taskRows, adminReps] = await Promise.all([
    companyAggPromise,
    leadAggPromise,
    taskAggPromise,
    adminRepsPromise,
  ]);

  // Build companySummary
  const intentTierCounts = { Low: 0, Medium: 0, High: 0 };
  let totalActive = 0;
  for (const row of companyRows) {
    if (row._id && Object.hasOwn(intentTierCounts, row._id)) {
      intentTierCounts[row._id] = row.count;
      totalActive += row.count;
    }
  }

  // Build leadSummary and per-rep lead accumulators
  const byStatus = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]));
  let leadsTotal = 0;
  const totalEstimatedBuckets = new Map();
  const convertedBuckets = new Map();
  const repLeadStats = new Map();

  for (const row of leadRows) {
    const status = row._id.status;
    const currency = row._id.currency ?? null;
    const assigneeId = row._id.assignedTo ? row._id.assignedTo.toString() : null;
    const count = row.count;
    const exactAmount = parseExactDecimal(row.amount);

    if (Object.hasOwn(byStatus, status)) {
      byStatus[status] += count;
    }
    leadsTotal += count;
    addToBucket(totalEstimatedBuckets, currency, exactAmount);
    if (status === 'Converted') {
      addToBucket(convertedBuckets, currency, exactAmount);
    }

    if (assigneeId) {
      if (!repLeadStats.has(assigneeId)) {
        repLeadStats.set(assigneeId, {
          leadsTotal: 0,
          convertedLeads: 0,
          lostLeads: 0,
          convertedBuckets: new Map(),
        });
      }
      const repEntry = repLeadStats.get(assigneeId);
      repEntry.leadsTotal += count;
      if (status === 'Converted') {
        repEntry.convertedLeads += count;
        addToBucket(repEntry.convertedBuckets, currency, exactAmount);
      } else if (status === 'Lost') {
        repEntry.lostLeads += count;
      }
    }
  }

  const totalMonetary = summarizeMonetaryBuckets(totalEstimatedBuckets);
  const convertedMonetary = summarizeMonetaryBuckets(convertedBuckets);

  // Build taskSummary and per-rep task accumulators
  const taskSummary = { pending: 0, inProgress: 0, completed: 0, overdue: 0 };
  const repTaskStats = new Map();

  for (const row of taskRows) {
    const status = row._id.status;
    const isOverdue = Boolean(row._id.isOverdue);
    const assigneeId = row._id.assignedTo ? row._id.assignedTo.toString() : null;
    const count = row.count;

    if (status === 'Completed') {
      taskSummary.completed += count;
    } else if (isOverdue) {
      taskSummary.overdue += count;
    } else if (status === 'Pending') {
      taskSummary.pending += count;
    } else if (status === 'In Progress') {
      taskSummary.inProgress += count;
    }

    if (assigneeId) {
      if (!repTaskStats.has(assigneeId)) {
        repTaskStats.set(assigneeId, { tasksCompleted: 0, tasksOverdue: 0 });
      }
      const repTask = repTaskStats.get(assigneeId);
      if (status === 'Completed') {
        repTask.tasksCompleted += count;
      } else if (isOverdue) {
        repTask.tasksOverdue += count;
      }
    }
  }

  const responseData = {
    scope,
    companySummary: {
      totalActive,
      intentTierCounts,
    },
    leadSummary: {
      total: leadsTotal,
      byStatus,
      totalEstimatedValue: totalMonetary.scalarAmount,
      totalEstimatedCurrency: totalMonetary.currency,
      totalEstimatedValueByCurrency: totalMonetary.byCurrency,
      convertedValue: convertedMonetary.scalarAmount,
      convertedCurrency: convertedMonetary.currency,
      convertedValueByCurrency: convertedMonetary.byCurrency,
      winRate: computeWinRate(byStatus.Converted, byStatus.Lost),
    },
    taskSummary,
  };

  if (caller.role === 'Admin' || caller.role === 'Sales Manager') {
    const repUsers = caller.role === 'Admin' ? adminReps : directReportUsers;
    responseData.repPerformance = repUsers.map((rep) => {
      const uid = rep._id.toString();
      const lStats = repLeadStats.get(uid) || {
        leadsTotal: 0,
        convertedLeads: 0,
        lostLeads: 0,
        convertedBuckets: new Map(),
      };
      const tStats = repTaskStats.get(uid) || {
        tasksCompleted: 0,
        tasksOverdue: 0,
      };
      const repConverted = summarizeMonetaryBuckets(lStats.convertedBuckets);

      return {
        userId: uid,
        name: rep.name,
        role: rep.role,
        leadsTotal: lStats.leadsTotal,
        convertedLeads: lStats.convertedLeads,
        convertedValue: repConverted.scalarAmount,
        convertedCurrency: repConverted.currency,
        convertedValueByCurrency: repConverted.byCurrency,
        winRate: computeWinRate(lStats.convertedLeads, lStats.lostLeads),
        tasksCompleted: tStats.tasksCompleted,
        tasksOverdue: tStats.tasksOverdue,
      };
    });
  }

  return responseData;
}

export async function getMarketingAnalytics(query = {}, caller, options = {}) {
  assertMarketingAnalyticsRole(caller);

  const timeZone = options.timeZone || DEFAULT_TIMEZONE;
  const dateBounds = parseDateBounds(query, timeZone);

  // 1. Campaign totals across all statuses
  const campaignTotalsAgg = Campaign.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  // 2. Active campaigns (schedule overlap when date filters provided)
  const activeCampaignFilter = { status: 'Active' };
  if (dateBounds.toDate) {
    activeCampaignFilter.startAt = { $lte: dateBounds.toDate };
  }
  if (dateBounds.fromDate) {
    activeCampaignFilter.endAt = { $gte: dateBounds.fromDate };
  }
  const activeCampaignsQuery = Campaign.find(activeCampaignFilter)
    .sort({ startAt: 1, _id: 1 })
    .lean();

  // 3. Attributed leads by status (filtered by Lead.createdAt when date filters provided)
  const attributedLeadMatch = {
    campaignId: { $ne: null },
    ...buildDateRangeFilter('createdAt', dateBounds),
  };
  const attributedLeadsAgg = Lead.aggregate([
    { $match: attributedLeadMatch },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  // 4. Current snapshot of active high-intent Companies (intentScore >= 70)
  const highIntentCountQuery = Company.countDocuments({
    archivedAt: null,
    intentScore: { $gte: 70 },
  });

  const [
    campaignStatusRows,
    activeCampaignDocs,
    attributedLeadRows,
    highIntentCompanyCount,
  ] = await Promise.all([
    campaignTotalsAgg,
    activeCampaignsQuery,
    attributedLeadsAgg,
    highIntentCountQuery,
  ]);

  const campaignTotals = {
    total: 0,
    draft: 0,
    active: 0,
    completed: 0,
  };
  for (const row of campaignStatusRows) {
    if (row._id === 'Draft') campaignTotals.draft = row.count;
    else if (row._id === 'Active') campaignTotals.active = row.count;
    else if (row._id === 'Completed') campaignTotals.completed = row.count;
    campaignTotals.total += row.count;
  }

  const activeCampaigns = await Promise.all(
    activeCampaignDocs.map(async (campaign) => {
      const metrics = await computeCampaignMetrics({ campaign, timeZone });
      return {
        id: campaign._id.toString(),
        name: campaign.name,
        startAt: campaign.startAt.toISOString(),
        endAt: campaign.endAt.toISOString(),
        targetMetric: campaign.targetMetric,
        targetValue: campaign.targetValue,
        enquiriesCount: metrics.enquiriesCount,
        conversionsCount: metrics.conversionsCount,
        conversionRate: metrics.conversionRate,
        targetReached: Boolean(campaign.targetReachedAt),
      };
    })
  );

  const attributedLeadsByStatus = Object.fromEntries(
    LEAD_STATUSES.map((status) => [status, 0])
  );
  for (const row of attributedLeadRows) {
    if (row._id && Object.hasOwn(attributedLeadsByStatus, row._id)) {
      attributedLeadsByStatus[row._id] = row.count;
    }
  }

  return {
    campaignTotals,
    activeCampaigns,
    attributedLeadsByStatus,
    highIntentCompanyCount,
  };
}
