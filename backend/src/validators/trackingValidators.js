import { z } from 'zod';
import { PUBLIC_TRACKING_EVENT_TYPES } from '../models/Activity.js';
import { normalizePhone } from '../models/Contact.js';
import { createValidationError } from '../utils/errors.js';
import { normalizeDomain } from './companyValidators.js';

export const EVENT_METADATA_ALLOWLIST = Object.freeze({
  homepage_visit: ['referrer', 'landingSection'],
  product_page_visit: ['referrer', 'productId', 'productName'],
  pricing_page_visit: ['referrer', 'pricingPlan', 'billingCycle'],
  brochure_download: ['referrer', 'brochureId', 'brochureTitle'],
  contact_form_submission: ['referrer', 'enquiryCategory', 'subject'],
  repeat_visit: ['referrer', 'targetEventType'],
});

const SENSITIVE_KEY_PATTERN = /(password|token|secret|auth|cookie|ssn)/i;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_PAST_AGE_MS = 365 * 24 * 60 * 60 * 1000;

function isValidPageOrUrl(value) {
  if (value.startsWith('/')) {
    return !value.startsWith('//');
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const pageSchema = z
  .string({ error: 'page must be a string.' })
  .trim()
  .min(1, 'page must not be empty.')
  .max(500, 'page must not exceed 500 characters.')
  .refine(isValidPageOrUrl, 'page must be a relative path or HTTP(S) URL.');

const sessionIdSchema = z
  .string({ error: 'sessionId must be a string.' })
  .trim()
  .min(1, 'sessionId must not be empty.')
  .max(128, 'sessionId must not exceed 128 characters.');

const visitorIdSchema = z
  .string({ error: 'visitorId is required.' })
  .trim()
  .min(1, 'visitorId is required.')
  .max(128, 'visitorId must not exceed 128 characters.');

const occurredAtSchema = z
  .string({ error: 'occurredAt must be an ISO-8601 date-time string.' })
  .trim()
  .pipe(
    z.iso.datetime({
      offset: true,
      error: 'occurredAt must be a valid ISO-8601 date-time string with timezone.',
    })
  )
  .transform((val) => new Date(val))
  .refine(
    (date) => date.getTime() <= Date.now() + MAX_FUTURE_SKEW_MS,
    'occurredAt cannot be unreasonably far in the future.'
  )
  .refine(
    (date) => date.getTime() >= Date.now() - MAX_PAST_AGE_MS,
    'occurredAt is too far in the past.'
  );

function validateEventMetadata(metadata, eventType, ctx) {
  if (metadata === undefined) {
    return {};
  }
  if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) {
    ctx.addIssue({
      code: 'custom',
      path: ['metadata'],
      message: 'metadata must be a flat JSON object.',
    });
    return z.NEVER;
  }

  const allowedKeys = EVENT_METADATA_ALLOWLIST[eventType] || [];
  const sanitized = {};

  for (const [key, rawVal] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['metadata', key],
        message: `Sensitive metadata key "${key}" is not permitted.`,
      });
      continue;
    }
    if (!allowedKeys.includes(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['metadata', key],
        message: `Metadata key "${key}" is not allowed for ${eventType}.`,
      });
      continue;
    }
    if (typeof rawVal !== 'string') {
      ctx.addIssue({
        code: 'custom',
        path: ['metadata', key],
        message: `Metadata field "${key}" must be a primitive string.`,
      });
      continue;
    }
    const trimmed = rawVal.trim();
    const maxLen = key === 'referrer' ? 500 : 200;
    if (trimmed.length > maxLen) {
      ctx.addIssue({
        code: 'custom',
        path: ['metadata', key],
        message: `Metadata field "${key}" must not exceed ${maxLen} characters.`,
      });
      continue;
    }
    if (trimmed.length > 0) {
      sanitized[key] = trimmed;
    }
  }

  return sanitized;
}

export const trackingEventsBodySchema = z
  .object({
    visitorId: visitorIdSchema,
    eventType: z.enum(PUBLIC_TRACKING_EVENT_TYPES, {
      error:
        'eventType must be one of homepage_visit, product_page_visit, pricing_page_visit, brochure_download, repeat_visit.',
    }),
    page: pageSchema.optional(),
    sessionId: sessionIdSchema.optional(),
    occurredAt: occurredAtSchema.optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    data.metadata = validateEventMetadata(data.metadata, data.eventType, ctx);
  });

const identifyEmailSchema = z
  .string({ error: 'email is required.' })
  .trim()
  .toLowerCase()
  .max(254, 'email must not exceed 254 characters.')
  .pipe(z.email('Invalid email address.'))
  .refine((email) => {
    const domain = email.split('@')[1];
    return Boolean(domain && normalizeDomain(domain));
  }, 'email must contain a valid domain hostname.');

const identifyPhoneSchema = z
  .string({ error: 'phone must be a valid international phone number.' })
  .trim()
  .transform((val, ctx) => {
    const normalized = normalizePhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message:
          'phone must be a valid international phone number (7–15 digits, optional leading +).',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const trackingIdentifyBodySchema = z
  .object({
    visitorId: visitorIdSchema,
    sessionId: sessionIdSchema.optional(),
    page: pageSchema.optional(),
    occurredAt: occurredAtSchema.optional(),
    firstName: z
      .string({ error: 'firstName is required.' })
      .trim()
      .min(1, 'firstName is required.')
      .max(100, 'firstName must not exceed 100 characters.'),
    lastName: z
      .string()
      .trim()
      .min(1, 'lastName must not be empty.')
      .max(100, 'lastName must not exceed 100 characters.')
      .nullable()
      .optional(),
    email: identifyEmailSchema,
    phone: identifyPhoneSchema.nullable().optional(),
    jobTitle: z
      .string()
      .trim()
      .min(1, 'jobTitle must not be empty.')
      .max(120, 'jobTitle must not exceed 120 characters.')
      .nullable()
      .optional(),
    companyName: z
      .string()
      .trim()
      .min(1, 'companyName must not be empty.')
      .max(200, 'companyName must not exceed 200 characters.')
      .nullable()
      .optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    data.metadata = validateEventMetadata(
      data.metadata,
      'contact_form_submission',
      ctx
    );
  });

/**
 * Validate required `Idempotency-Key` header (1–128 non-empty chars) and store on `req.idempotencyKey`.
 */
export function requireIdempotencyKeyHeader(req, _res, next) {
  const raw = req.get('Idempotency-Key');
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || trimmed.length > 128) {
    return next(
      createValidationError({
        'Idempotency-Key': [
          'Idempotency-Key header is required and must be 1–128 characters.',
        ],
      })
    );
  }
  req.idempotencyKey = trimmed;
  return next();
}
