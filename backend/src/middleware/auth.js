import { User } from '../models/User.js';
import {
  AUTH_COOKIE_NAME,
  setAuthCookie,
  signAuthToken,
  verifyAuthToken,
} from '../utils/authCookie.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { isValidObjectId } from '../utils/objectId.js';

/**
 * Authenticate the caller from the httpOnly JWT cookie, re-check live Active status in MongoDB,
 * and refresh the sliding one-hour cookie unless `options.refreshCookie === false` (e.g., logout).
 */
export function createAuthenticateMiddleware(config, options = {}) {
  const shouldRefresh = options.refreshCookie !== false;

  return async function authenticate(req, res, next) {
    try {
      const token = req.cookies?.[AUTH_COOKIE_NAME];
      if (!token || typeof token !== 'string') {
        return next(
          new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      let payload;
      try {
        payload = verifyAuthToken(token, config);
      } catch {
        return next(
          new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      if (!payload?.sub || !isValidObjectId(String(payload.sub))) {
        return next(
          new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      const user = await User.findById(payload.sub);
      if (!user) {
        return next(
          new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      if (user.status !== 'Active') {
        return next(
          new AppError(403, ERROR_CODES.ACCOUNT_NOT_ACTIVE, 'Account is not active.')
        );
      }

      req.user = user;
      req.auth = {
        userId: user._id.toString(),
        role: user.role,
      };

      if (shouldRefresh) {
        const refreshedToken = signAuthToken(user, config);
        setAuthCookie(res, refreshedToken, config);
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
