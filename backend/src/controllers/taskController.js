import {
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  updateTask,
} from '../services/taskService.js';
import { sendSuccess } from '../utils/response.js';

function serviceOptions(req) {
  return {
    timeZone: req.app?.locals?.appTimeZone,
    nowProvider: req.app?.locals?.taskNowProvider,
  };
}

export function createTaskController() {
  return {
    async list(req, res, next) {
      try {
        const result = await listTasks(
          req.validated.query,
          req.user,
          serviceOptions(req)
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { items: result.items },
          meta: { pagination: result.pagination },
        });
      } catch (err) {
        return next(err);
      }
    },

    async create(req, res, next) {
      try {
        const task = await createTask(
          req.validated.body,
          req.user,
          serviceOptions(req)
        );
        return sendSuccess(res, {
          statusCode: 201,
          data: { task },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const task = await getTaskById(
          req.validated.params.id,
          req.user,
          serviceOptions(req)
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { task },
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        const task = await updateTask(
          req.validated.params.id,
          req.validated.body,
          req.user,
          serviceOptions(req)
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { task },
        });
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const result = await deleteTask(req.validated.params.id, req.user);
        return sendSuccess(res, {
          statusCode: 200,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
