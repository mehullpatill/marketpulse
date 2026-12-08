import { z } from 'zod';
import { normalizePhone } from '../models/Contact.js';
import { objectIdSchema } from '../utils/objectId.js';
import { emptyObjectSchema } from './authValidators.js';

const contactEmailSchema = z
  .string({ error: 'email must be a valid email address.' })
  .trim()
  .toLowerCase()
  .max(254, 'email must not exceed 254 characters.')
  .pipe(z.email('Invalid email address.'));

const contactPhoneSchema = z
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

export const contactIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const listContactsQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z
      .enum(['firstName', 'lastName', 'email', 'createdAt', 'updatedAt'])
      .optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    q: z.string().trim().max(200, 'q must not exceed 200 characters.').optional(),
    companyId: objectIdSchema('companyId').optional(),
  })
  .strict();

export const createContactBodySchema = z
  .object({
    companyId: objectIdSchema('companyId'),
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
    email: contactEmailSchema.nullable().optional(),
    phone: contactPhoneSchema.nullable().optional(),
    jobTitle: z
      .string()
      .trim()
      .min(1, 'jobTitle must not be empty.')
      .max(120, 'jobTitle must not exceed 120 characters.')
      .nullable()
      .optional(),
  })
  .strict();

export const updateContactBodySchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(1, 'firstName must not be empty.')
      .max(100, 'firstName must not exceed 100 characters.')
      .optional(),
    lastName: z
      .string()
      .trim()
      .min(1, 'lastName must not be empty.')
      .max(100, 'lastName must not exceed 100 characters.')
      .nullable()
      .optional(),
    email: contactEmailSchema.nullable().optional(),
    phone: contactPhoneSchema.nullable().optional(),
    jobTitle: z
      .string()
      .trim()
      .min(1, 'jobTitle must not be empty.')
      .max(120, 'jobTitle must not exceed 120 characters.')
      .nullable()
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

export const deleteContactBodySchema = z
  .object({
    replacementContactId: objectIdSchema('replacementContactId').optional(),
  })
  .strict()
  .optional()
  .transform((val) => val ?? {});

export { emptyObjectSchema };
