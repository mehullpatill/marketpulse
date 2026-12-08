import {
  changeOwnPassword,
  loginUser,
  registerUser,
  toSelfUserDTO,
  updateOwnProfile,
} from '../services/authService.js';
import { clearAuthCookie, setAuthCookie, signAuthToken } from '../utils/authCookie.js';
import { sendSuccess } from '../utils/response.js';

export function createAuthController(config) {
  return {
    async register(req, res, next) {
      try {
        const user = await registerUser(req.validated.body);
        return sendSuccess(res, { statusCode: 201, data: { user } });
      } catch (err) {
        return next(err);
      }
    },

    async login(req, res, next) {
      try {
        const { user, userDto } = await loginUser(req.validated.body);
        const token = signAuthToken(user, config);
        setAuthCookie(res, token, config);
        return sendSuccess(res, { statusCode: 200, data: { user: userDto } });
      } catch (err) {
        return next(err);
      }
    },

    logout(_req, res, next) {
      try {
        clearAuthCookie(res, config);
        return sendSuccess(res, { statusCode: 204 });
      } catch (err) {
        return next(err);
      }
    },

    me(req, res, next) {
      try {
        return sendSuccess(res, {
          statusCode: 200,
          data: { user: toSelfUserDTO(req.user) },
        });
      } catch (err) {
        return next(err);
      }
    },

    async updateMe(req, res, next) {
      try {
        const user = await updateOwnProfile(req.user._id, req.validated.body);
        return sendSuccess(res, { statusCode: 200, data: { user } });
      } catch (err) {
        return next(err);
      }
    },

    async changePassword(req, res, next) {
      try {
        await changeOwnPassword(req.user._id, req.validated.body);
        return sendSuccess(res, { statusCode: 204 });
      } catch (err) {
        return next(err);
      }
    },
  };
}
