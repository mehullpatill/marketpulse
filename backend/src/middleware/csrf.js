import path from 'node:path';
import { AppError, ERROR_CODES } from '../utils/errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const EXACT_PUBLIC_TRACKING_REGEX = /^\/api\/public\/tracking\/(?:events|identify)\/?$/;

function isPublicTrackingPath(rawUrl) {
  const rawPath = String(rawUrl || '').split('?')[0];
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return false;
  }

  if (rawPath.includes('..') || decodedPath.includes('..')) {
    return false;
  }

  const normalized = path.posix.normalize(decodedPath);
  return EXACT_PUBLIC_TRACKING_REGEX.test(normalized);
}

/**
 * Enforce configured `Origin` + `X-Requested-With: XMLHttpRequest` on all state-changing `/api` routes
 * except public visitor tracking endpoints (`/api/public/tracking/events|identify`) per api-contract.md §A2.
 */
export function createCsrfMiddleware({ crmOrigin }) {
  const expectedOrigin = new URL(crmOrigin).origin;

  return function csrfGuard(req, _res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    if (isPublicTrackingPath(req.originalUrl || req.url)) {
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
