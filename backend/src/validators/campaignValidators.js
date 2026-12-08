import { z } from 'zod';
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_TARGET_METRICS,
} from '../models/Campaign.js';
import { COMPANY_INDUSTRIES, COMPANY_SIZES } from '../models/Company.js';
import { objectIdSchema } from '../utils/objectId.js';
import { emptyObjectSchema } from './authValidators.js';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const campaignDateSchema = z
  .string({ error: 'Date must be a valid YYYY-MM-DD or ISO-8601 date string.' })
  .trim()
  .refine((val) => {
    if (ISO_DATE_ONLY_REGEX.test(val)) {
      const [y, m, d] = val.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() + 1 === m &&
        dt.getUTCDate() === d
      );
    }
    return z.iso.datetime({ offset: true }).safeParse(val).success;
  }, 'Date must be a valid YYYY-MM-DD calendar date or ISO-8601 date-time with timezone.');

export const audienceCriteriaSchema = z
  .object({
    industry: z.enum(COMPANY_INDUSTRIES).optional(),
    location: z.string().trim().min(1, 'location must not be empty.').max(200).optional(),
    minIntentScore: z
      .number({ error: 'minIntentScore must be an integer between 0 and 80.' })
      .int('minIntentScore must be an integer between 0 and 80.')
      .min(0, 'minIntentScore must be between 0 and 80.')
      .max(80, 'minIntentScore must be between 0 and 80.')
      .optional(),
    companySize: z.enum(COMPANY_SIZES).optional(),
  })
  .strict();

export const campaignIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const listCampaignsQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z
      .enum(['name', 'status', 'startAt', 'endAt', 'createdAt'])
      .optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    q: z.string().trim().max(200, 'q must not exceed 200 characters.').optional(),
    status: z.enum(CAMPAIGN_STATUSES).optional(),
    targetMetric: z.enum(CAMPAIGN_TARGET_METRICS).optional(),
  })
  .strict();

export const createCampaignBodySchema = z
  .object({
    name: z
      .string({ error: 'name is required.' })
      .trim()
      .min(1, 'name is required.')
      .max(200, 'name must not exceed 200 characters.'),
    description: z
      .string()
      .trim()
      .max(2000, 'description must not exceed 2000 characters.')
      .nullable()
      .optional(),
    status: z.enum(CAMPAIGN_STATUSES).optional(),
    startAt: campaignDateSchema,
    endAt: campaignDateSchema,
    audienceCriteria: audienceCriteriaSchema.optional(),
    targetMetric: z.enum(CAMPAIGN_TARGET_METRICS),
    targetValue: z
      .number({ error: 'targetValue must be a positive integer.' })
      .int('targetValue must be a positive integer.')
      .min(1, 'targetValue must be at least 1.'),
  })
  .strict();

export const updateCampaignBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'name must not be empty.')
      .max(200, 'name must not exceed 200 characters.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'description must not exceed 2000 characters.')
      .nullable()
      .optional(),
    status: z.enum(CAMPAIGN_STATUSES).optional(),
    startAt: campaignDateSchema.optional(),
    endAt: campaignDateSchema.optional(),
    audienceCriteria: audienceCriteriaSchema.optional(),
    targetMetric: z.enum(CAMPAIGN_TARGET_METRICS).optional(),
    targetValue: z
      .number({ error: 'targetValue must be a positive integer.' })
      .int('targetValue must be a positive integer.')
      .min(1, 'targetValue must be at least 1.')
      .optional(),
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

export const listCampaignMembersQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    activeOnly: z.enum(['true', 'false']).optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
  })
  .strict();

export { emptyObjectSchema };
