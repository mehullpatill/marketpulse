import { AppError, ERROR_CODES } from '../utils/errors.js';

/**
 * Enforce backend role-based authorization after authentication.
 */
export function requireRoles(...allowedRoles) {
  const allowed = new Set(allowedRoles);

  return function authorize(req, _res, next) {
    if (!req.user) {
      return next(
        new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
      );
    }

    if (req.user.status !== 'Active') {
      return next(
        new AppError(403, ERROR_CODES.ACCOUNT_NOT_ACTIVE, 'Account is not active.')
      );
    }

    if (!allowed.has(req.user.role)) {
      return next(
        new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'You do not have permission to perform this action.'
        )
      );
    }

    return next();
  };
}
