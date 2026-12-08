import { ROLES } from '../../utils/navigation.js';

export const LEAD_STATUSES = Object.freeze([
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Converted',
  'Lost',
]);

export const FINAL_LEAD_STATUSES = Object.freeze(['Converted', 'Lost']);

export const LEAD_SOURCES = Object.freeze([
  'website_form',
  'campaign',
  'referral',
  'manual',
  'other',
]);

export const CRM_LEAD_SOURCES = Object.freeze([
  'campaign',
  'referral',
  'manual',
  'other',
]);

export const LEAD_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest' },
  { value: 'createdAt:asc', label: 'Oldest' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'estimatedValue:desc', label: 'Highest value' },
  { value: 'estimatedValue:asc', label: 'Lowest value' },
  { value: 'expectedCloseDate:asc', label: 'Earliest close date' },
  { value: 'expectedCloseDate:desc', label: 'Latest close date' },
  { value: 'title:asc', label: 'Title (A–Z)' },
  { value: 'title:desc', label: 'Title (Z–A)' },
  { value: 'status:asc', label: 'Status' },
]);

/**
 * Build role-safe query params for GET /api/leads.
 */
export function buildLeadListQuery(filters = {}, role = '') {
  const allowPoolFilter = canFilterUnassignedOrAssignee(role);
  const query = {
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 20,
    sortBy: filters.sortBy || 'createdAt',
    sortOrder: filters.sortOrder || 'desc',
  };
  if (filters.q && String(filters.q).trim()) {
    query.q = String(filters.q).trim();
  }
  if (filters.status) query.status = filters.status;
  if (filters.companyId) query.companyId = filters.companyId;
  if (filters.contactId) query.contactId = filters.contactId;
  if (filters.source) query.source = filters.source;
  if (filters.campaignId) query.campaignId = filters.campaignId;
  if (allowPoolFilter && filters.unassigned) {
    query.unassigned = filters.unassigned;
  }
  if (allowPoolFilter && filters.unassigned !== 'true' && filters.assignedTo) {
    query.assignedTo = filters.assignedTo;
  }
  return query;
}

export function canAccessLeads(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.SALES_REP
  );
}

export function canAssignLeads(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function canReopenFinalLead(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function canFilterUnassignedOrAssignee(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function isFinalLeadStatus(status) {
  return FINAL_LEAD_STATUSES.includes(status);
}

export function canEditLeadStatus(role, currentStatus) {
  if (isFinalLeadStatus(currentStatus) && !canReopenFinalLead(role)) {
    return false;
  }
  return true;
}

export function formatLeadValue(estimatedValue, currency) {
  const amount = estimatedValue ?? '0.00';
  return currency ? `${currency} ${amount}` : String(amount);
}

export function buildLeadFormPayload(
  formState,
  { isCreate = false, callerRole, currentStatus = 'New', existingSource = null } = {}
) {
  const fieldErrors = {};

  const title = String(formState.title || '').trim();
  if (!title) {
    fieldErrors.title = ['Lead title is required.'];
  } else if (title.length > 200) {
    fieldErrors.title = ['Lead title must not exceed 200 characters.'];
  }

  const companyId = String(formState.companyId || '').trim();
  if (isCreate && !companyId) {
    fieldErrors.companyId = ['Please select an active company.'];
  }

  const contactId = String(formState.contactId || '').trim();
  const assignedTo = String(formState.assignedTo || '').trim();
  const status = formState.status || 'New';
  const valueRaw = String(formState.estimatedValue ?? '').trim();
  const currencyRaw = String(formState.currency || '').trim().toUpperCase();
  const closeDateRaw = String(formState.expectedCloseDate || '').trim();
  const source = String(formState.source || '').trim();

  let estimatedValue;
  if (valueRaw !== '') {
    if (!/^\d+(?:\.\d{1,2})?$/.test(valueRaw)) {
      fieldErrors.estimatedValue = [
        'Estimated value must be a non-negative amount (up to 2 decimals).',
      ];
    } else {
      estimatedValue = valueRaw;
    }
  }

  if (currencyRaw && !/^[A-Z]{3}$/.test(currencyRaw)) {
    fieldErrors.currency = ['Currency must be a 3-letter ISO code (e.g., INR, USD).'];
  }

  if (closeDateRaw && Number.isNaN(Date.parse(closeDateRaw))) {
    fieldErrors.expectedCloseDate = ['Enter a valid expected close date.'];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { payload: null, fieldErrors };
  }

  if (isCreate) {
    const payload = { title, companyId, status };
    if (contactId) payload.contactId = contactId;
    if (canAssignLeads(callerRole) && assignedTo) {
      payload.assignedTo = assignedTo;
    }
    if (estimatedValue !== undefined) payload.estimatedValue = estimatedValue;
    if (currencyRaw) payload.currency = currencyRaw;
    if (closeDateRaw) payload.expectedCloseDate = closeDateRaw;
    if (source && CRM_LEAD_SOURCES.includes(source)) {
      payload.source = source;
    }
    return { payload, fieldErrors: {} };
  }

  const payload = {
    title,
    contactId: contactId || null,
    estimatedValue: estimatedValue !== undefined ? estimatedValue : '0.00',
    currency: currencyRaw || null,
    expectedCloseDate: closeDateRaw || null,
  };

  if (canEditLeadStatus(callerRole, currentStatus)) {
    payload.status = status;
  }

  // `website_form` is server-reserved; preserve it by omitting `source` if unchanged.
  if (existingSource !== 'website_form' || (source && CRM_LEAD_SOURCES.includes(source))) {
    payload.source = source && CRM_LEAD_SOURCES.includes(source) ? source : null;
  }

  return { payload, fieldErrors: {} };
}
