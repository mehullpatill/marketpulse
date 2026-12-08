import express from 'express';
import { createCampaignController } from '../controllers/campaignController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import {
  campaignIdParamSchema,
  createCampaignBodySchema,
  emptyObjectSchema,
  listCampaignMembersQuerySchema,
  listCampaignsQuerySchema,
  updateCampaignBodySchema,
} from '../validators/campaignValidators.js';

export function createCampaignRouter({ config }) {
  const router = express.Router();
  const controller = createCampaignController({ timeZone: config.APP_TIMEZONE });
  const authenticate = createAuthenticateMiddleware(config);

  const allCrmRoles = requireRoles(
    'Admin',
    'Marketing Manager',
    'Sales Manager',
    'Sales Representative'
  );
  const campaignManagers = requireRoles('Admin', 'Marketing Manager');

  router.get(
    '/',
    authenticate,
    allCrmRoles,
    validateRequest({ query: listCampaignsQuerySchema }),
    controller.list
  );

  router.post(
    '/',
    authenticate,
    campaignManagers,
    validateRequest({ query: emptyObjectSchema, body: createCampaignBodySchema }),
    controller.create
  );

  router.get(
    '/:id',
    authenticate,
    allCrmRoles,
    validateRequest({ params: campaignIdParamSchema, query: emptyObjectSchema }),
    controller.getById
  );

  router.patch(
    '/:id',
    authenticate,
    campaignManagers,
    validateRequest({
      params: campaignIdParamSchema,
      query: emptyObjectSchema,
      body: updateCampaignBodySchema,
    }),
    controller.update
  );

  router.delete(
    '/:id',
    authenticate,
    campaignManagers,
    validateRequest({
      params: campaignIdParamSchema,
      query: emptyObjectSchema,
      body: emptyObjectSchema,
    }),
    controller.remove
  );

  router.get(
    '/:id/members',
    authenticate,
    campaignManagers,
    validateRequest({
      params: campaignIdParamSchema,
      query: listCampaignMembersQuerySchema,
    }),
    controller.members
  );

  router.get(
    '/:id/report',
    authenticate,
    campaignManagers,
    validateRequest({ params: campaignIdParamSchema, query: emptyObjectSchema }),
    controller.report
  );

  return router;
}
