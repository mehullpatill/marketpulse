import express from 'express';
import { createNotificationController } from '../controllers/notificationController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import {
  emptyObjectSchema,
  listNotificationsQuerySchema,
  notificationIdParamSchema,
} from '../validators/notificationValidators.js';

export function createNotificationRouter({ config }) {
  const router = express.Router();
  const controller = createNotificationController();
  const authenticate = createAuthenticateMiddleware(config);

  router.get(
    '/',
    authenticate,
    validateRequest({ query: listNotificationsQuerySchema }),
    controller.list
  );

  // Register `/read-all` before `/:id/read` so `read-all` is never matched as `:id`.
  router.patch(
    '/read-all',
    authenticate,
    validateRequest({ query: emptyObjectSchema, body: emptyObjectSchema }),
    controller.markAllRead
  );

  router.patch(
    '/:id/read',
    authenticate,
    validateRequest({
      params: notificationIdParamSchema,
      query: emptyObjectSchema,
      body: emptyObjectSchema,
    }),
    controller.markRead
  );

  return router;
}
