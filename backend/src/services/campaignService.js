import { Campaign } from '../models/Campaign.js';
import { CampaignAccount } from '../models/CampaignAccount.js';
import { Company } from '../models/Company.js';
import { LEAD_STATUSES, Lead } from '../models/Lead.js';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES, createValidationError } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import {
  DEFAULT_TIMEZONE,
  compareCalendarDates,
  endOfCalendarDay,
  startOfCalendarDay,
} from '../utils/timezone.js';
import { withTransaction } from '../utils/transaction.js';
import { recomputeForCampaign } from './campaignAudienceService.js';
import {
  createNotificationsForRecipients,
  emitNotificationsPostCommit,
} from './notificationService.js';

const CAMPAIGN_SORT_FIELDS = ['name', 'status', 'startAt', 'endAt', 'createdAt'];

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAppTimeZone(overrideTimeZone) {
  return overrideTimeZone || process.env.APP_TIMEZONE || DEFAULT_TIMEZONE;
}

function isSalesRole(role) {
  return role === 'Sales Manager' || role === 'Sales Representative';
}

function assertAdminOrMarketing(caller) {
  if (caller.role !== 'Admin' && caller.role !== 'Marketing Manager') {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Only Admin and Marketing Manager may perform this campaign action.'
    );
  }
}

function sanitizeAudienceCriteriaForDTO(criteria = {}) {
  const result = {};
  if (criteria.industry !== undefined) result.industry = criteria.industry;
  if (criteria.location !== undefined) result.location = criteria.location;
  if (criteria.minIntentScore !== undefined) result.minIntentScore = criteria.minIntentScore;
  if (criteria.companySize !== undefined) result.companySize = criteria.companySize;
  return result;
}

export function toCampaignMetadataDTO(campaign) {
  return {
    id: campaign._id.toString(),
    name: campaign.name,
    startAt: campaign.startAt.toISOString(),
    endAt: campaign.endAt.toISOString(),
    status: campaign.status,
  };
}

export function toCampaignDTO(campaign) {
  return {
    id: campaign._id.toString(),
    name: campaign.name,
    description: campaign.description ?? null,
    status: campaign.status,
    createdBy: campaign.createdBy.toString(),
    startAt: campaign.startAt.toISOString(),
    endAt: campaign.endAt.toISOString(),
    audienceCriteria: sanitizeAudienceCriteriaForDTO(campaign.audienceCriteria || {}),
    targetMetric: campaign.targetMetric,
    targetValue: campaign.targetValue,
    targetReachedAt: campaign.targetReachedAt ? campaign.targetReachedAt.toISOString() : null,
    purgedEnquiryCount: campaign.purgedEnquiryCount ?? 0,
    purgedConversionCount: campaign.purgedConversionCount ?? 0,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };
}

function projectCampaignForCaller(campaign, caller) {
  return isSalesRole(caller.role) ? toCampaignMetadataDTO(campaign) : toCampaignDTO(campaign);
}

/**
 * Compute live campaign enquiries, conversions, and attributed lead counts.
 */
