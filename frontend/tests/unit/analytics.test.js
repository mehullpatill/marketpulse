import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canViewMarketingAnalytics,
  canViewRepPerformance,
  canViewSalesAnalytics,
  formatMonetarySummary,
  getAvailableAnalyticsTabs,
  validateAnalyticsDateRange,
} from '../../src/features/analytics/analyticsUtils.js';
import {
  getMarketingAnalytics,
  getSalesAnalytics,
} from '../../src/services/analyticsApi.js';
import { apiClient } from '../../src/services/apiClient.js';
import { getNavItemsForRole, ROLES } from '../../src/utils/navigation.js';

describe('analytics role visibility and navigation', () => {
  it('allows Sales+Marketing for Admin/Sales Manager, Sales-only for Rep, Marketing-only for Marketing Manager', () => {
    expect(getAvailableAnalyticsTabs(ROLES.ADMIN)).toEqual(['sales', 'marketing']);
    expect(getAvailableAnalyticsTabs(ROLES.SALES_MANAGER)).toEqual([
      'sales',
      'marketing',
    ]);
    expect(getAvailableAnalyticsTabs(ROLES.SALES_REP)).toEqual(['sales']);
    expect(getAvailableAnalyticsTabs(ROLES.MARKETING_MANAGER)).toEqual([
      'marketing',
    ]);

    expect(canViewSalesAnalytics(ROLES.MARKETING_MANAGER)).toBe(false);
    expect(canViewMarketingAnalytics(ROLES.SALES_REP)).toBe(false);
    expect(canViewRepPerformance(ROLES.ADMIN)).toBe(true);
    expect(canViewRepPerformance(ROLES.SALES_MANAGER)).toBe(true);
    expect(canViewRepPerformance(ROLES.SALES_REP)).toBe(false);
    expect(canViewRepPerformance(ROLES.MARKETING_MANAGER)).toBe(false);

    for (const role of [
      ROLES.ADMIN,
      ROLES.SALES_MANAGER,
      ROLES.SALES_REP,
      ROLES.MARKETING_MANAGER,
    ]) {
      const nav = getNavItemsForRole(role);
      expect(nav.find((item) => item.to === '/app/analytics')?.implemented).toBe(
        true
      );
    }
  });
});

describe('analytics date validation', () => {
  it('validates YYYY-MM-DD dates, rejects impossible dates and from > to', () => {
    expect(validateAnalyticsDateRange({ from: '', to: '' })).toEqual({
      valid: true,
      params: {},
      fieldErrors: {},
    });

    expect(
      validateAnalyticsDateRange({ from: '2026-12-01', to: '2026-12-31' })
    ).toEqual({
      valid: true,
      params: { from: '2026-12-01', to: '2026-12-31' },
      fieldErrors: {},
    });

    const badDate = validateAnalyticsDateRange({
      from: '2026-02-31',
      to: '2026-03-01',
    });
    expect(badDate.valid).toBe(false);
    expect(badDate.fieldErrors.from).toBeTruthy();

    const reversedRange = validateAnalyticsDateRange({
      from: '2026-12-20',
      to: '2026-12-10',
    });
    expect(reversedRange.valid).toBe(false);
    expect(reversedRange.fieldErrors.from).toBeTruthy();
  });
});

describe('analytics currency formatting', () => {
  it('formats empty, single-currency, and mixed-currency summaries without combining currencies', () => {
    expect(formatMonetarySummary({ scalarAmount: '0.00', currency: null, byCurrency: [] })).toEqual({
      isMixed: false,
      primaryText: '0.00',
      breakdown: [],
    });

    expect(
      formatMonetarySummary({
        scalarAmount: '1500.50',
        currency: 'INR',
        byCurrency: [{ currency: 'INR', amount: '1500.50' }],
      })
    ).toEqual({
      isMixed: false,
      primaryText: 'INR 1500.50',
      breakdown: [{ currencyLabel: 'INR', amount: '1500.50' }],
    });

    expect(
      formatMonetarySummary({
        scalarAmount: null,
        currency: null,
        byCurrency: [
          { currency: 'INR', amount: '1000.00' },
          { currency: null, amount: '400.00' },
        ],
      })
    ).toEqual({
      isMixed: true,
      primaryText: 'Mixed currencies',
      breakdown: [
        { currencyLabel: 'INR', amount: '1000.00' },
        { currencyLabel: 'Unspecified', amount: '400.00' },
      ],
    });
  });
});

describe('analyticsApi endpoints and response unwrapping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls GET /analytics/sales and GET /analytics/marketing with clean date params', async () => {
    const salesData = { scope: 'global', companySummary: { totalActive: 5 } };
    const mktData = { campaignTotals: { total: 3 }, highIntentCompanyCount: 2 };

    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ data: salesData })
      .mockResolvedValueOnce({ data: mktData });

    const salesRes = await getSalesAnalytics({
      from: '2026-12-01',
      to: '',
    });
    expect(getSpy).toHaveBeenNthCalledWith(1, '/analytics/sales', {
      params: { from: '2026-12-01' },
    });
    expect(salesRes).toEqual(salesData);

    const mktRes = await getMarketingAnalytics({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(getSpy).toHaveBeenNthCalledWith(2, '/analytics/marketing', {
      params: { from: '2026-12-01', to: '2026-12-31' },
    });
    expect(mktRes).toEqual(mktData);
  });
});
