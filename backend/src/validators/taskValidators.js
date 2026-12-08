import { z } from 'zod';
import {
  TASK_DISPLAY_STATUSES,
  TASK_PERSISTED_STATUSES,
} from '../models/Task.js';
import { objectIdSchema } from '../utils/objectId.js';
import { emptyObjectSchema } from './authValidators.js';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDateOrDateTime(val) {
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
  return z.iso.datetime({ offset: true }).safeParse(trimmed).success;
}

const taskDateInputSchema = z
  .string({ error: 'Date must be a valid YYYY-MM-DD or ISO-8601 date-time string.' })
  .trim()
  .refine(
    isValidIsoDateOrDateTime,
    'Date must be a valid YYYY-MM-DD calendar date or ISO-8601 date-time with timezone.'
  );

export const taskIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const listTasksQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z.enum(['dueAt', 'status', 'createdAt', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    q: z.string().trim().max(200, 'q must not exceed 200 characters.').optional(),
    status: z.enum(TASK_DISPLAY_STATUSES).optional(),
    companyId: objectIdSchema('companyId').optional(),
    leadId: objectIdSchema('leadId').optional(),
    assignedTo: objectIdSchema('assignedTo').optional(),
    dueFrom: taskDateInputSchema.optional(),
    dueTo: taskDateInputSchema.optional(),
  })
  .strict();

export const createTaskBodySchema = z
  .object({
    title: z
      .string({ error: 'title is required.' })
      .trim()
      .min(1, 'title is required.')
      .max(200, 'title must not exceed 200 characters.'),
    description: z
      .string()
      .trim()
      .max(2000, 'description must not exceed 2000 characters.')
      .nullable()
      .optional(),
    companyId: objectIdSchema('companyId'),
    leadId: objectIdSchema('leadId').nullable().optional(),
    assignedTo: objectIdSchema('assignedTo').optional(),
    status: z
      .enum(['Pending', 'In Progress'], {
        error: 'status must be Pending or In Progress (Overdue cannot be persisted).',
      })
      .optional(),
    dueAt: taskDateInputSchema,
  })
  .strict();

export const updateTaskBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'title cannot be empty.')
      .max(200, 'title must not exceed 200 characters.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'description must not exceed 2000 characters.')
      .nullable()
      .optional(),
    leadId: objectIdSchema('leadId').nullable().optional(),
    assignedTo: objectIdSchema('assignedTo').optional(),
    status: z
      .enum(TASK_PERSISTED_STATUSES, {
        error: 'status must be Pending, In Progress, or Completed (Overdue cannot be persisted).',
      })
      .optional(),
    dueAt: taskDateInputSchema.optional(),
  })
  .strict()
  .refine(
    (val) => Object.keys(val).length > 0,
    'At least one field must be provided for update.'
  );

export { emptyObjectSchema };
