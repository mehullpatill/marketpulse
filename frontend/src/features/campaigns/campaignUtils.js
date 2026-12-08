import { ROLES } from '../../utils/navigation.js';
import { COMPANY_INDUSTRIES } from '../companies/companyUtils.js';

export const APP_TIMEZONE = 'Asia/Kolkata';

export const CAMPAIGN_STATUSES = Object.freeze(['Draft', 'Active', 'Completed']);

export const CAMPAIGN_TARGET_METRICS = Object.freeze([
  'enquiries',
  'conversions',
]);

export const COMPANY_SIZES = Object.freeze(['Small', 'Medium', 'Large']);

export const CAMPAIGN_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt', label: 'Created Date' },
  { value: 'name', label: 'Name' },
  { value: 'status', label: 'Status' },
  { value: 'startAt', label: 'Start Date' },
  { value: 'endAt', label: 'End Date' },
]);

export function canManageCampaigns(role) {
  return role === ROLES.ADMIN || role === ROLES.MARKETING_MANAGER;
}

export function isSalesMetadataOnlyRole(role) {
  return role === ROLES.SALES_MANAGER || role === ROLES.SALES_REP;
}

const calendarDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const displayDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function toCalendarDateInput(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return calendarDateFormatter.format(date);
}

export function formatCampaignDate(value) {
  if (!value) return '—';
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const utcMid = new Date(Date.UTC(y, m - 1, d));
    if (Number.isNaN(utcMid.getTime())) return '—';
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(utcMid);
  }
  const date = new Date(str);
  if (Number.isNaN(date.getTime())) return '—';
  return displayDateFormatter.format(date);
}

export function formatTargetMetricLabel(metric) {
  if (metric === 'enquiries') return 'Enquiries';
  if (metric === 'conversions') return 'Conversions';
  return metric || '—';
}

export function getCampaignStatusBadgeClass(status) {
  switch (status) {
    case 'Active':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200';
    case 'Completed':
      return 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200';
    case 'Draft':
    default:
      return 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200';
  }
}

export function isValidCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

export function buildCampaignFormPayload(formState, { isCreate = false } = {}) {
  const fieldErrors = {};

  const name = String(formState.name || '').trim();
  if (!name) {
    fieldErrors.name = ['Campaign name is required.'];
  } else if (name.length > 200) {
    fieldErrors.name = ['Campaign name must not exceed 200 characters.'];
  }

  const descriptionRaw =
    formState.description === null || formState.description === undefined
      ? ''
      : String(formState.description).trim();
  if (descriptionRaw.length > 2000) {
    fieldErrors.description = ['Description must not exceed 2000 characters.'];
  }

  const status = String(formState.status || 'Draft').trim();
  if (!CAMPAIGN_STATUSES.includes(status)) {
    fieldErrors.status = ['Select a valid campaign status.'];
  }

  const startAt = String(formState.startAt || '').trim();
  const endAt = String(formState.endAt || '').trim();

  if (!startAt) {
    fieldErrors.startAt = ['Start date is required.'];
  } else if (!isValidCalendarDate(startAt)) {
    fieldErrors.startAt = ['Start date must be a valid YYYY-MM-DD calendar date.'];
  }

  if (!endAt) {
    fieldErrors.endAt = ['End date is required.'];
  } else if (!isValidCalendarDate(endAt)) {
    fieldErrors.endAt = ['End date must be a valid YYYY-MM-DD calendar date.'];
  }

  if (
    !fieldErrors.startAt &&
    !fieldErrors.endAt &&
    endAt < startAt
  ) {
    fieldErrors.endAt = ['End date must be on or after start date.'];
  }

  const targetMetric = String(formState.targetMetric || '').trim();
  if (!CAMPAIGN_TARGET_METRICS.includes(targetMetric)) {
    fieldErrors.targetMetric = ['Select a valid target metric.'];
  }

  const targetValueStr = String(formState.targetValue ?? '').trim();
  const targetValueNum = Number(targetValueStr);
  if (
    !targetValueStr ||
    !Number.isInteger(targetValueNum) ||
    targetValueNum < 1
  ) {
    fieldErrors.targetValue = ['Target value must be a whole number of at least 1.'];
  }

  const rawCriteria = formState.audienceCriteria || {};
  const audienceCriteria = {};

  const industry = String(rawCriteria.industry || '').trim();
  if (industry) {
    if (!COMPANY_INDUSTRIES.includes(industry)) {
      fieldErrors['audienceCriteria.industry'] = ['Select a valid industry.'];
    } else {
      audienceCriteria.industry = industry;
    }
  }

  const location = String(rawCriteria.location || '').trim();
  if (location) {
    if (location.length > 200) {
      fieldErrors['audienceCriteria.location'] = [
        'Location must not exceed 200 characters.',
      ];
    } else {
      audienceCriteria.location = location;
    }
  }

  const minIntentStr = String(rawCriteria.minIntentScore ?? '').trim();
  if (minIntentStr !== '') {
    const minIntentNum = Number(minIntentStr);
    if (
      !Number.isInteger(minIntentNum) ||
      minIntentNum < 0 ||
      minIntentNum > 80
    ) {
      fieldErrors['audienceCriteria.minIntentScore'] = [
        'Min intent score must be a whole number between 0 and 80.',
      ];
    } else {
      audienceCriteria.minIntentScore = minIntentNum;
    }
  }

  const companySize = String(rawCriteria.companySize || '').trim();
  if (companySize) {
    if (!COMPANY_SIZES.includes(companySize)) {
      fieldErrors['audienceCriteria.companySize'] = ['Select a valid company size.'];
    } else {
      audienceCriteria.companySize = companySize;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { payload: null, fieldErrors };
  }

  const payload = {
    name,
    status,
    startAt,
    endAt,
    audienceCriteria,
    targetMetric,
    targetValue: targetValueNum,
  };

  if (descriptionRaw) {
    payload.description = descriptionRaw;
  } else if (!isCreate) {
    payload.description = null;
  }

  return { payload, fieldErrors: {} };
}
