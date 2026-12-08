import { z } from 'zod';

export const MAX_PASSWORD_BYTES = 72;
export const MIN_PASSWORD_CHARS = 8;

export const emailSchema = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(254, 'Email must not exceed 254 characters.')
  .pipe(z.email('Invalid email address.'));

export const passwordPolicySchema = z
  .string({ error: 'Password is required.' })
  .min(MIN_PASSWORD_CHARS, `Password must be at least ${MIN_PASSWORD_CHARS} characters.`)
  .refine(
    (val) => Buffer.byteLength(val, 'utf8') <= MAX_PASSWORD_BYTES,
    `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.`
  );

export const emptyObjectSchema = z.object({}).strict();

export const registerBodySchema = z
  .object({
    name: z
      .string({ error: 'Name is required.' })
      .trim()
      .min(1, 'Name is required.')
      .max(120, 'Name must not exceed 120 characters.'),
    email: emailSchema,
    password: passwordPolicySchema,
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: emailSchema,
    password: z
      .string({ error: 'Password is required.' })
      .min(1, 'Password is required.')
      .max(256, 'Password is invalid.'),
  })
  .strict();

export const updateOwnProfileBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name must not be empty.')
      .max(120, 'Name must not exceed 120 characters.')
      .optional(),
    email: emailSchema.optional(),
    currentPassword: z.string().min(1, 'Current password must not be empty.').optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.name === undefined && data.email === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['_root'],
        message: 'At least one of name or email must be provided.',
      });
    }

    if (data.email !== undefined && !data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['currentPassword'],
        message: 'currentPassword is required when changing email.',
      });
    }
  });

export const changePasswordBodySchema = z
  .object({
    currentPassword: z
      .string({ error: 'Current password is required.' })
      .min(1, 'Current password is required.'),
    newPassword: passwordPolicySchema,
  })
  .strict();