export async function computeCampaignMetrics({
  campaign,
  session = null,
  timeZone = undefined,
}) {
  const tz = getAppTimeZone(timeZone);
  const startWindow = startOfCalendarDay(campaign.startAt, tz);
  const endWindow = endOfCalendarDay(campaign.endAt, tz);

  const statusAggQuery = Lead.aggregate([
    { $match: { campaignId: campaign._id } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  if (session) statusAggQuery.session(session);

  const enquiryCountQuery = Lead.countDocuments({
    campaignId: campaign._id,
    source: 'website_form',
    createdAt: { $gte: startWindow, $lte: endWindow },
  });
  if (session) enquiryCountQuery.session(session);

  const activeMemberCountQuery = CampaignAccount.countDocuments({
    campaignId: campaign._id,
    leftAt: null,
  });
  if (session) activeMemberCountQuery.session(session);

  const historicalMemberCountQuery = CampaignAccount.countDocuments({
    campaignId: campaign._id,
  });
  if (session) historicalMemberCountQuery.session(session);

  const [
    statusCounts,
    retainedEnquiries,
    activeMemberCount,
    historicalMembershipCount,
  ] = await Promise.all([
    statusAggQuery,
    enquiryCountQuery,
    activeMemberCountQuery,
    historicalMemberCountQuery,
  ]);

  const attributedLeadsByStatus = Object.fromEntries(
    LEAD_STATUSES.map((status) => [status, 0])
  );
  for (const row of statusCounts) {
    if (row._id && Object.hasOwn(attributedLeadsByStatus, row._id)) {
      attributedLeadsByStatus[row._id] = row.count;
    }
  }

  const enquiriesCount = retainedEnquiries + (campaign.purgedEnquiryCount ?? 0);
  const conversionsCount =
    attributedLeadsByStatus.Converted + (campaign.purgedConversionCount ?? 0);
  const conversionRate =
    enquiriesCount === 0
      ? 0
      : Number(((conversionsCount / enquiriesCount) * 100).toFixed(2));

  return {
    activeMemberCount,
    historicalMembershipCount,
    enquiriesCount,
    conversionsCount,
    conversionRate,
    attributedLeadsByStatus,
  };
}

/**
 * Atomically claim `targetReachedAt` when a campaign's targetMetric count >= targetValue,
 * persisting `campaign_target_reached` notifications inside `session` and returning post-commit payloads.
 */
export async function evaluateAndClaimCampaignTarget({
  campaignId,
  now = new Date(),
  session = null,
  timeZone = undefined,
}) {
  const campaignQuery = Campaign.findById(campaignId);
  if (session) campaignQuery.session(session);
  const campaign = await campaignQuery;

  if (!campaign || campaign.targetReachedAt) {
    return [];
  }

  const metrics = await computeCampaignMetrics({ campaign, session, timeZone });
  const currentCount =
    campaign.targetMetric === 'conversions'
      ? metrics.conversionsCount
      : metrics.enquiriesCount;

  if (currentCount < campaign.targetValue) {
    return [];
  }

  const claimed = await Campaign.findOneAndUpdate(
    { _id: campaign._id, targetReachedAt: { $exists: false } },
    { $set: { targetReachedAt: now } },
    { returnDocument: 'after', session: session || undefined }
  );

  if (!claimed) {
    return [];
  }

  const creatorQuery = User.findById(claimed.createdBy).select('status');
  if (session) creatorQuery.session(session);
  const creator = await creatorQuery.lean();

  const marketingManagersQuery = User.find({
    status: 'Active',
    role: 'Marketing Manager',
  }).select('_id');
  if (session) marketingManagersQuery.session(session);
  const marketingManagers = await marketingManagersQuery.lean();

  const recipientSet = new Set(marketingManagers.map((u) => u._id.toString()));
  if (creator && creator.status === 'Active') {
    recipientSet.add(creator._id.toString());
  }

  const recipients = Array.from(recipientSet);
  if (recipients.length === 0) {
    return [];
  }

  const created = await createNotificationsForRecipients(
    recipients.map((recipientId) => ({
      recipientId,
      type: 'campaign_target_reached',
      title: 'Campaign target reached',
      message: `Campaign "${claimed.name}" reached its ${claimed.targetMetric} target (${claimed.targetValue}).`,
      entityType: 'Campaign',
      entityId: claimed._id,
    })),
    { session }
  );

  return created.map((notification, index) => ({
    recipientId: recipients[index],
    notification,
  }));
}

/**
 * Resolve the single matching Active campaign for a website-form submission using B4 tie-breaking:
 * active CampaignAccounts membership + inclusive APP_TIMEZONE calendar-date window,
 * ordered by earliest `startAt`, then earliest `createdAt`.
 */
export async function resolveWebsiteFormCampaignForCompany({
  companyId,
  submissionDate = new Date(),
  session = null,
  timeZone = undefined,
}) {
  const tz = getAppTimeZone(timeZone);

  const membershipQuery = CampaignAccount.find({
    companyId,
    leftAt: null,
  }).select('campaignId');
  if (session) membershipQuery.session(session);
  const activeMemberships = await membershipQuery.lean();

  if (activeMemberships.length === 0) {
    return null;
  }

  const activeCampaignIds = activeMemberships.map((m) => m.campaignId);
  const campaignsQuery = Campaign.find({
    _id: { $in: activeCampaignIds },
    status: 'Active',
  }).sort({ startAt: 1, createdAt: 1, _id: 1 });
  if (session) campaignsQuery.session(session);
  const candidates = await campaignsQuery.lean();

  for (const campaign of candidates) {
    const startsOk = compareCalendarDates(campaign.startAt, submissionDate, tz) <= 0;
    const endsOk = compareCalendarDates(submissionDate, campaign.endAt, tz) <= 0;
    if (startsOk && endsOk) {
      return campaign;
    }
  }

  return null;
}

export async function listCampaigns(query, caller) {
  if (isSalesRole(caller.role) && query.targetMetric !== undefined) {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Sales roles cannot filter campaigns by targetMetric.'
    );
  }

  const { page, pageSize, skip, limit, sortBy, sortDirection, q } =
    parsePaginationQuery(query, {
      allowedSortFields: CAMPAIGN_SORT_FIELDS,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });

  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.targetMetric) filter.targetMetric = query.targetMetric;
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    filter.name = regex;
  }

  const [campaigns, totalItems] = await Promise.all([
    Campaign.find(filter)
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit),
    Campaign.countDocuments(filter),
  ]);

  return {
    items: campaigns.map((c) => projectCampaignForCaller(c, caller)),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}

