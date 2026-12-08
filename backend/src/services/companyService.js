import mongoose from 'mongoose';
import {
  Company,
  deriveCompanySize,
  deriveIntentTier,
  formatDecimal128,
} from '../models/Company.js';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import { withTransaction } from '../utils/transaction.js';

const COMPANY_SORT_FIELDS = ['name', 'intentScore', 'annualRevenue', 'createdAt', 'updatedAt'];
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const INTENT_TIER_RANGES = Object.freeze({
  Low: { min: 0, max: 39 },
  Medium: { min: 40, max: 69 },
  High: { min: 70, max: 80 },
});

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toCompanyDTO(company) {
  const breakdown = company.intentBreakdown || {};
  return {
    id: company._id.toString(),
    name: company.name,
    domain: company.domain ?? null,
    industry: company.industry ?? null,
    website: company.website ?? null,
    ownerId: company.ownerId ? company.ownerId.toString() : null,
    location: company.location ?? null,
    employeeCount: company.employeeCount ?? null,
    annualRevenue: formatDecimal128(company.annualRevenue),
    companySize: company.companySize ?? null,
    accountStatus: company.accountStatus,
    intentScore: company.intentScore,
    intentTier: deriveIntentTier(company.intentScore),
    intentBreakdown: {
      homepageVisit: breakdown.homepageVisit ?? 0,
      productPageVisit: breakdown.productPageVisit ?? 0,
      pricingPageVisit: breakdown.pricingPageVisit ?? 0,
      brochureDownload: breakdown.brochureDownload ?? 0,
      contactFormSubmission: breakdown.contactFormSubmission ?? 0,
      repeatVisit: breakdown.repeatVisit ?? 0,
    },
    archivedAt: company.archivedAt ? company.archivedAt.toISOString() : null,
    purgeEligibleAt: company.purgeEligibleAt ? company.purgeEligibleAt.toISOString() : null,
    createdAt: company.createdAt.toISOString(),
    updatedAt: company.updatedAt.toISOString(),
  };
}

async function getManagerTeamUserIds(managerId) {
  const teamUsers = await User.find({ managerId }).select('_id').lean();
  return teamUsers.map((member) => member._id);
}

/**
 * Resolve the caller's baseline company visibility filter without leaking out-of-scope records.
 * Sales Manager implements unambiguous T+P scope (direct reports + unassigned pool);
 * self-owned Sales Manager companies remain excluded pending §B11 clarification.
 */
async function buildRoleScopeFilter(caller) {
  if (caller.role === 'Admin' || caller.role === 'Marketing Manager') {
    return {};
  }

  if (caller.role === 'Sales Manager') {
    const teamIds = await getManagerTeamUserIds(caller._id);
    if (teamIds.length === 0) {
      return { ownerId: null };
    }
    return {
      $or: [{ ownerId: { $in: teamIds } }, { ownerId: null }],
    };
  }

  if (caller.role === 'Sales Representative') {
    return { ownerId: caller._id };
  }

  throw new AppError(403, ERROR_CODES.FORBIDDEN, 'You do not have permission to access companies.');
}

async function validateAssignedOwner(ownerId, caller) {
  if (ownerId === null || ownerId === undefined) {
    return null;
  }

  if (caller.role === 'Sales Manager' && String(ownerId) === String(caller._id)) {
    throw new AppError(
      501,
      'NOT_IMPLEMENTED',
      'Sales Manager self-assignment of company ownership is pending §B11 clarification.'
    );
  }

  const targetUser = await User.findById(ownerId).select('role status managerId').lean();
  if (!targetUser || targetUser.status !== 'Active') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'ownerId must reference an Active eligible user.'
    );
  }

  if (caller.role === 'Admin') {
    if (
      targetUser.role !== 'Sales Representative' &&
      targetUser.role !== 'Sales Manager'
    ) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'ownerId must reference an Active Sales Representative or Sales Manager.'
      );
    }
    return targetUser._id;
  }

  if (caller.role === 'Sales Manager') {
    if (
      targetUser.role !== 'Sales Representative' ||
      !targetUser.managerId ||
      String(targetUser.managerId) !== String(caller._id)
    ) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Sales Managers may only assign companies to Active Sales Representatives in their team.'
      );
    }
    return targetUser._id;
  }

  throw new AppError(403, ERROR_CODES.FORBIDDEN, 'You cannot assign company ownership.');
}

