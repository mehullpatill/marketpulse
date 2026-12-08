import express from 'express';
import { createAnalyticsController } from '../controllers/analyticsController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import { analyticsDateRangeQuerySchema } from '../validators/analyticsValidators.js';

export function createAnalyticsRouter({ config }) {
  const router = express.Router();
  const analyticsController = createAnalyticsController();
  const authenticate = createAuthenticateMiddleware(config);

  router.get(
    '/sales',
    authenticate,
    requireRoles('Admin', 'Sales Manager', 'Sales Representative'),
    validateRequest({ query: analyticsDateRangeQuerySchema }),
    analyticsController.sales
  );

  router.get(
    '/marketing',
    authenticate,
    requireRoles('Admin', 'Sales Manager', 'Marketing Manager'),
    validateRequest({ query: analyticsDateRangeQuerySchema }),
    analyticsController.marketing
  );

  return router;
}
