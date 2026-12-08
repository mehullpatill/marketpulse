import express from 'express';
import { createTaskController } from '../controllers/taskController.js';
import { createAuthenticateMiddleware } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validate.js';
import {
  createTaskBodySchema,
  emptyObjectSchema,
  listTasksQuerySchema,
  taskIdParamSchema,
  updateTaskBodySchema,
} from '../validators/taskValidators.js';

export function createTaskRouter({ config }) {
  const router = express.Router();
  const taskController = createTaskController();
  const authenticate = createAuthenticateMiddleware(config);

  const taskRoles = requireRoles(
    'Admin',
    'Sales Manager',
    'Sales Representative'
  );

  router.get(
    '/',
    authenticate,
    taskRoles,
    validateRequest({ query: listTasksQuerySchema }),
    taskController.list
  );

  router.post(
    '/',
    authenticate,
    taskRoles,
    validateRequest({ query: emptyObjectSchema, body: createTaskBodySchema }),
    taskController.create
  );

  router.get(
    '/:id',
    authenticate,
    taskRoles,
    validateRequest({ params: taskIdParamSchema, query: emptyObjectSchema }),
    taskController.getById
  );

  router.patch(
    '/:id',
    authenticate,
    taskRoles,
    validateRequest({
      params: taskIdParamSchema,
      query: emptyObjectSchema,
      body: updateTaskBodySchema,
    }),
    taskController.update
  );

  router.delete(
    '/:id',
    authenticate,
    taskRoles,
    validateRequest({ params: taskIdParamSchema, query: emptyObjectSchema }),
    taskController.remove
  );

  return router;
}