function buildIntentFilter(query) {
  let minScore = query.minIntentScore;
  let maxScore = query.maxIntentScore;

  if (query.intentTier) {
    const tierRange = INTENT_TIER_RANGES[query.intentTier];
    minScore = minScore === undefined ? tierRange.min : Math.max(minScore, tierRange.min);
    maxScore = maxScore === undefined ? tierRange.max : Math.min(maxScore, tierRange.max);
  }

  if (minScore === undefined && maxScore === undefined) {
    return null;
  }

  const condition = {};
  if (minScore !== undefined) condition.$gte = minScore;
  if (maxScore !== undefined) condition.$lte = maxScore;
  return { intentScore: condition };
}

function buildCompanyWriteData(body, ownerObjectId) {
  const doc = {
    name: body.name,
    industry: body.industry ?? null,
    website: body.website ?? null,
    accountStatus: body.accountStatus ?? 'Prospect',
    intentScore: 0,
    intentBreakdown: {
      homepageVisit: 0,
      productPageVisit: 0,
      pricingPageVisit: 0,
      brochureDownload: 0,
      contactFormSubmission: 0,
      repeatVisit: 0,
    },
    archivedAt: null,
    archivedBy: null,
    purgeEligibleAt: null,
  };

  if (body.domain !== undefined && body.domain !== null) {
    doc.domain = body.domain;
  }
  if (body.location !== undefined && body.location !== null) {
    doc.location = body.location;
  }
  if (ownerObjectId) {
    doc.ownerId = ownerObjectId;
  }
  if (body.employeeCount !== undefined && body.employeeCount !== null) {
    doc.employeeCount = body.employeeCount;
    doc.companySize = deriveCompanySize(body.employeeCount);
  }
  if (body.annualRevenue !== undefined && body.annualRevenue !== null) {
    doc.annualRevenue = mongoose.Types.Decimal128.fromString(body.annualRevenue);
  }

  return doc;
}

function buildCompanyUpdateOperations(body) {
  const $set = {};
  const $unset = {};

  if ('name' in body) $set.name = body.name;
  if ('industry' in body) $set.industry = body.industry;
  if ('website' in body) $set.website = body.website;
  if ('accountStatus' in body) $set.accountStatus = body.accountStatus;

  if ('domain' in body) {
    if (body.domain === null) $unset.domain = 1;
    else $set.domain = body.domain;
  }

  if ('location' in body) {
    if (body.location === null) $unset.location = 1;
    else $set.location = body.location;
  }

  if ('annualRevenue' in body) {
    if (body.annualRevenue === null) {
      $unset.annualRevenue = 1;
    } else {
      $set.annualRevenue = mongoose.Types.Decimal128.fromString(body.annualRevenue);
    }
  }

  if ('employeeCount' in body) {
    if (body.employeeCount === null) {
      $unset.employeeCount = 1;
      $unset.companySize = 1;
    } else {
      $set.employeeCount = body.employeeCount;
      $set.companySize = deriveCompanySize(body.employeeCount);
    }
  }

  const updateOps = {};
  if (Object.keys($set).length > 0) updateOps.$set = $set;
  if (Object.keys($unset).length > 0) updateOps.$unset = $unset;
  return updateOps;
}

/**
 * Factory for the Companies domain service.
 * `campaignAudienceService` is optional until TASK-011 is implemented; archive/restore
 * fail closed (501 NOT_IMPLEMENTED) when no TASK-011 service is provided.
 */
