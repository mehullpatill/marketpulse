import { ROLES } from '../../utils/navigation.js';

export const COMPANY_INDUSTRIES = Object.freeze([
  'Technology',
  'Financial Services',
  'Healthcare',
  'Manufacturing',
  'Retail',
  'Education',
  'Telecommunications',
  'Media & Entertainment',
  'Professional Services',
  'Construction & Real Estate',
  'Transportation & Logistics',
  'Energy & Utilities',
  'Hospitality & Travel',
  'Government & Public Sector',
  'Nonprofit',
  'Jewellery',
  'Wholesale & Distribution',
  'Other',
]);

export const COMPANY_ACCOUNT_STATUSES = Object.freeze([
  'Prospect',
  'Customer',
  'Inactive',
]);

export const COMPANY_SIZES = Object.freeze(['Small', 'Medium', 'Large']);

export const INTENT_TIERS = Object.freeze(['Low', 'Medium', 'High']);

export const COMPANY_SORT_OPTIONS = Object.freeze([
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'intentScore:desc', label: 'Highest intent' },
  { value: 'intentScore:asc', label: 'Lowest intent' },
  { value: 'name:asc', label: 'Name (A–Z)' },
  { value: 'name:desc', label: 'Name (Z–A)' },
  { value: 'annualRevenue:desc', label: 'Highest revenue' },
  { value: 'createdAt:desc', label: 'Newest' },
  { value: 'createdAt:asc', label: 'Oldest' },
]);

export function canWriteCompanies(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.SALES_REP
  );
}

export function canArchiveOrRestoreCompany(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function canAssignCompanyOwner(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function canViewArchivedCompanies(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function canFilterCompanyOwnership(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.MARKETING_MANAGER
  );
}

/**
 * Build role-safe query params for GET /api/companies.
 */
export function buildCompanyListQuery(filters = {}, role = '') {
  const allowOwnership = canFilterCompanyOwnership(role);
  const allowArchived = canViewArchivedCompanies(role);
  const query = {
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 20,
    sortBy: filters.sortBy || 'updatedAt',
    sortOrder: filters.sortOrder || 'desc',
  };

  if (filters.q && String(filters.q).trim()) {
    query.q = String(filters.q).trim();
  }
  if (filters.industry) query.industry = filters.industry;
  if (filters.companySize) query.companySize = filters.companySize;
  if (filters.accountStatus) query.accountStatus = filters.accountStatus;
  if (filters.intentTier) query.intentTier = filters.intentTier;
  if (allowArchived && filters.archivedOnly) {
    query.archived = 'true';
  }
  if (allowOwnership && filters.unassigned) {
    query.unassigned = filters.unassigned;
  }
  if (allowOwnership && filters.unassigned !== 'true' && filters.ownerId) {
    query.ownerId = filters.ownerId;
  }
  return query;
}

export function formatInrAmount(amount) {
  if (amount === null || amount === undefined || amount === '') {
    return '—';
  }
  const num = Number.parseFloat(String(amount));
  if (!Number.isFinite(num)) {
    return String(amount);
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function buildCompanyFormPayload(formState, { isCreate = false } = {}) {
  const fieldErrors = {};
  const name = String(formState.name || '').trim();
  if (!name) {
    fieldErrors.name = ['Company name is required.'];
  } else if (name.length > 200) {
    fieldErrors.name = ['Company name must not exceed 200 characters.'];
  }

  const domain = String(formState.domain || '').trim();
  const industry = String(formState.industry || '').trim();
  const website = String(formState.website || '').trim();
  const location = String(formState.location || '').trim();
  const employeeRaw = String(formState.employeeCount ?? '').trim();
  const revenueRaw = String(formState.annualRevenue ?? '').trim();
  const accountStatus = formState.accountStatus || 'Prospect';

  if (website) {
    try {
      const parsed = new URL(website);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        fieldErrors.website = ['Website must start with http:// or https://.'];
      }
    } catch {
      fieldErrors.website = ['Enter a valid HTTP or HTTPS website URL.'];
    }
  }

  let employeeCount;
  if (employeeRaw !== '') {
    if (!/^\d+$/.test(employeeRaw) || Number.parseInt(employeeRaw, 10) < 1) {
      fieldErrors.employeeCount = ['Employee count must be a positive whole number.'];
    } else {
      employeeCount = Number.parseInt(employeeRaw, 10);
    }
  }

  let annualRevenue;
  if (revenueRaw !== '') {
    if (!/^\d+(?:\.\d{1,2})?$/.test(revenueRaw)) {
      fieldErrors.annualRevenue = [
        'Annual revenue must be a non-negative amount (up to 2 decimals).',
      ];
    } else {
      annualRevenue = revenueRaw;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { payload: null, fieldErrors };
  }

  if (isCreate) {
    const payload = { name, accountStatus };
    if (domain) payload.domain = domain;
    if (industry) payload.industry = industry;
    if (website) payload.website = website;
    if (location) payload.location = location;
    if (employeeCount !== undefined) payload.employeeCount = employeeCount;
    if (annualRevenue !== undefined) payload.annualRevenue = annualRevenue;
    return { payload, fieldErrors: {} };
  }

  const payload = {
    name,
    domain: domain || null,
    industry: industry || null,
    website: website || null,
    location: location || null,
    employeeCount: employeeCount !== undefined ? employeeCount : null,
    annualRevenue: annualRevenue !== undefined ? annualRevenue : null,
    accountStatus,
  };
  return { payload, fieldErrors: {} };
}
