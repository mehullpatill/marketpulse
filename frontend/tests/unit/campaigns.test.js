import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCampaignFormPayload,
  canManageCampaigns,
  formatCampaignDate,
  isSalesMetadataOnlyRole,
  toCalendarDateInput,
} from '../../src/features/campaigns/campaignUtils.js';
import { apiClient } from '../../src/services/apiClient.js';
import {
  deleteCampaign,
  getCampaignReport,
  listCampaigns,
} from '../../src/services/campaignsApi.js';
import { ROLES } from '../../src/utils/navigation.js';

describe('campaign role capabilities', () => {
  it('allows Admin and Marketing Manager to manage campaigns', () => {
    expect(canManageCampaigns(ROLES.ADMIN)).toBe(true);
    expect(canManageCampaigns(ROLES.MARKETING_MANAGER)).toBe(true);
    expect(canManageCampaigns(ROLES.SALES_MANAGER)).toBe(false);
    expect(canManageCampaigns(ROLES.SALES_REP)).toBe(false);
  });

  it('marks Sales Manager and Sales Representative as metadata-only roles', () => {
    expect(isSalesMetadataOnlyRole(ROLES.SALES_MANAGER)).toBe(true);
    expect(isSalesMetadataOnlyRole(ROLES.SALES_REP)).toBe(true);
    expect(isSalesMetadataOnlyRole(ROLES.ADMIN)).toBe(false);
    expect(isSalesMetadataOnlyRole(ROLES.MARKETING_MANAGER)).toBe(false);
  });
});

describe('campaign calendar date helpers', () => {
  it('preserves Asia/Kolkata calendar date without UTC day shift', () => {
    // 2026-12-01T00:00:00.000+05:30 in UTC is 2026-11-30T18:30:00.000Z
    expect(toCalendarDateInput('2026-11-30T18:30:00.000Z')).toBe('2026-12-01');
    expect(toCalendarDateInput('2026-12-15')).toBe('2026-12-15');
    expect(formatCampaignDate('2026-11-30T18:30:00.000Z')).toContain('01');
    expect(formatCampaignDate('2026-11-30T18:30:00.000Z')).toContain('Dec');
  });
});

