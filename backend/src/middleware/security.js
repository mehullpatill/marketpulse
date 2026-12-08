import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { AppError, ERROR_CODES } from '../utils/errors.js';

const METHODS_WITH_OPTIONAL_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Enforce JSON request/response media types per api-contract.md §A2 (415 UNSUPPORTED_MEDIA_TYPE).
 */
export function enforceJsonMediaTypes(req, _res, next) {
  if (req.method === 'OPTIONS') {
    return next();
  }

  const acceptHeader = req.get('accept');
  if (acceptHeader && req.accepts(['application/json']) === false) {
    return next(
      new AppError(
        415,
        ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
        'Accept header must allow application/json.'
      )
    );
  }

  if (METHODS_WITH_OPTIONAL_BODY.has(req.method)) {
    const contentType = req.get('content-type');
    const contentLength = Number.parseInt(req.get('content-length') || '0', 10);
    const hasTransferEncoding = Boolean(req.get('transfer-encoding'));
    const hasBody = (Number.isFinite(contentLength) && contentLength > 0) || hasTransferEncoding;

    if (contentType || hasBody) {
      if (!contentType || req.is('application/json') === false) {
        return next(
          new AppError(
            415,
            ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Content-Type must be application/json.'
          )
        );
      }
    }
  }

  return next();
}

/**
 * Apply baseline HTTP security headers, proxy trust, cookie parser, media-type guard, and JSON limits.
 */
export function applySecurityMiddleware(app, config, options = {}) {
  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cookieParser());
  app.use('/api', enforceJsonMediaTypes);

  return {
    jsonParser: express.json({ limit: options.jsonLimit || '100kb' }),
  };
}
