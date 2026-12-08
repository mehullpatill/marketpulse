import express from 'express';
import { createActivityController } from '../controllers/activityController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import { listActivitiesQuerySchema } from '../validators/activityValidators.js';

export function createActivityRouter({ config }) {
  const router = express.Router();
  const controller = createActivityController();
  const authenticate = createAuthenticateMiddleware(config);
  const allowedRoles = requireRoles('Admin', 'Sales Manager', 'Sales Representative');

  router.get(
    '/',
    authenticate,
    allowedRoles,
    validateRequest({ query: listActivitiesQuerySchema }),
    controller.list
  );

  return router;
}
