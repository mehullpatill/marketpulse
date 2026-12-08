import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_TARGET_METRICS,
  Campaign,
} from '../../src/models/Campaign.js';
import { CampaignAccount } from '../../src/models/CampaignAccount.js';
import { doesCompanyMatchCriteria } from '../../src/services/campaignAudienceService.js';
import {
  audienceCriteriaSchema,
  createCampaignBodySchema,
  listCampaignMembersQuerySchema,
  listCampaignsQuerySchema,
  updateCampaignBodySchema,
} from '../../src/validators/campaignValidators.js';

describe('TASK-011 Campaign models, audience matching, and validators unit tests', () => {
  it('validates Campaign and CampaignAccount model defaults and enums', () => {
    expect(CAMPAIGN_STATUSES).toEqual(['Draft', 'Active', 'Completed']);
    expect(CAMPAIGN_TARGET_METRICS).toEqual(['enquiries', 'conversions']);

    const campaign = new Campaign({
      name: '  Q4 High-Intent Outreach ',
      createdBy: new mongoose.Types.ObjectId(),
      startAt: new Date('2026-12-01T00:00:00Z'),
      endAt: new Date('2026-12-31T23:59:59Z'),
      targetMetric: 'enquiries',
      targetValue: 10,
    });
    expect(campaign.validateSync()).toBeUndefined();
    expect(campaign.name).toBe('Q4 High-Intent Outreach');
    expect(campaign.status).toBe('Draft');
    expect(campaign.purgedEnquiryCount).toBe(0);
    expect(campaign.purgedConversionCount).toBe(0);
    expect(campaign.targetReachedAt).toBeUndefined();

    const badTarget = new Campaign({
      name: 'Invalid',
      createdBy: new mongoose.Types.ObjectId(),
      startAt: new Date(),
      endAt: new Date(),
      targetMetric: 'enquiries',
      targetValue: 0,
    });
    expect(badTarget.validateSync()?.errors?.targetValue).toBeDefined();

    const membership = new CampaignAccount({
      campaignId: new mongoose.Types.ObjectId(),
      companyId: new mongoose.Types.ObjectId(),
      companyNameSnapshot: 'Acme Jewellery',
    });
    expect(membership.validateSync()).toBeUndefined();
    expect(membership.leftAt).toBeNull();
  });

  it('rejects unknown keys, Mongo operators, invalid criteria, and protected fields', () => {
    expect(
      audienceCriteriaSchema.safeParse({
        industry: 'Jewellery',
        $where: '1==1',
      }).success
    ).toBe(false);

    expect(
      audienceCriteriaSchema.safeParse({
        minIntentScore: 81,
      }).success
    ).toBe(false);

    expect(
      audienceCriteriaSchema.safeParse({
        industry: 'InvalidIndustry',
      }).success
    ).toBe(false);

    for (const extra of [
      { createdBy: new mongoose.Types.ObjectId().toString() },
      { targetReachedAt: new Date().toISOString() },
      { purgedEnquiryCount: 5 },
      { purgedConversionCount: 2 },
      { unknownKey: 'x' },
    ]) {
      expect(
        createCampaignBodySchema.safeParse({
          name: 'Camp',
          startAt: '2026-12-01',
          endAt: '2026-12-31',
          targetMetric: 'enquiries',
          targetValue: 5,
          ...extra,
        }).success
      ).toBe(false);
    }

    expect(updateCampaignBodySchema.safeParse({}).success).toBe(false);
    expect(listCampaignsQuerySchema.safeParse({ unknownParam: '1' }).success).toBe(
      false
    );
    expect(
      listCampaignMembersQuerySchema.safeParse({ activeOnly: 'maybe' }).success
    ).toBe(false);
  });

  it('evaluates doesCompanyMatchCriteria strictly across all configured fields and active status', () => {
    const activeCompany = {
      archivedAt: null,
      industry: 'Jewellery',
      location: 'Mumbai',
      companySize: 'Medium',
      intentScore: 55,
    };

    expect(doesCompanyMatchCriteria(activeCompany, {})).toBe(true);
    expect(
      doesCompanyMatchCriteria(activeCompany, {
        industry: 'Jewellery',
        location: 'Mumbai',
        companySize: 'Medium',
        minIntentScore: 55,
      })
    ).toBe(true);
    expect(
      doesCompanyMatchCriteria(activeCompany, { minIntentScore: 56 })
    ).toBe(false);
    expect(
      doesCompanyMatchCriteria(
        { ...activeCompany, archivedAt: new Date() },
        {}
      )
    ).toBe(false);
  });
});