describe('buildCampaignFormPayload', () => {
  const validBase = {
    name: '  Q4 Enterprise Push  ',
    description: '  Target high-intent enterprise accounts  ',
    status: 'Active',
    startAt: '2026-12-01',
    endAt: '2026-12-31',
    targetMetric: 'enquiries',
    targetValue: '25',
    audienceCriteria: {
      industry: 'Technology',
      location: 'Bengaluru',
      minIntentScore: '40',
      companySize: 'Large',
    },
  };

  it('builds a valid payload and excludes server-managed fields', () => {
    const { payload, fieldErrors } = buildCampaignFormPayload(validBase, {
      isCreate: true,
    });

    expect(fieldErrors).toEqual({});
    expect(payload).toEqual({
      name: 'Q4 Enterprise Push',
      description: 'Target high-intent enterprise accounts',
      status: 'Active',
      startAt: '2026-12-01',
      endAt: '2026-12-31',
      targetMetric: 'enquiries',
      targetValue: 25,
      audienceCriteria: {
        industry: 'Technology',
        location: 'Bengaluru',
        minIntentScore: 40,
        companySize: 'Large',
      },
    });
    expect(payload).not.toHaveProperty('targetReachedAt');
    expect(payload).not.toHaveProperty('purgedEnquiryCount');
    expect(payload).not.toHaveProperty('purgedConversionCount');
    expect(payload).not.toHaveProperty('createdBy');
  });

  it('allows empty audienceCriteria object and handles description on create vs edit', () => {
    const emptyCriteriaState = {
      ...validBase,
      description: '   ',
      audienceCriteria: {
        industry: '',
        location: '',
        minIntentScore: '',
        companySize: '',
      },
    };

    const createResult = buildCampaignFormPayload(emptyCriteriaState, {
      isCreate: true,
    });
    expect(createResult.payload.audienceCriteria).toEqual({});
    expect(createResult.payload).not.toHaveProperty('description');

    const editResult = buildCampaignFormPayload(emptyCriteriaState, {
      isCreate: false,
    });
    expect(editResult.payload.audienceCriteria).toEqual({});
    expect(editResult.payload.description).toBeNull();
  });

  it('rejects endAt before startAt, invalid targetValue, and out-of-range minIntentScore', () => {
    const { payload, fieldErrors } = buildCampaignFormPayload({
      ...validBase,
      name: ' ',
      startAt: '2026-12-15',
      endAt: '2026-12-01',
      targetValue: '0',
      audienceCriteria: {
        ...validBase.audienceCriteria,
        minIntentScore: '81',
      },
    });

    expect(payload).toBeNull();
    expect(fieldErrors.name).toBeTruthy();
    expect(fieldErrors.endAt).toBeTruthy();
    expect(fieldErrors.targetValue).toBeTruthy();
    expect(fieldErrors['audienceCriteria.minIntentScore']).toBeTruthy();
  });

  it('rejects impossible calendar dates, invalid months, invalid days, and non-leap-year Feb 29', () => {
    const impossibleFeb = buildCampaignFormPayload({
      ...validBase,
      startAt: '2026-02-31',
      endAt: '2026-03-01',
    });
    expect(impossibleFeb.payload).toBeNull();
    expect(impossibleFeb.fieldErrors.startAt).toBeTruthy();

    const invalidMonth = buildCampaignFormPayload({
      ...validBase,
      startAt: '2026-13-01',
      endAt: '2026-12-31',
    });
    expect(invalidMonth.payload).toBeNull();
    expect(invalidMonth.fieldErrors.startAt).toBeTruthy();

    const invalidApril = buildCampaignFormPayload({
      ...validBase,
      startAt: '2026-04-01',
      endAt: '2026-04-31',
    });
    expect(invalidApril.payload).toBeNull();
    expect(invalidApril.fieldErrors.endAt).toBeTruthy();

    const nonLeapFeb29 = buildCampaignFormPayload({
      ...validBase,
      startAt: '2027-02-01',
      endAt: '2027-02-29',
    });
    expect(nonLeapFeb29.payload).toBeNull();
    expect(nonLeapFeb29.fieldErrors.endAt).toBeTruthy();
  });

  it('accepts valid leap-year Feb 29 dates', () => {
    const leapYear = buildCampaignFormPayload({
      ...validBase,
      startAt: '2028-02-29',
      endAt: '2028-02-29',
    });
    expect(leapYear.fieldErrors).toEqual({});
    expect(leapYear.payload.startAt).toBe('2028-02-29');
    expect(leapYear.payload.endAt).toBe('2028-02-29');
  });
});

describe('campaignsApi role filtering and response unwrapping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('omits targetMetric from listCampaigns query for Sales roles but keeps it for Admin/Marketing Manager', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      success: true,
      data: { items: [{ id: 'camp1', name: 'Spring Launch' }] },
      meta: { pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 } },
    });

    const listRes = await listCampaigns(
      { status: 'Active', targetMetric: 'enquiries' },
      ROLES.SALES_REP
    );
    expect(listRes.data.items).toHaveLength(1);
    expect(listRes.meta.pagination.totalItems).toBe(1);
    expect(getSpy).toHaveBeenLastCalledWith('/campaigns', {
      params: { status: 'Active' },
    });

    await listCampaigns(
      { status: 'Active', targetMetric: 'enquiries' },
      ROLES.SALES_MANAGER
    );
    expect(getSpy).toHaveBeenLastCalledWith('/campaigns', {
      params: { status: 'Active' },
    });

    await listCampaigns(
      { status: 'Active', targetMetric: 'enquiries' },
      ROLES.MARKETING_MANAGER
    );
    expect(getSpy).toHaveBeenLastCalledWith('/campaigns', {
      params: { status: 'Active', targetMetric: 'enquiries' },
    });
  });

  it('unwraps getCampaignReport directly from data and deleteCampaign from data', async () => {
    const reportPayload = {
      campaignId: 'c1',
      name: 'Q4 Push',
      enquiriesCount: 12,
      conversionsCount: 3,
      conversionRate: 25,
    };
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      success: true,
      data: reportPayload,
    });

    const report = await getCampaignReport('c1');
    expect(report).toEqual(reportPayload);

    vi.spyOn(apiClient, 'delete').mockResolvedValueOnce({
      success: true,
      data: { deletedCampaignId: 'c1' },
    });
    const deleted = await deleteCampaign('c1');
    expect(deleted).toEqual({ deletedCampaignId: 'c1' });
  });
});
