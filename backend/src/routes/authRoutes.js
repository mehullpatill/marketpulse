import express from 'express';
import { createAuthController } from '../controllers/authController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import {
  changePasswordBodySchema,
  emptyObjectSchema,
  loginBodySchema,
  registerBodySchema,
} from '../validators/authValidators.js';

export function createAuthRouter({ config, rateLimiters }) {
  const router = express.Router();
  const controller = createAuthController(config);
  const authenticate = createAuthenticateMiddleware(config);
  const authenticateNoRefresh = createAuthenticateMiddleware(config, { refreshCookie: false });

  router.post(
    '/register',
    rateLimiters.register,
    validateRequest({ query: emptyObjectSchema, body: registerBodySchema }),
    controller.register
  );

  router.post(
    '/login',
    rateLimiters.login,
    validateRequest({ query: emptyObjectSchema, body: loginBodySchema }),
    controller.login
  );

  router.post(
    '/logout',
    authenticateNoRefresh,
    validateRequest({ query: emptyObjectSchema, body: emptyObjectSchema }),
    controller.logout
  );

  router.get(
    '/me',
    authenticate,
    validateRequest({ query: emptyObjectSchema }),
    controller.me
  );

  router.patch(
    '/password',
    authenticate,
    validateRequest({ query: emptyObjectSchema, body: changePasswordBodySchema }),
    controller.changePassword
  );

  return router;
}