export function createCompanyService({ campaignAudienceService = null, nowProvider = null } = {}) {
  function getNow(overrideNow) {
    if (overrideNow instanceof Date) return overrideNow;
    if (typeof nowProvider === 'function') return nowProvider();
    return new Date();
  }

  return {
    async listCompanies(query, caller) {
      const wantsArchived = query.archived === 'true';

      if (
        wantsArchived &&
        caller.role !== 'Admin' &&
        caller.role !== 'Sales Manager'
      ) {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'You do not have permission to view archived companies.'
        );
      }

      if (caller.role === 'Sales Representative') {
        if (query.unassigned === 'true') {
          throw new AppError(
            403,
            ERROR_CODES.FORBIDDEN,
            'Sales Representatives cannot query unassigned companies.'
          );
        }
        if (query.ownerId && String(query.ownerId) !== String(caller._id)) {
          throw new AppError(
            403,
            ERROR_CODES.FORBIDDEN,
            'Sales Representatives cannot query companies owned by another user.'
          );
        }
      }

      const { page, pageSize, skip, limit, sortBy, sortDirection, q } =
        parsePaginationQuery(query, {
          allowedSortFields: COMPANY_SORT_FIELDS,
          defaultSortBy: 'createdAt',
          defaultSortOrder: 'desc',
        });

      const clauses = [
        await buildRoleScopeFilter(caller),
        wantsArchived ? { archivedAt: { $ne: null } } : { archivedAt: null },
      ];

      if (query.industry) clauses.push({ industry: query.industry });
      if (query.location) clauses.push({ location: query.location });
      if (query.companySize) clauses.push({ companySize: query.companySize });
      if (query.accountStatus) clauses.push({ accountStatus: query.accountStatus });

      const intentFilter = buildIntentFilter(query);
      if (intentFilter) clauses.push(intentFilter);

      if (query.unassigned === 'true') {
        clauses.push({ ownerId: null });
      } else if (query.unassigned === 'false') {
        clauses.push({ ownerId: { $ne: null } });
      }

      if (query.ownerId && caller.role !== 'Sales Representative') {
        clauses.push({ ownerId: new mongoose.Types.ObjectId(query.ownerId) });
      }

      if (q) {
        const regex = new RegExp(escapeRegex(q), 'i');
        clauses.push({
          $or: [{ name: regex }, { domain: regex }, { location: regex }],
        });
      }

      const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };

      const [companies, totalItems] = await Promise.all([
        Company.find(filter)
          .sort({ [sortBy]: sortDirection, _id: -1 })
          .skip(skip)
          .limit(limit),
        Company.countDocuments(filter),
      ]);

      return {
        items: companies.map(toCompanyDTO),
        pagination: buildPaginationMeta({ page, pageSize, totalItems }),
      };
    },

    async createCompany(body, caller) {
      if (
        caller.role !== 'Admin' &&
        caller.role !== 'Sales Manager' &&
        caller.role !== 'Sales Representative'
      ) {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'You do not have permission to create companies.'
        );
      }

      let resolvedOwnerId = null;
      if (caller.role === 'Sales Representative') {
        if (
          'ownerId' in body &&
          (body.ownerId === null || String(body.ownerId) !== String(caller._id))
        ) {
          throw new AppError(
            403,
            ERROR_CODES.FORBIDDEN,
            'Sales Representatives may only create companies owned by themselves.'
          );
        }
        resolvedOwnerId = caller._id;
      } else if (body.ownerId !== undefined && body.ownerId !== null) {
        resolvedOwnerId = await validateAssignedOwner(body.ownerId, caller);
      }

      const payload = buildCompanyWriteData(body, resolvedOwnerId);

      if (
        campaignAudienceService &&
        typeof campaignAudienceService.recomputeForCompany === 'function'
      ) {
        const now = getNow();
        const created = await withTransaction(async (session) => {
          const [doc] = await Company.create([payload], { session });
          await campaignAudienceService.recomputeForCompany({
            company: doc,
            now,
            session,
          });
          return doc;
        });
        return toCompanyDTO(created);
      }

      const created = await Company.create(payload);
      return toCompanyDTO(created);
    },

    async getCompanyById(companyId, query, caller) {
      const includeArchived = query?.includeArchived === 'true';

      if (
        includeArchived &&
        caller.role !== 'Admin' &&
        caller.role !== 'Sales Manager'
      ) {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'You do not have permission to view archived companies.'
        );
      }

      const clauses = [
        { _id: companyId },
        await buildRoleScopeFilter(caller),
      ];
      if (!includeArchived) {
        clauses.push({ archivedAt: null });
      }

      const company = await Company.findOne({ $and: clauses });
      if (!company) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
      }

      return toCompanyDTO(company);
    },

    async updateCompany(companyId, body, caller) {
      if (
        caller.role !== 'Admin' &&
        caller.role !== 'Sales Manager' &&
        caller.role !== 'Sales Representative'
      ) {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'You do not have permission to update companies.'
        );
      }

      const scopeFilter = await buildRoleScopeFilter(caller);
      const clauses = [{ _id: companyId }, scopeFilter];
      if (caller.role === 'Sales Representative') {
        clauses.push({ archivedAt: null });
      }

      const existing = await Company.findOne({ $and: clauses });
      if (!existing) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
      }

      if (existing.archivedAt !== null) {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          'Archived companies cannot be updated.'
        );
      }

      const previousSize = existing.companySize ?? null;
      const previousIndustry = existing.industry ?? null;
      const previousLocation = existing.location ?? null;

      const updateOps = buildCompanyUpdateOperations(body);

      const audienceRelevantChanged =
        ('industry' in body && (body.industry ?? null) !== previousIndustry) ||
        ('location' in body && (body.location ?? null) !== previousLocation) ||
        ('employeeCount' in body &&
          (body.employeeCount === null ? null : deriveCompanySize(body.employeeCount)) !==
            previousSize);

      if (
        audienceRelevantChanged &&
        campaignAudienceService &&
        typeof campaignAudienceService.recomputeForCompany === 'function'
      ) {
        const now = getNow();
        const updated = await withTransaction(async (session) => {
          const doc = await Company.findOneAndUpdate(
            { _id: existing._id, archivedAt: null },
            updateOps,
            { new: true, runValidators: true, session }
          );
          if (!doc) {
            throw new AppError(
              409,
              ERROR_CODES.CONFLICT,
              'Archived companies cannot be updated.'
            );
          }
          await campaignAudienceService.recomputeForCompany({
            company: doc,
            now,
            session,
          });
          return doc;
        });
        return toCompanyDTO(updated);
      }

      const updated = await Company.findOneAndUpdate(
        { _id: existing._id, archivedAt: null },
        updateOps,
        { new: true, runValidators: true }
      );

      if (!updated) {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          'Archived companies cannot be updated.'
        );
      }

      return toCompanyDTO(updated);
    },

    async assignCompanyOwner(companyId, body, caller) {
      if (caller.role !== 'Admin' && caller.role !== 'Sales Manager') {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'Only Admin and Sales Manager may assign company ownership.'
        );
      }

      const scopeFilter = await buildRoleScopeFilter(caller);
      const existing = await Company.findOne({ $and: [{ _id: companyId }, scopeFilter] });
      if (!existing) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
      }

      if (existing.archivedAt !== null) {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          'Cannot assign ownership for an archived company.'
        );
      }

      const resolvedOwnerId = await validateAssignedOwner(body.ownerId, caller);
      const updateOps = resolvedOwnerId
        ? { $set: { ownerId: resolvedOwnerId } }
        : { $unset: { ownerId: 1 } };

      const updated = await Company.findOneAndUpdate(
        { _id: existing._id, archivedAt: null },
        updateOps,
        { new: true, runValidators: true }
      );

      if (!updated) {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          'Cannot assign ownership for an archived company.'
        );
      }

      return toCompanyDTO(updated);
    },

    async archiveCompany(companyId, caller, options = {}) {
      if (caller.role !== 'Admin' && caller.role !== 'Sales Manager') {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'Only Admin and Sales Manager may archive companies.'
        );
      }

      const scopeFilter = await buildRoleScopeFilter(caller);
      const existing = await Company.findOne({ $and: [{ _id: companyId }, scopeFilter] });
      if (!existing) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
      }

      if (existing.archivedAt !== null) {
        throw new AppError(409, ERROR_CODES.CONFLICT, 'Company is already archived.');
      }

      if (
        !campaignAudienceService ||
        typeof campaignAudienceService.closeCompanyMemberships !== 'function'
      ) {
        throw new AppError(
          501,
          'NOT_IMPLEMENTED',
          'Company archive requires TASK-011 campaignAudienceService to atomically close active CampaignAccounts rows.'
        );
      }

      const now = getNow(options.now);
      const purgeEligibleAt = new Date(now.getTime() + THIRTY_DAYS_MS);

      const archived = await withTransaction(async (session) => {
        const doc = await Company.findOneAndUpdate(
          { _id: existing._id, archivedAt: null },
          {
            $set: {
              archivedAt: now,
              archivedBy: caller._id,
              purgeEligibleAt,
            },
          },
          { new: true, runValidators: true, session }
        );

        if (!doc) {
          throw new AppError(409, ERROR_CODES.CONFLICT, 'Company is already archived.');
        }

        await campaignAudienceService.closeCompanyMemberships({
          companyId: doc._id,
          closedAt: now,
          session,
        });

        return doc;
      });

      return {
        companyId: archived._id.toString(),
        archivedAt: archived.archivedAt.toISOString(),
        archivedBy: archived.archivedBy.toString(),
        purgeEligibleAt: archived.purgeEligibleAt.toISOString(),
      };
    },

    async restoreCompany(companyId, caller, options = {}) {
      if (caller.role !== 'Admin' && caller.role !== 'Sales Manager') {
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'Only Admin and Sales Manager may restore companies.'
        );
      }

      const scopeFilter = await buildRoleScopeFilter(caller);
      const existing = await Company.findOne({ $and: [{ _id: companyId }, scopeFilter] });
      if (!existing) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
      }

      if (existing.archivedAt === null) {
        throw new AppError(409, ERROR_CODES.CONFLICT, 'Company is not archived.');
      }

      const now = getNow(options.now);
      if (
        !existing.purgeEligibleAt ||
        now.getTime() > existing.purgeEligibleAt.getTime()
      ) {
        throw new AppError(
          409,
          ERROR_CODES.CONFLICT,
          'Company archive retention window has expired and cannot be restored.'
        );
      }

      if (
        !campaignAudienceService ||
        typeof campaignAudienceService.recomputeForCompany !== 'function'
      ) {
        throw new AppError(
          501,
          'NOT_IMPLEMENTED',
          'Company restore requires TASK-011 campaignAudienceService to atomically recompute active CampaignAccounts rows.'
        );
      }

      const restored = await withTransaction(async (session) => {
        const doc = await Company.findOneAndUpdate(
          {
            _id: existing._id,
            archivedAt: { $ne: null },
            purgeEligibleAt: { $gte: now },
          },
          {
            $set: {
              archivedAt: null,
              archivedBy: null,
              purgeEligibleAt: null,
            },
          },
          { new: true, runValidators: true, session }
        );

        if (!doc) {
          throw new AppError(
            409,
            ERROR_CODES.CONFLICT,
            'Company cannot be restored because it is active or its retention window has expired.'
          );
        }

        await campaignAudienceService.recomputeForCompany({
          company: doc,
          now,
          session,
        });

        return doc;
      });

      return toCompanyDTO(restored);
    },
  };
}
