import { ROLES } from '../../utils/navigation.js';
import { isValidCalendarDate } from '../campaigns/campaignUtils.js';

export function canViewSalesAnalytics(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.SALES_REP
  );
}

export function canViewMarketingAnalytics(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.MARKETING_MANAGER
  );
}

export function canViewRepPerformance(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function getAvailableAnalyticsTabs(role) {
  const tabs = [];
  if (canViewSalesAnalytics(role)) tabs.push('sales');
  if (canViewMarketingAnalytics(role)) tabs.push('marketing');
  return tabs;
}

export function validateAnalyticsDateRange({ from = '', to = '' } = {}) {
  const fieldErrors = {};
  const fromTrimmed = String(from || '').trim();
  const toTrimmed = String(to || '').trim();

  if (fromTrimmed && !isValidCalendarDate(fromTrimmed)) {
    fieldErrors.from = ['From date must be a valid YYYY-MM-DD calendar date.'];
  }

  if (toTrimmed && !isValidCalendarDate(toTrimmed)) {
    fieldErrors.to = ['To date must be a valid YYYY-MM-DD calendar date.'];
  }

  if (
    !fieldErrors.from &&
    !fieldErrors.to &&
    fromTrimmed &&
    toTrimmed &&
    fromTrimmed > toTrimmed
  ) {
    fieldErrors.from = ['From date must be on or before To date.'];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, params: null, fieldErrors };
  }

  const params = {};
  if (fromTrimmed) params.from = fromTrimmed;
  if (toTrimmed) params.to = toTrimmed;

  return { valid: true, params, fieldErrors: {} };
}

export function formatCurrencyLabel(currency) {
  return currency || 'Unspecified';
}

export function formatMonetarySummary({
  scalarAmount,
  currency,
  byCurrency = [],
} = {}) {
  if (!Array.isArray(byCurrency) || byCurrency.length === 0) {
    return {
      isMixed: false,
      primaryText: '0.00',
      breakdown: [],
    };
  }

  if (scalarAmount !== null && scalarAmount !== undefined) {
    return {
      isMixed: false,
      primaryText: currency ? `${currency} ${scalarAmount}` : String(scalarAmount),
      breakdown: byCurrency.map((entry) => ({
        currencyLabel: formatCurrencyLabel(entry.currency),
        amount: entry.amount,
      })),
    };
  }

  return {
    isMixed: true,
    primaryText: 'Mixed currencies',
    breakdown: byCurrency.map((entry) => ({
      currencyLabel: formatCurrencyLabel(entry.currency),
      amount: entry.amount,
    })),
  };
}
