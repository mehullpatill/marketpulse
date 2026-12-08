import { AppError, ERROR_CODES } from '../utils/errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const PUBLIC_TRACKING_PATH_REGEX = /^\/api\/public\/tracking(?:\/|$)/;

/**
 * Enforce configured `Origin` + `X-Requested-With: XMLHttpRequest` on all state-changing `/api` routes
 * except public demo tracking endpoints (`/api/public/tracking/*`) per api-contract.md §A2.
 */
export function createCsrfMiddleware({ crmOrigin }) {
  const expectedOrigin = new URL(crmOrigin).origin;

  return function csrfGuard(req, _res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const requestPath = (req.originalUrl || req.url || '').split('?')[0];
    if (PUBLIC_TRACKING_PATH_REGEX.test(requestPath)) {
      return next();
    }

    const originHeader = req.get('origin');
    const requestedWith = req.get('x-requested-with');

    if (!originHeader || requestedWith !== 'XMLHttpRequest') {
      return next(
        new AppError(
          403,
          ERROR_CODES.CSRF_ORIGIN_REJECTED,
          'Missing or invalid CSRF origin or custom request header.'
        )
      );
    }

    let normalizedOrigin;
    try {
      normalizedOrigin = new URL(originHeader).origin;
    } catch {
      normalizedOrigin = null;
    }

    if (normalizedOrigin !== expectedOrigin) {
      return next(
        new AppError(
          403,
          ERROR_CODES.CSRF_ORIGIN_REJECTED,
          'Missing or invalid CSRF origin or custom request header.'
        )
      );
    }

    return next();
  };
}
