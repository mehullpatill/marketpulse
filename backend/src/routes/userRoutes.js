import express from 'express';
import { createAuthController } from '../controllers/authController.js';
import { createUserController } from '../controllers/userController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import { updateOwnProfileBodySchema } from '../validators/authValidators.js';
import {
  approveUserBodySchema,
  changeUserRoleBodySchema,
  deleteUserBodySchema,
  disableUserBodySchema,
  emptyObjectSchema,
  listUsersQuerySchema,
  setUserManagerBodySchema,
  userIdParamSchema,
} from '../validators/userValidators.js';

export function createUserRouter({ config }) {
  const router = express.Router();
  const authController = createAuthController(config);
  const userController = createUserController();
  const authenticate = createAuthenticateMiddleware(config);
  const adminOnly = requireRoles('Admin');

  router.patch(
    '/me',
    authenticate,
    validateRequest({ query: emptyObjectSchema, body: updateOwnProfileBodySchema }),
    authController.updateMe
  );

  router.get(
    '/',
    authenticate,
    adminOnly,
    validateRequest({ query: listUsersQuerySchema }),
    userController.list
  );

  router.post(
    '/:id/approve',
    authenticate,
    adminOnly,
    validateRequest({
      params: userIdParamSchema,
      query: emptyObjectSchema,
      body: approveUserBodySchema,
    }),
    userController.approve
  );

  router.post(
    '/:id/reject',
    authenticate,
    adminOnly,
    validateRequest({
      params: userIdParamSchema,
      query: emptyObjectSchema,
      body: emptyObjectSchema,
    }),
    userController.reject
  );

  router.patch(
    '/:id/manager',
    authenticate,
    adminOnly,
    validateRequest({
      params: userIdParamSchema,
      query: emptyObjectSchema,
      body: setUserManagerBodySchema,
    }),
    userController.setManager
  );

  router.patch(
    '/:id/role',
    authenticate,
    adminOnly,
    validateRequest({
      params: userIdParamSchema,
      query: emptyObjectSchema,
      body: changeUserRoleBodySchema,
    }),
    userController.changeRole
  );

  router.patch(
    '/:id/status',
    authenticate,
    adminOnly,
    validateRequest({
      params: userIdParamSchema,
      query: emptyObjectSchema,
      body: disableUserBodySchema,
    }),
    userController.disable
  );

  router.delete(
    '/:id',
    authenticate,
    adminOnly,
    validateRequest({
      params: userIdParamSchema,
      query: emptyObjectSchema,
      body: deleteUserBodySchema,
    }),
    userController.remove
  );

  return router;
}
