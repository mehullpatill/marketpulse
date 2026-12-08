import express from 'express';
import { createCompanyController } from '../controllers/companyController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import {
  assignCompanyOwnerBodySchema,
  companyIdParamSchema,
  createCompanyBodySchema,
  emptyObjectSchema,
  getCompanyQuerySchema,
  listCompaniesQuerySchema,
  updateCompanyBodySchema,
} from '../validators/companyValidators.js';

export function createCompanyRouter({
  config,
  campaignAudienceService = null,
  nowProvider = null,
}) {
  const router = express.Router();
  const companyController = createCompanyController({
    campaignAudienceService,
    nowProvider,
  });
  const authenticate = createAuthenticateMiddleware(config);

  const readRoles = requireRoles(
    'Admin',
    'Sales Manager',
    'Sales Representative',
    'Marketing Manager'
  );
  const writeRoles = requireRoles('Admin', 'Sales Manager', 'Sales Representative');
  const managerOrAdmin = requireRoles('Admin', 'Sales Manager');

  router.get(
    '/',
    authenticate,
    readRoles,
    validateRequest({ query: listCompaniesQuerySchema }),
    companyController.list
  );

  router.post(
    '/',
    authenticate,
    writeRoles,
    validateRequest({ query: emptyObjectSchema, body: createCompanyBodySchema }),
    companyController.create
  );

  router.get(
    '/:id',
    authenticate,
    readRoles,
    validateRequest({ params: companyIdParamSchema, query: getCompanyQuerySchema }),
    companyController.getById
  );

  router.patch(
    '/:id',
    authenticate,
    writeRoles,
    validateRequest({
      params: companyIdParamSchema,
      query: emptyObjectSchema,
      body: updateCompanyBodySchema,
    }),
    companyController.update
  );

  router.patch(
    '/:id/owner',
    authenticate,
    managerOrAdmin,
    validateRequest({
      params: companyIdParamSchema,
      query: emptyObjectSchema,
      body: assignCompanyOwnerBodySchema,
    }),
    companyController.assignOwner
  );

  router.delete(
    '/:id',
    authenticate,
    managerOrAdmin,
    validateRequest({
      params: companyIdParamSchema,
      query: emptyObjectSchema,
      body: emptyObjectSchema,
    }),
    companyController.archive
  );

  router.post(
    '/:id/restore',
    authenticate,
    managerOrAdmin,
    validateRequest({
      params: companyIdParamSchema,
      query: emptyObjectSchema,
      body: emptyObjectSchema,
    }),
    companyController.restore
  );

  return router;
}
