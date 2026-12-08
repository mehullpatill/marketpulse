import { Activity } from '../models/Activity.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import {
  DEFAULT_TIMEZONE,
  endOfCalendarDay,
  startOfCalendarDay,
} from '../utils/timezone.js';
import { getAccessibleActiveCompanyIds } from './companyService.js';

const ACTIVITY_SORT_FIELDS = ['occurredAt', 'createdAt'];
const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function toActivityDTO(doc) {
  return {
    id: doc._id.toString(),
    companyId: doc.companyId ? doc.companyId.toString() : null,
    contactId: doc.contactId ? doc.contactId.toString() : null,
    visitorId: doc.visitorId,
    eventType: doc.eventType,
    page: doc.page ?? null,
    sessionId: doc.sessionId ?? null,
    occurredAt: doc.occurredAt.toISOString(),
    metadata: doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {},
    scorePoints: doc.scorePoints ?? 0,
    scoreApplied: Boolean(doc.scoreApplied),
    createdAt: doc.createdAt.toISOString(),
  };
}

function resolveDateBoundary(raw, kind, timeZone) {
  if (!raw) return null;
  if (ISO_DATE_ONLY_REGEX.test(raw)) {
    return kind === 'start'
      ? startOfCalendarDay(raw, timeZone)
      : endOfCalendarDay(raw, timeZone);
  }
  return new Date(raw);
}

/**
 * List visitor Activities visible to the authenticated caller per §B4 rules.
 * Archived companies and Marketing Managers are excluded; `includeAnonymous=true` is Admin-only.
 */
export async function listActivities(
  query,
  caller,
  { timeZone = DEFAULT_TIMEZONE } = {}
) {
  if (caller.role === 'Marketing Manager') {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Marketing Managers do not have access to visitor activities.'
    );
  }

  const includeAnonymous = query.includeAnonymous === 'true';
  if (includeAnonymous && caller.role !== 'Admin') {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Only Admins may view unassociated anonymous activities.'
    );
  }

  const { page, pageSize, sortBy, sortOrder, skip, limit } = parsePaginationQuery(
    query,
    {
      allowedSortFields: ACTIVITY_SORT_FIELDS,
      defaultSortBy: 'occurredAt',
      defaultSortOrder: 'desc',
    }
  );

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(
    caller,
    query.companyId
  );

  if (query.companyId && accessibleCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
  }

  const filterClauses = [];

  if (query.companyId) {
    filterClauses.push({ companyId: query.companyId });
  } else if (includeAnonymous && caller.role === 'Admin') {
    filterClauses.push({
      $or: [
        { companyId: { $in: accessibleCompanyIds } },
        { companyId: null },
        { companyId: { $exists: false } },
      ],
    });
  } else {
    filterClauses.push({ companyId: { $in: accessibleCompanyIds } });
  }

  if (query.contactId) {
    filterClauses.push({ contactId: query.contactId });
  }
  if (query.visitorId) {
    filterClauses.push({ visitorId: query.visitorId });
  }
  if (query.eventType) {
    filterClauses.push({ eventType: query.eventType });
  }

  const fromDate = resolveDateBoundary(query.from, 'start', timeZone);
  const toDate = resolveDateBoundary(query.to, 'end', timeZone);
  if (fromDate || toDate) {
    const occurredRange = {};
    if (fromDate) occurredRange.$gte = fromDate;
    if (toDate) occurredRange.$lte = toDate;
    filterClauses.push({ occurredAt: occurredRange });
  }

  const mongoFilter =
    filterClauses.length === 1 ? filterClauses[0] : { $and: filterClauses };
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const [docs, totalItems] = await Promise.all([
    Activity.find(mongoFilter)
      .sort({ [sortBy]: sortDirection, _id: sortDirection })
      .skip(skip)
      .limit(limit)
      .lean(),
    Activity.countDocuments(mongoFilter),
  ]);

  return {
    items: docs.map(toActivityDTO),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}
