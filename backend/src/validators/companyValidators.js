import { z } from 'zod';
import {
  COMPANY_ACCOUNT_STATUSES,
  COMPANY_INDUSTRIES,
  COMPANY_SIZES,
  INTENT_TIERS,
} from '../models/Company.js';
import { objectIdSchema } from '../utils/objectId.js';
import { emptyObjectSchema } from './authValidators.js';

const HOSTNAME_REGEX =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const DECIMAL_STRING_REGEX = /^\d+(?:\.\d{1,2})?$/;

/**
 * Normalize and validate a domain hostname (lowercase, trimmed, no scheme/path/port).
 */
export function normalizeDomain(rawDomain) {
  const normalized = String(rawDomain).trim().toLowerCase().replace(/\.+$/, '');
  if (!HOSTNAME_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
}

function isValidHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const domainSchema = z
  .string({ error: 'domain must be a valid hostname string.' })
  .trim()
  .transform((val, ctx) => {
    const normalized = normalizeDomain(val);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'domain must be a valid lowercase hostname (e.g., acme.com).',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const websiteSchema = z
  .string({ error: 'website must be a valid HTTP(S) URL.' })
  .trim()
  .max(500, 'website must not exceed 500 characters.')
  .refine(isValidHttpUrl, 'website must be a valid HTTP or HTTPS URL.');

export const annualRevenueSchema = z
  .union([z.string(), z.number()], {
    error: 'annualRevenue must be a non-negative decimal string or number.',
  })
  .transform((val, ctx) => {
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val < 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'annualRevenue must be a finite non-negative amount in INR.',
        });
        return z.NEVER;
      }
      const fixed = val.toFixed(2);
      if (!DECIMAL_STRING_REGEX.test(fixed)) {
        ctx.addIssue({
          code: 'custom',
          message: 'annualRevenue must be a valid non-negative decimal amount.',
        });
        return z.NEVER;
      }
      return fixed;
    }

    const trimmed = val.trim();
    if (!DECIMAL_STRING_REGEX.test(trimmed)) {
      ctx.addIssue({
        code: 'custom',
        message: 'annualRevenue must be a non-negative decimal string (up to 2 decimal places).',
      });
      return z.NEVER;
    }
    return trimmed;
  });

const intentScoreQuerySchema = z
  .union([z.string(), z.number()])
  .transform((val, ctx) => {
    const text = String(val).trim();
    if (!/^\d+$/.test(text)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Intent score filter must be an integer between 0 and 80.',
      });
      return z.NEVER;
    }
    const num = Number.parseInt(text, 10);
    if (num < 0 || num > 80) {
      ctx.addIssue({
        code: 'custom',
        message: 'Intent score filter must be between 0 and 80.',
      });
      return z.NEVER;
    }
    return num;
  });

export const companyIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const getCompanyQuerySchema = z
  .object({
    includeArchived: z.enum(['true', 'false']).optional(),
  })
  .strict();

export const listCompaniesQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z.enum(['name', 'intentScore', 'annualRevenue', 'createdAt', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    q: z.string().trim().max(200, 'q must not exceed 200 characters.').optional(),
    industry: z.enum(COMPANY_INDUSTRIES).optional(),
    location: z.string().trim().min(1).max(200).optional(),
    companySize: z.enum(COMPANY_SIZES).optional(),
    accountStatus: z.enum(COMPANY_ACCOUNT_STATUSES).optional(),
    minIntentScore: intentScoreQuerySchema.optional(),
    maxIntentScore: intentScoreQuerySchema.optional(),
    intentTier: z.enum(INTENT_TIERS).optional(),
    ownerId: objectIdSchema('ownerId').optional(),
    unassigned: z.enum(['true', 'false']).optional(),
    archived: z.enum(['true', 'false']).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.minIntentScore !== undefined &&
      data.maxIntentScore !== undefined &&
      data.minIntentScore > data.maxIntentScore
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['minIntentScore'],
        message: 'minIntentScore must not exceed maxIntentScore.',
      });
    }

    if (data.unassigned === 'true' && data.ownerId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['ownerId'],
        message: 'Cannot combine unassigned=true with ownerId.',
      });
    }
  });

export const createCompanyBodySchema = z
  .object({
    name: z
      .string({ error: 'name is required.' })
      .trim()
      .min(1, 'name is required.')
      .max(200, 'name must not exceed 200 characters.'),
    domain: domainSchema.nullable().optional(),
    industry: z.enum(COMPANY_INDUSTRIES).nullable().optional(),
    website: websiteSchema.nullable().optional(),
    ownerId: objectIdSchema('ownerId').nullable().optional(),
    location: z.string().trim().min(1, 'location must not be empty.').max(200).nullable().optional(),
    employeeCount: z
      .number({ error: 'employeeCount must be a positive integer.' })
      .int('employeeCount must be a positive integer.')
      .min(1, 'employeeCount must be at least 1.')
      .max(10_000_000, 'employeeCount is out of range.')
      .nullable()
      .optional(),
    annualRevenue: annualRevenueSchema.nullable().optional(),
    accountStatus: z.enum(COMPANY_ACCOUNT_STATUSES).optional(),
  })
  .strict();

export const updateCompanyBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'name must not be empty.')
      .max(200, 'name must not exceed 200 characters.')
      .optional(),
    domain: domainSchema.nullable().optional(),
    industry: z.enum(COMPANY_INDUSTRIES).nullable().optional(),
    website: websiteSchema.nullable().optional(),
    location: z.string().trim().min(1, 'location must not be empty.').max(200).nullable().optional(),
    employeeCount: z
      .number({ error: 'employeeCount must be a positive integer.' })
      .int('employeeCount must be a positive integer.')
      .min(1, 'employeeCount must be at least 1.')
      .max(10_000_000, 'employeeCount is out of range.')
      .nullable()
      .optional(),
    annualRevenue: annualRevenueSchema.nullable().optional(),
    accountStatus: z.enum(COMPANY_ACCOUNT_STATUSES).optional(),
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

export const assignCompanyOwnerBodySchema = z
  .object({
    ownerId: objectIdSchema('ownerId').nullable(),
  })
  .strict();

export { emptyObjectSchema };
