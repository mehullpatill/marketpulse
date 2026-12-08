import { z } from 'zod';
import {
  CRM_LEAD_SOURCES,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from '../models/Lead.js';
import { objectIdSchema } from '../utils/objectId.js';
import { emptyObjectSchema } from './authValidators.js';

const DECIMAL_STRING_REGEX = /^\d+(?:\.\d{1,2})?$/;

const estimatedValueSchema = z
  .union([z.string(), z.number()], {
    error: 'estimatedValue must be a non-negative decimal string or number.',
  })
  .transform((val, ctx) => {
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val < 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'estimatedValue must be a finite non-negative amount.',
        });
        return z.NEVER;
      }
      const fixed = val.toFixed(2);
      if (!DECIMAL_STRING_REGEX.test(fixed)) {
        ctx.addIssue({
          code: 'custom',
          message: 'estimatedValue must be a valid non-negative decimal amount.',
        });
        return z.NEVER;
      }
      return fixed;
    }

    const trimmed = val.trim();
    if (!DECIMAL_STRING_REGEX.test(trimmed)) {
      ctx.addIssue({
        code: 'custom',
        message: 'estimatedValue must be a non-negative decimal string (up to 2 decimal places).',
      });
      return z.NEVER;
    }
    return trimmed;
  });

const currencySchema = z
  .string({ error: 'currency must be a 3-letter uppercase ISO 4217 code.' })
  .trim()
  .regex(/^[A-Z]{3}$/, 'currency must be a 3-letter uppercase ISO 4217 code.');

const expectedCloseDateSchema = z
  .string({ error: 'expectedCloseDate must be a valid ISO date string.' })
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), 'expectedCloseDate must be a valid ISO date.')
  .transform((val) => new Date(val));

export const leadIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const listLeadsQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z
      .enum(['title', 'status', 'estimatedValue', 'expectedCloseDate', 'createdAt', 'updatedAt'])
      .optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    q: z.string().trim().max(200, 'q must not exceed 200 characters.').optional(),
    status: z.enum(LEAD_STATUSES).optional(),
    companyId: objectIdSchema('companyId').optional(),
    contactId: objectIdSchema('contactId').optional(),
    assignedTo: objectIdSchema('assignedTo').optional(),
    unassigned: z.enum(['true', 'false']).optional(),
    source: z.enum(LEAD_SOURCES).optional(),
    campaignId: objectIdSchema('campaignId').optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.unassigned === 'true' && data.assignedTo !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['assignedTo'],
        message: 'Cannot combine unassigned=true with assignedTo.',
      });
    }
  });

export const createLeadBodySchema = z
  .object({
    title: z
      .string({ error: 'title is required.' })
      .trim()
      .min(1, 'title is required.')
      .max(200, 'title must not exceed 200 characters.'),
    companyId: objectIdSchema('companyId'),
    contactId: objectIdSchema('contactId').nullable().optional(),
    assignedTo: objectIdSchema('assignedTo').nullable().optional(),
    status: z.enum(LEAD_STATUSES).optional(),
    estimatedValue: estimatedValueSchema.nullable().optional(),
    currency: currencySchema.nullable().optional(),
    expectedCloseDate: expectedCloseDateSchema.nullable().optional(),
    source: z.enum(CRM_LEAD_SOURCES).nullable().optional(),
  })
  .strict();

export const updateLeadBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'title must not be empty.')
      .max(200, 'title must not exceed 200 characters.')
      .optional(),
    contactId: objectIdSchema('contactId').nullable().optional(),
    status: z.enum(LEAD_STATUSES).optional(),
    estimatedValue: estimatedValueSchema.nullable().optional(),
    currency: currencySchema.nullable().optional(),
    expectedCloseDate: expectedCloseDateSchema.nullable().optional(),
    source: z.enum(CRM_LEAD_SOURCES).nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['_root'],
        message: 'At least one updatable field must be provided.',
      });
    }
  });

export const assignLeadBodySchema = z
  .object({
    assignedTo: objectIdSchema('assignedTo').nullable(),
  })
  .strict();

export const addLeadNoteBodySchema = z
  .object({
    body: z
      .string({ error: 'body is required.' })
      .trim()
      .min(1, 'body is required.')
      .max(2000, 'body must not exceed 2000 characters.'),
  })
  .strict();

export { emptyObjectSchema };
