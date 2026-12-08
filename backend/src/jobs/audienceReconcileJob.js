import { Campaign } from '../models/Campaign.js';
import { CampaignAccount } from '../models/CampaignAccount.js';
import { campaignAudienceService } from '../services/campaignAudienceService.js';

/**
 * Periodic repair pass reconciling CampaignAccounts for all Active campaigns
 * and any non-Active campaigns that still have unclosed membership rows.
 * Preserves membership history (`joinedAt` / `leftAt`).
 */
export async function runAudienceReconcileJob({ now = new Date() } = {}) {
  const [activeCampaigns, openMemberCampaignIds] = await Promise.all([
    Campaign.find({ status: 'Active' }).lean(),
    CampaignAccount.distinct('campaignId', { leftAt: null }),
  ]);

  const activeIds = new Set(activeCampaigns.map((c) => c._id.toString()));
  const staleCampaignIds = openMemberCampaignIds.filter(
    (id) => !activeIds.has(id.toString())
  );

  const staleCampaigns =
    staleCampaignIds.length > 0
      ? await Campaign.find({ _id: { $in: staleCampaignIds } }).lean()
      : [];

  const campaignsToReconcile = [...activeCampaigns, ...staleCampaigns];

  for (const campaign of campaignsToReconcile) {
    await campaignAudienceService.recomputeForCampaign({ campaign, now });
  }

  return {
    reconciledCampaignCount: campaignsToReconcile.length,
  };
}