export async function createCampaign(body, caller, { timeZone } = {}) {
  assertAdminOrMarketing(caller);

  const tz = getAppTimeZone(timeZone);
  if (compareCalendarDates(body.startAt, body.endAt, tz) > 0) {
    throw createValidationError({
      endAt: ['endAt must be on or after startAt.'],
    });
  }

  const now = new Date();
  const payload = {
    name: body.name,
    description: body.description ?? null,
    status: body.status ?? 'Draft',
    createdBy: caller._id,
    startAt: startOfCalendarDay(body.startAt, tz),
    endAt: endOfCalendarDay(body.endAt, tz),
    audienceCriteria: body.audienceCriteria ?? {},
    targetMetric: body.targetMetric,
    targetValue: body.targetValue,
  };

  if (payload.status === 'Active') {
    const created = await withTransaction(async (session) => {
      const [doc] = await Campaign.create([payload], { session });
      await recomputeForCampaign({ campaign: doc, now, session });
      return doc;
    });
    return toCampaignDTO(created);
  }

  const created = await Campaign.create(payload);
  return toCampaignDTO(created);
}

export async function getCampaignById(campaignId, caller) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Campaign not found.');
  }
  return projectCampaignForCaller(campaign, caller);
}

export async function updateCampaign(
  campaignId,
  body,
  caller,
  { socketService, timeZone } = {}
) {
  assertAdminOrMarketing(caller);

  const existing = await Campaign.findById(campaignId);
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Campaign not found.');
  }

  const tz = getAppTimeZone(timeZone);
  const nextStartInput = 'startAt' in body ? body.startAt : existing.startAt;
  const nextEndInput = 'endAt' in body ? body.endAt : existing.endAt;

  if (compareCalendarDates(nextStartInput, nextEndInput, tz) > 0) {
    throw createValidationError({
      endAt: ['endAt must be on or after startAt.'],
    });
  }

  const updateFields = {};
  if ('name' in body) updateFields.name = body.name;
  if ('description' in body) updateFields.description = body.description;
  if ('status' in body) updateFields.status = body.status;
  if ('startAt' in body) updateFields.startAt = startOfCalendarDay(body.startAt, tz);
  if ('endAt' in body) updateFields.endAt = endOfCalendarDay(body.endAt, tz);
  if ('audienceCriteria' in body) {
    updateFields.audienceCriteria = body.audienceCriteria;
  }
  if ('targetMetric' in body) updateFields.targetMetric = body.targetMetric;
  if ('targetValue' in body) updateFields.targetValue = body.targetValue;

  const audienceOrLifecycleChanged =
    'status' in body ||
    'audienceCriteria' in body ||
    'startAt' in body ||
    'endAt' in body;
  const targetConfigChanged =
    ('targetMetric' in body || 'targetValue' in body) && !existing.targetReachedAt;

  const now = new Date();
  const pendingNotifications = [];

  const updated = await withTransaction(async (session) => {
    const doc = await Campaign.findOneAndUpdate(
      { _id: existing._id },
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true, session }
    );
    if (!doc) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Campaign not found.');
    }

    if (audienceOrLifecycleChanged) {
      await recomputeForCampaign({ campaign: doc, now, session });
    }

    if (targetConfigChanged) {
      const targetNotifs = await evaluateAndClaimCampaignTarget({
        campaignId: doc._id,
        now,
        session,
        timeZone: tz,
      });
      pendingNotifications.push(...targetNotifs);
      if (targetNotifs.length > 0) {
        const refreshed = await Campaign.findById(doc._id).session(session);
        return refreshed || doc;
      }
    }

    return doc;
  });

  emitNotificationsPostCommit(pendingNotifications, { socketService });
  return toCampaignDTO(updated);
}

