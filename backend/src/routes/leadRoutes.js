import express from 'express';
import { createLeadController } from '../controllers/leadController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import {
  addLeadNoteBodySchema,
  assignLeadBodySchema,
  createLeadBodySchema,
  emptyObjectSchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  updateLeadBodySchema,
} from '../validators/leadValidators.js';

export function createLeadRouter({ config }) {
  const router = express.Router();
  const leadController = createLeadController();
  const authenticate = createAuthenticateMiddleware(config);

  const salesAndAdminRoles = requireRoles(
    'Admin',
    'Sales Manager',
    'Sales Representative'
  );
  const managerOrAdmin = requireRoles('Admin', 'Sales Manager');

  router.get(
    '/',
    authenticate,
    salesAndAdminRoles,
    validateRequest({ query: listLeadsQuerySchema }),
    leadController.list
  );

  router.post(
    '/',
    authenticate,
    salesAndAdminRoles,
    validateRequest({ query: emptyObjectSchema, body: createLeadBodySchema }),
    leadController.create
  );

  router.get(
    '/:id',
    authenticate,
    salesAndAdminRoles,
    validateRequest({ params: leadIdParamSchema, query: emptyObjectSchema }),
    leadController.getById
  );

  router.put(
    '/:id',
    authenticate,
    salesAndAdminRoles,
    validateRequest({
      params: leadIdParamSchema,
      query: emptyObjectSchema,
      body: updateLeadBodySchema,
    }),
    leadController.update
  );

  router.patch(
    '/:id/assign',
    authenticate,
    managerOrAdmin,
    validateRequest({
      params: leadIdParamSchema,
      query: emptyObjectSchema,
      body: assignLeadBodySchema,
    }),
    leadController.assign
  );

  router.post(
    '/:id/notes',
    authenticate,
    salesAndAdminRoles,
    validateRequest({
      params: leadIdParamSchema,
      query: emptyObjectSchema,
      body: addLeadNoteBodySchema,
    }),
    leadController.addNote
  );

  return router;
}
