import { ROLES } from '../../utils/navigation.js';

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const CONTACT_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest' },
  { value: 'createdAt:asc', label: 'Oldest' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'firstName:asc', label: 'First name (A–Z)' },
  { value: 'firstName:desc', label: 'First name (Z–A)' },
  { value: 'lastName:asc', label: 'Last name (A–Z)' },
  { value: 'lastName:desc', label: 'Last name (Z–A)' },
  { value: 'email:asc', label: 'Email (A–Z)' },
]);

/**
 * Build query params for GET /api/contacts.
 */
export function buildContactListQuery(filters = {}) {
  const query = {
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 20,
    sortBy: filters.sortBy || 'createdAt',
    sortOrder: filters.sortOrder || 'desc',
  };
  if (filters.q && String(filters.q).trim()) {
    query.q = String(filters.q).trim();
  }
  if (filters.companyId) {
    query.companyId = filters.companyId;
  }
  return query;
}

export function canWriteContacts(role) {
  return (
    role === ROLES.ADMIN ||
    role === ROLES.SALES_MANAGER ||
    role === ROLES.SALES_REP
  );
}

export function canDeleteContacts(role) {
  return role === ROLES.ADMIN || role === ROLES.SALES_MANAGER;
}

export function normalizeContactPhone(rawPhone) {
  if (typeof rawPhone !== 'string') {
    return null;
  }
  const trimmed = rawPhone.trim();
  if (!trimmed || !/^\+?[\d\s().-]+$/.test(trimmed)) {
    return null;
  }
  if (trimmed.indexOf('+', 1) !== -1) {
    return null;
  }
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }
  if (hasPlus && digits.startsWith('0')) {
    return null;
  }
  if (!hasPlus && /^0+$/.test(digits)) {
    return null;
  }
  return hasPlus ? `+${digits}` : digits;
}

export function formatContactName(contact) {
  if (!contact) return '—';
  return [contact.firstName, contact.lastName].filter(Boolean).join(' ');
}

export function buildContactFormPayload(formState, { isCreate = false } = {}) {
  const fieldErrors = {};

  const firstName = String(formState.firstName || '').trim();
  if (!firstName) {
    fieldErrors.firstName = ['First name is required.'];
  } else if (firstName.length > 100) {
    fieldErrors.firstName = ['First name must not exceed 100 characters.'];
  }

  const companyId = String(formState.companyId || '').trim();
  if (isCreate && !companyId) {
    fieldErrors.companyId = ['Please select an active company.'];
  }

  const lastName = String(formState.lastName || '').trim();
  const email = String(formState.email || '').trim().toLowerCase();
  const rawPhone = String(formState.phone || '').trim();
  const jobTitle = String(formState.jobTitle || '').trim();

  if (email && !BASIC_EMAIL_REGEX.test(email)) {
    fieldErrors.email = ['Enter a valid email address.'];
  }

  let normalizedPhone;
  if (rawPhone) {
    normalizedPhone = normalizeContactPhone(rawPhone);
    if (!normalizedPhone) {
      fieldErrors.phone = [
        'Enter a valid international phone number (7–15 digits, optional leading +).',
      ];
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { payload: null, fieldErrors };
  }

  if (isCreate) {
    const payload = { companyId, firstName };
    if (lastName) payload.lastName = lastName;
    if (email) payload.email = email;
    if (normalizedPhone) payload.phone = normalizedPhone;
    if (jobTitle) payload.jobTitle = jobTitle;
    return { payload, fieldErrors: {} };
  }

  return {
    payload: {
      firstName,
      lastName: lastName || null,
      email: email || null,
      phone: normalizedPhone || null,
      jobTitle: jobTitle || null,
    },
    fieldErrors: {},
  };
}