export async function deleteCampaign(campaignId, caller) {
  assertAdminOrMarketing(caller);

  await withTransaction(async (session) => {
    const campaign = await Campaign.findById(campaignId).session(session);
    if (!campaign) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Campaign not found.');
    }

    if (campaign.status !== 'Draft') {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Only Draft campaigns can be deleted.'
      );
    }

    const hasAttributedLead = await Lead.exists({ campaignId: campaign._id }).session(
      session
    );
    if (hasAttributedLead) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Campaigns with attributed leads cannot be deleted.'
      );
    }

    await CampaignAccount.deleteMany({ campaignId: campaign._id }, { session });
    await Campaign.deleteOne({ _id: campaign._id }, { session });
  });

  return { deletedCampaignId: String(campaignId) };
}

export async function listCampaignMembers(campaignId, query, caller) {
  assertAdminOrMarketing(caller);

  const campaignExists = await Campaign.exists({ _id: campaignId });
  if (!campaignExists) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Campaign not found.');
  }

  const { page, pageSize, skip, limit, sortDirection } = parsePaginationQuery(
    {
      page: query.page,
      pageSize: query.pageSize,
      sortBy: 'joinedAt',
      sortOrder: query.sortOrder ?? 'desc',
    },
    {
      allowedSortFields: ['joinedAt'],
      defaultSortBy: 'joinedAt',
      defaultSortOrder: 'desc',
    }
  );

  const filter = { campaignId };
  if (query.activeOnly === 'true') {
    filter.leftAt = null;
  }

  const [rows, totalItems] = await Promise.all([
    CampaignAccount.find(filter)
      .sort({ joinedAt: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    CampaignAccount.countDocuments(filter),
  ]);

  const companyIds = Array.from(new Set(rows.map((r) => r.companyId.toString())));
  const existingCompanies =
    companyIds.length > 0
      ? await Company.find({ _id: { $in: companyIds } }).select('_id').lean()
      : [];
  const existingCompanySet = new Set(
    existingCompanies.map((c) => c._id.toString())
  );

  return {
    items: rows.map((row) => ({
      id: row._id.toString(),
      campaignId: row.campaignId.toString(),
      companyId: row.companyId.toString(),
      companyNameSnapshot: row.companyNameSnapshot,
      joinedAt: row.joinedAt.toISOString(),
      leftAt: row.leftAt ? row.leftAt.toISOString() : null,
      isActiveMember: row.leftAt === null,
      isCompanyPurged: !existingCompanySet.has(row.companyId.toString()),
    })),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}

export async function getCampaignReport(campaignId, caller, { timeZone } = {}) {
  assertAdminOrMarketing(caller);

  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Campaign not found.');
  }

  const metrics = await computeCampaignMetrics({ campaign, timeZone });

  return {
    campaignId: campaign._id.toString(),
    name: campaign.name,
    status: campaign.status,
    startAt: campaign.startAt.toISOString(),
    endAt: campaign.endAt.toISOString(),
    targetMetric: campaign.targetMetric,
    targetValue: campaign.targetValue,
    targetReached: Boolean(campaign.targetReachedAt),
    targetReachedAt: campaign.targetReachedAt
      ? campaign.targetReachedAt.toISOString()
      : null,
    activeMemberCount: metrics.activeMemberCount,
    historicalMembershipCount: metrics.historicalMembershipCount,
    enquiriesCount: metrics.enquiriesCount,
    conversionsCount: metrics.conversionsCount,
    conversionRate: metrics.conversionRate,
    attributedLeadsByStatus: metrics.attributedLeadsByStatus,
  };
}
