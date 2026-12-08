import express from 'express';
import { createContactController } from '../controllers/contactController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import {
  contactIdParamSchema,
  createContactBodySchema,
  deleteContactBodySchema,
  emptyObjectSchema,
  listContactsQuerySchema,
  updateContactBodySchema,
} from '../validators/contactValidators.js';

export function createContactRouter({ config }) {
  const router = express.Router();
  const contactController = createContactController();
  const authenticate = createAuthenticateMiddleware(config);

  const readRoles = requireRoles(
    'Admin',
    'Sales Manager',
    'Sales Representative',
    'Marketing Manager'
  );
  const writeRoles = requireRoles('Admin', 'Sales Manager', 'Sales Representative');
  const deleteRoles = requireRoles('Admin', 'Sales Manager');

  router.get(
    '/',
    authenticate,
    readRoles,
    validateRequest({ query: listContactsQuerySchema }),
    contactController.list
  );

  router.post(
    '/',
    authenticate,
    writeRoles,
    validateRequest({ query: emptyObjectSchema, body: createContactBodySchema }),
    contactController.create
  );

  router.get(
    '/:id',
    authenticate,
    readRoles,
    validateRequest({ params: contactIdParamSchema, query: emptyObjectSchema }),
    contactController.getById
  );

  router.patch(
    '/:id',
    authenticate,
    writeRoles,
    validateRequest({
      params: contactIdParamSchema,
      query: emptyObjectSchema,
      body: updateContactBodySchema,
    }),
    contactController.update
  );

  router.delete(
    '/:id',
    authenticate,
    deleteRoles,
    validateRequest({
      params: contactIdParamSchema,
      query: emptyObjectSchema,
      body: deleteContactBodySchema,
    }),
    contactController.remove
  );

  return router;
}
