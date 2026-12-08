import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { DEFAULT_TIMEZONE, isValidTimeZone } from '../utils/timezone.js';

const NAMED_PROXY_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);
const IPV4_OR_CIDR_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\/(?:3[0-2]|[12]?\d))?$/;
const IPV6_OR_CIDR_REGEX = /^[0-9a-fA-F:]+(?:\/(?:12[0-8]|1[01]\d|[1-9]?\d))?$/;

/**
 * Parse Express `trust proxy` configuration from TRUST_PROXY without hardcoding trust-all.
 * Accepts: unset/'0'/'false' -> false, 'true' -> true, positive integers ('1', '2', ...),
 * Express presets ('loopback', 'linklocal', 'uniquelocal'), or comma-separated IP/CIDR subnets.
 */
export function parseTrustProxy(rawValue) {
  if (rawValue === undefined || rawValue === null) {
    return false;
  }

  const trimmed = String(rawValue).trim();
  if (trimmed === '' || trimmed === '0' || trimmed.toLowerCase() === 'false') {
    return false;
  }

  if (trimmed.toLowerCase() === 'true') {
    return true;
  }

  if (/^\d+$/.test(trimmed)) {
    const hops = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(hops) && hops >= 0) {
      return hops === 0 ? false : hops;
    }
  }

  const tokens = trimmed.split(',').map((token) => token.trim());
  if (tokens.some((token) => token.length === 0)) {
    throw new Error('TRUST_PROXY subnet list must not contain empty entries');
  }

  const allValid = tokens.every(
    (token) =>
      NAMED_PROXY_PRESETS.has(token.toLowerCase()) ||
      IPV4_OR_CIDR_REGEX.test(token) ||
      (token.includes(':') && IPV6_OR_CIDR_REGEX.test(token))
  );

  if (!allValid) {
    throw new Error(
      'TRUST_PROXY must be 0, false, true, a non-negative integer, or a valid subnet/preset list'
    );
  }

  return tokens.map((token) =>
    NAMED_PROXY_PRESETS.has(token.toLowerCase()) ? token.toLowerCase() : token
  ).join(', ');
}

function isValidMongoUri(uri) {
  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    return false;
  }
  const withoutScheme = uri.replace(/^mongodb(?:\+srv)?:\/\//, '');
  return withoutScheme.length > 0 && !/\s/.test(uri);
}

function isValidHttpOrigin(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const emptyToUndefined = (val) =>
  typeof val === 'string' && val.trim() === '' ? undefined : val;

const envSchema = z
  .object({
    NODE_ENV: z.preprocess(
      emptyToUndefined,
      z.enum(['development', 'test', 'production']).default('development')
    ),
    PORT: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ error: 'PORT must be a number' })
        .int('PORT must be an integer')
        .min(1, 'PORT must be between 1 and 65535')
        .max(65535, 'PORT must be between 1 and 65535')
        .default(5000)
    ),
    MONGODB_URI: z
      .string({ error: 'MONGODB_URI is required' })
      .trim()
      .min(1, 'MONGODB_URI is required')
      .refine(isValidMongoUri, 'MONGODB_URI must be a valid mongodb:// or mongodb+srv:// URI'),
    JWT_SECRET: z
      .string({ error: 'JWT_SECRET is required' })
      .trim()
      .min(16, 'JWT_SECRET must be at least 16 characters')
      .refine(
        (val) => val !== '<replace-with-strong-random-secret>',
        'JWT_SECRET must not use the example placeholder'
      ),
    JWT_EXPIRES_IN: z.preprocess(emptyToUndefined, z.string().trim().min(1).default('1h')),
    APP_TIMEZONE: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .min(1)
        .default(DEFAULT_TIMEZONE)
        .refine(isValidTimeZone, 'APP_TIMEZONE must be a valid IANA timezone name')
    ),
    TRUST_PROXY: z.unknown().optional().transform((val, ctx) => {
      try {
        return parseTrustProxy(val);
      } catch (err) {
        ctx.addIssue({
          code: 'custom',
          message: err.message,
        });
        return z.NEVER;
      }
    }),
    CRM_ORIGIN: z.string().trim().optional(),
    DEMO_ORIGIN: z.string().trim().optional(),
    SEED_ADMIN_NAME: z.string().trim().optional(),
    SEED_ADMIN_EMAIL: z.string().trim().optional(),
    SEED_ADMIN_PASSWORD: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const isProd = data.NODE_ENV === 'production';

    if (isProd && !data.CRM_ORIGIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['CRM_ORIGIN'],
        message: 'CRM_ORIGIN is required in production',
      });
    } else if (data.CRM_ORIGIN && !isValidHttpOrigin(data.CRM_ORIGIN)) {
      ctx.addIssue({
        code: 'custom',
        path: ['CRM_ORIGIN'],
        message: 'CRM_ORIGIN must be a valid HTTP(S) URL',
      });
    }

    if (isProd && !data.DEMO_ORIGIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_ORIGIN'],
        message: 'DEMO_ORIGIN is required in production',
      });
    } else if (data.DEMO_ORIGIN && !isValidHttpOrigin(data.DEMO_ORIGIN)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_ORIGIN'],
        message: 'DEMO_ORIGIN must be a valid HTTP(S) URL',
      });
    }
  });

/**
 * Validate and normalize environment configuration without mutating or logging secret values.
 */
export function parseEnv(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const summary = result.error.issues
      .map((issue) => {
        const key = issue.path.length > 0 ? issue.path.join('.') : 'env';
        return `${key}: ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid environment configuration: ${summary}`);
  }

  const parsed = result.data;
  const crmOriginRaw = parsed.CRM_ORIGIN || 'http://localhost:5173';
  const demoOriginRaw = parsed.DEMO_ORIGIN || 'http://localhost:5500';

  return Object.freeze({
    ...parsed,
    CRM_ORIGIN: new URL(crmOriginRaw).origin,
    DEMO_ORIGIN: new URL(demoOriginRaw).origin,
  });
}

/**
 * Load `.env.local` and `.env` outside test mode (without overriding already-set variables),
 * then parse and return validated configuration.
 */
export function loadEnv(options = {}) {
  const cwd = options.cwd || process.cwd();
  const nodeEnv = options.rawEnv?.NODE_ENV ?? process.env.NODE_ENV;

  if (!options.rawEnv && nodeEnv !== 'test') {
    const candidateFiles = options.envFiles || ['.env.local', '.env'];
    for (const file of candidateFiles) {
      const fullPath = path.resolve(cwd, file);
      if (fs.existsSync(fullPath)) {
        dotenv.config({ path: fullPath, quiet: true, override: false });
      }
    }
  }

  return parseEnv(options.rawEnv || process.env);
}
