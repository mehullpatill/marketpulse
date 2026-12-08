import { z } from 'zod';
import { USER_ROLES, USER_STATUSES } from '../models/User.js';
import { emptyObjectSchema } from './authValidators.js';
import { objectIdSchema } from '../utils/objectId.js';

export const userIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const listUsersQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    sortBy: z.enum(['name', 'email', 'role', 'status', 'createdAt']).optional(),
    sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
    q: z.string().trim().max(200, 'q must not exceed 200 characters.').optional(),
    role: z.enum(USER_ROLES).optional(),
    status: z.enum(USER_STATUSES).optional(),
  })
  .strict();

export const approveUserBodySchema = z
  .object({
    role: z.enum(USER_ROLES, { error: 'Valid role is required.' }),
    managerId: objectIdSchema('managerId').optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === 'Sales Representative' && !data.managerId) {
      ctx.addIssue({
        code: 'custom',
        path: ['managerId'],
        message: 'managerId is required when approving a Sales Representative.',
      });
    }

    if (data.role !== 'Sales Representative' && data.managerId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['managerId'],
        message: 'managerId must be omitted for non-Sales Representative roles.',
      });
    }
  });

export const setUserManagerBodySchema = z
  .object({
    managerId: objectIdSchema('managerId'),
  })
  .strict();

export const changeUserRoleBodySchema = z
  .object({
    role: z.enum(USER_ROLES, { error: 'Valid role is required.' }),
    managerId: objectIdSchema('managerId').optional(),
    replacementUserId: objectIdSchema('replacementUserId').optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === 'Sales Representative' && !data.managerId) {
      ctx.addIssue({
        code: 'custom',
        path: ['managerId'],
        message: 'managerId is required when changing role to Sales Representative.',
      });
    }

    if (data.role !== 'Sales Representative' && data.managerId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['managerId'],
        message: 'managerId must be omitted for non-Sales Representative roles.',
      });
    }
  });

export const disableUserBodySchema = z
  .object({
    status: z.literal('Disabled', { error: 'status must be Disabled.' }),
    replacementUserId: objectIdSchema('replacementUserId').optional(),
  })
  .strict();

export const deleteUserBodySchema = z
  .object({
    replacementUserId: objectIdSchema('replacementUserId').optional(),
  })
  .strict()
  .optional()
  .transform((val) => val ?? {});

export { emptyObjectSchema };
