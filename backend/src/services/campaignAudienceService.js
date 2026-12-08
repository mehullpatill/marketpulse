import { Campaign } from '../models/Campaign.js';
import { CampaignAccount } from '../models/CampaignAccount.js';
import { Company } from '../models/Company.js';

export function doesCompanyMatchCriteria(company, criteria = {}) {
  if (!company || company.archivedAt !== null) {
    return false;
  }

  if (criteria.industry !== undefined && criteria.industry !== null) {
    if (company.industry !== criteria.industry) {
      return false;
    }
  }

  if (criteria.location !== undefined && criteria.location !== null) {
    if (company.location !== criteria.location) {
      return false;
    }
  }

  if (criteria.companySize !== undefined && criteria.companySize !== null) {
    if (company.companySize !== criteria.companySize) {
      return false;
    }
  }

  if (criteria.minIntentScore !== undefined && criteria.minIntentScore !== null) {
    if (Number(company.intentScore || 0) < criteria.minIntentScore) {
      return false;
    }
  }

  return true;
}

export function buildMatchingCompanyFilter(criteria = {}) {
  const filter = { archivedAt: null };
  if (criteria.industry !== undefined && criteria.industry !== null) {
    filter.industry = criteria.industry;
  }
  if (criteria.location !== undefined && criteria.location !== null) {
    filter.location = criteria.location;
  }
  if (criteria.companySize !== undefined && criteria.companySize !== null) {
    filter.companySize = criteria.companySize;
  }
  if (criteria.minIntentScore !== undefined && criteria.minIntentScore !== null) {
    filter.intentScore = { $gte: criteria.minIntentScore };
  }
  return filter;
}

/**
 * Close all active CampaignAccount rows for a company (used on company archive).
 */
export async function closeCompanyMemberships({
  companyId,
  closedAt = new Date(),
  session = null,
}) {
  await CampaignAccount.updateMany(
    { companyId, leftAt: null },
    { $set: { leftAt: closedAt } },
    session ? { session } : {}
  );
}

/**
 * Refresh active CampaignAccount.companyNameSnapshot rows when a company is renamed (§B11 #6).
 */
export async function refreshCompanyNameSnapshot({
  companyId,
  name,
  session = null,
}) {
  await CampaignAccount.updateMany(
    { companyId, leftAt: null },
    { $set: { companyNameSnapshot: name } },
    session ? { session } : {}
  );
}

/**
 * Synchronously recompute active CampaignAccount rows for a single Campaign.
 */
export async function recomputeForCampaign({
  campaign,
  now = new Date(),
  session = null,
}) {
  if (!campaign) {
    return;
  }

  if (campaign.status !== 'Active') {
    await CampaignAccount.updateMany(
      { campaignId: campaign._id, leftAt: null },
      { $set: { leftAt: now } },
      session ? { session } : {}
    );
    return;
  }

  const companyQuery = Company.find(
    buildMatchingCompanyFilter(campaign.audienceCriteria || {})
  ).select('_id name');
  if (session) companyQuery.session(session);
  const matchingCompanies = await companyQuery.lean();

  const matchingMap = new Map(
    matchingCompanies.map((company) => [company._id.toString(), company])
  );

  const memberQuery = CampaignAccount.find({
    campaignId: campaign._id,
    leftAt: null,
  }).select('_id companyId');
  if (session) memberQuery.session(session);
  const activeMembers = await memberQuery.lean();

  const activeCompanyIds = new Set();
  const memberIdsToClose = [];

  for (const member of activeMembers) {
    const cid = member.companyId.toString();
    if (matchingMap.has(cid)) {
      activeCompanyIds.add(cid);
    } else {
      memberIdsToClose.push(member._id);
    }
  }

  if (memberIdsToClose.length > 0) {
    await CampaignAccount.updateMany(
      { _id: { $in: memberIdsToClose }, leftAt: null },
      { $set: { leftAt: now } },
      session ? { session } : {}
    );
  }

  const docsToInsert = [];
  for (const [cid, company] of matchingMap.entries()) {
    if (!activeCompanyIds.has(cid)) {
      docsToInsert.push({
        campaignId: campaign._id,
        companyId: company._id,
        companyNameSnapshot: company.name,
        joinedAt: now,
        leftAt: null,
      });
    }
  }

  if (docsToInsert.length > 0) {
    await CampaignAccount.insertMany(
      docsToInsert,
      session ? { session } : {}
    );
  }
}

/**
 * Synchronously recompute active CampaignAccount rows for a single Company across all Active campaigns.
 */
export async function recomputeForCompany({
  company,
  now = new Date(),
  session = null,
}) {
  if (!company) {
    return;
  }

  if (company.archivedAt !== null) {
    await closeCompanyMemberships({
      companyId: company._id,
      closedAt: now,
      session,
    });
    return;
  }

  const campaignQuery = Campaign.find({ status: 'Active' }).select(
    '_id audienceCriteria'
  );
  if (session) campaignQuery.session(session);
  const activeCampaigns = await campaignQuery.lean();

  const matchingCampaignIds = new Set(
    activeCampaigns
      .filter((campaign) =>
        doesCompanyMatchCriteria(company, campaign.audienceCriteria || {})
      )
      .map((campaign) => campaign._id.toString())
  );

  const memberQuery = CampaignAccount.find({
    companyId: company._id,
    leftAt: null,
  }).select('_id campaignId');
  if (session) memberQuery.session(session);
  const activeMembers = await memberQuery.lean();

  const alreadyActiveCampaignIds = new Set();
  const memberIdsToClose = [];

  for (const member of activeMembers) {
    const campId = member.campaignId.toString();
    if (matchingCampaignIds.has(campId)) {
      alreadyActiveCampaignIds.add(campId);
    } else {
      memberIdsToClose.push(member._id);
    }
  }

  if (memberIdsToClose.length > 0) {
    await CampaignAccount.updateMany(
      { _id: { $in: memberIdsToClose }, leftAt: null },
      { $set: { leftAt: now } },
      session ? { session } : {}
    );
  }

  const docsToInsert = [];
  for (const campId of matchingCampaignIds) {
    if (!alreadyActiveCampaignIds.has(campId)) {
      docsToInsert.push({
        campaignId: campId,
        companyId: company._id,
        companyNameSnapshot: company.name,
        joinedAt: now,
        leftAt: null,
      });
    }
  }

  if (docsToInsert.length > 0) {
    await CampaignAccount.insertMany(
      docsToInsert,
      session ? { session } : {}
    );
  }
}

export const campaignAudienceService = Object.freeze({
  closeCompanyMemberships,
  refreshCompanyNameSnapshot,
  recomputeForCampaign,
  recomputeForCompany,
});
