import {
  approveUser,
  changeUserRole,
  deleteUser,
  disableUser,
  listUsers,
  rejectUser,
  setUserManager,
} from '../services/userAdminService.js';
import { sendSuccess } from '../utils/response.js';

export function createUserController() {
  return {
    async list(req, res, next) {
      try {
        const result = await listUsers(req.validated.query);
        return sendSuccess(res, {
          statusCode: 200,
          data: { items: result.items },
          meta: { pagination: result.pagination },
        });
      } catch (err) {
        return next(err);
      }
    },

    async approve(req, res, next) {
      try {
        const user = await approveUser(
          req.validated.params.id,
          req.validated.body,
          req.user._id
        );
        return sendSuccess(res, { statusCode: 200, data: { user } });
      } catch (err) {
        return next(err);
      }
    },

    async reject(req, res, next) {
      try {
        const user = await rejectUser(req.validated.params.id);
        return sendSuccess(res, { statusCode: 200, data: { user } });
      } catch (err) {
        return next(err);
      }
    },

    async setManager(req, res, next) {
      try {
        const user = await setUserManager(
          req.validated.params.id,
          req.validated.body.managerId
        );
        return sendSuccess(res, { statusCode: 200, data: { user } });
      } catch (err) {
        return next(err);
      }
    },

    async changeRole(req, res, next) {
      try {
        const result = await changeUserRole(
          req.validated.params.id,
          req.validated.body,
          { socketService: req.app?.locals?.socketService }
        );
        return sendSuccess(res, { statusCode: 200, data: result });
      } catch (err) {
        return next(err);
      }
    },

    async disable(req, res, next) {
      try {
        const result = await disableUser(
          req.validated.params.id,
          req.validated.body,
          { socketService: req.app?.locals?.socketService }
        );
        return sendSuccess(res, { statusCode: 200, data: result });
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const result = await deleteUser(
          req.validated.params.id,
          req.validated.body,
          req.user._id,
          { socketService: req.app?.locals?.socketService }
        );
        return sendSuccess(res, { statusCode: 200, data: result });
      } catch (err) {
        return next(err);
      }
    },
  };
}
