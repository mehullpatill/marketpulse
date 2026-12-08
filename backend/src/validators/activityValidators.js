import { z } from 'zod';
import { ACTIVITY_EVENT_TYPES } from '../models/Activity.js';
import { objectIdSchema } from '../utils/objectId.js';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoOrCalendarDate(val) {
  const trimmed = val.trim();
  if (ISO_DATE_ONLY_REGEX.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() + 1 === m &&
      dt.getUTCDate() === d
    );
  }
  return !Number.isNaN(Date.parse(trimmed));
}

const dateBoundarySchema = z
  .string({ error: 'Date filter must be a valid ISO date string.' })
  .trim()
  .refine(isValidIsoOrCalendarDate, 'Date filter must be a valid ISO date string.');

export const listActivitiesQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z.enum(['occurredAt', 'createdAt']).optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    companyId: objectIdSchema('companyId').optional(),
    contactId: objectIdSchema('contactId').optional(),
    visitorId: z
      .string()
      .trim()
      .min(1, 'visitorId must not be empty.')
      .max(128, 'visitorId must not exceed 128 characters.')
      .optional(),
    eventType: z.enum(ACTIVITY_EVENT_TYPES).optional(),
    from: dateBoundarySchema.optional(),
    to: dateBoundarySchema.optional(),
    includeAnonymous: z.enum(['true', 'false']).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.from && val.to) {
      const fromMs = Date.parse(val.from);
      const toMs = Date.parse(val.to);
      if (fromMs > toMs) {
        ctx.addIssue({
          code: 'custom',
          path: ['from'],
          message: 'from date must be on or before to date.',
        });
      }
    }
  });
