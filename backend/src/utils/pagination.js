import { createValidationError } from './errors.js';

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

function parsePositiveInt(raw, fieldName, fallback, max = Number.MAX_SAFE_INTEGER) {
  if (raw === undefined || raw === null || raw === '') {
    return { value: fallback };
  }

  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) {
    return { error: `${fieldName} must be a positive integer.` };
  }

  const parsed = Number.parseInt(text, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { error: `${fieldName} must be at least 1.` };
  }
  if (parsed > max) {
    return { error: `${fieldName} must not exceed ${max}.` };
  }

  return { value: parsed };
}

/**
 * Parse and allowlist-validate list pagination, sorting, and search query parameters.
 */
export function parsePaginationQuery(
  query = {},
  {
    allowedSortFields = ['createdAt'],
    defaultSortBy = 'createdAt',
    defaultSortOrder = 'desc',
    maxPageSize = MAX_PAGE_SIZE,
  } = {}
) {
  const fieldErrors = {};

  const pageResult = parsePositiveInt(query.page, 'page', DEFAULT_PAGE);
  if (pageResult.error) {
    fieldErrors.page = [pageResult.error];
  }

  const pageSizeResult = parsePositiveInt(
    query.pageSize,
    'pageSize',
    DEFAULT_PAGE_SIZE,
    maxPageSize
  );
  if (pageSizeResult.error) {
    fieldErrors.pageSize = [pageSizeResult.error];
  }

  let sortBy = defaultSortBy;
  if (query.sortBy !== undefined && query.sortBy !== '') {
    const candidate = String(query.sortBy).trim();
    if (!allowedSortFields.includes(candidate)) {
      fieldErrors.sortBy = [
        `sortBy must be one of: ${allowedSortFields.join(', ')}.`,
      ];
    } else {
      sortBy = candidate;
    }
  }

  let sortOrder = defaultSortOrder;
  if (query.sortOrder !== undefined && query.sortOrder !== '') {
    const candidate = String(query.sortOrder).trim().toLowerCase();
    if (candidate !== 'asc' && candidate !== 'desc') {
      fieldErrors.sortOrder = ['sortOrder must be asc or desc.'];
    } else {
      sortOrder = candidate;
    }
  }

  let q = undefined;
  if (query.q !== undefined && query.q !== null) {
    if (typeof query.q !== 'string') {
      fieldErrors.q = ['q must be a string.'];
    } else {
      const trimmed = query.q.trim();
      if (trimmed.length > 200) {
        fieldErrors.q = ['q must not exceed 200 characters.'];
      } else if (trimmed.length > 0) {
        q = trimmed;
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw createValidationError(fieldErrors);
  }

  const page = pageResult.value;
  const pageSize = pageSizeResult.value;

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    limit: pageSize,
    sortBy,
    sortOrder,
    sortDirection: sortOrder === 'asc' ? 1 : -1,
    q,
  };
}

/**
 * Build standard `meta.pagination` object per api-contract.md §A2.
 */
export function buildPaginationMeta({ page, pageSize, totalItems }) {
  const safeTotal = Math.max(0, Number(totalItems) || 0);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / pageSize);
  return {
    page,
    pageSize,
    totalItems: safeTotal,
    totalPages,
  };
}
