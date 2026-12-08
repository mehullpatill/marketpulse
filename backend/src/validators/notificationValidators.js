import { z } from 'zod';
import { NOTIFICATION_TYPES } from '../models/Notification.js';
import { objectIdSchema } from '../utils/objectId.js';
import { emptyObjectSchema } from './authValidators.js';

export const notificationIdParamSchema = z
  .object({
    id: objectIdSchema('id'),
  })
  .strict();

export const listNotificationsQuerySchema = z
  .object({
    page: z.union([z.string(), z.number()]).optional(),
    pageSize: z.union([z.string(), z.number()]).optional(),
    unreadOnly: z.enum(['true', 'false']).optional(),
    type: z.enum(NOTIFICATION_TYPES).optional(),
  })
  .strict();

export { emptyObjectSchema };
