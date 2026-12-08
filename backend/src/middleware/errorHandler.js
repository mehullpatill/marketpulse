import { AppError, ERROR_CODES } from '../utils/errors.js';

/**
 * Catch-all 404 handler for unmatched routes.
 */
export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, ERROR_CODES.NOT_FOUND, 'Resource not found.'));
}

/**
 * Centralized error handler mapping operational and parser errors to the standard JSON error envelope.
 * Never exposes stack traces, secrets, or raw database error details.
 */
export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({
      success: false,
      error: {
        code: ERROR_CODES.BAD_REQUEST,
        message: 'Malformed JSON request body.',
      },
    });
  }

  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      success: false,
      error: {
        code: ERROR_CODES.PAYLOAD_TOO_LARGE,
        message: 'Request payload exceeds size limit.',
      },
    });
  }

  if (err instanceof AppError) {
    const errorBody = {
      code: err.code,
      message: err.message,
    };
    if (err.details !== undefined) {
      errorBody.details = err.details;
    }
    return res.status(err.statusCode).json({
      success: false,
      error: errorBody,
    });
  }

  if (err?.name === 'ValidationError') {
    const fieldErrors = {};
    for (const [field, detail] of Object.entries(err.errors || {})) {
      fieldErrors[field] = [detail?.message || 'Invalid value.'];
    }
    return res.status(422).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Request validation failed.',
        details: { fieldErrors },
      },
    });
  }

  if (err?.name === 'CastError') {
    return res.status(422).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Request validation failed.',
        details: {
          fieldErrors: {
            [err.path || 'id']: ['Invalid identifier format.'],
          },
        },
      },
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      success: false,
      error: {
        code: ERROR_CODES.CONFLICT,
        message: 'Resource conflicts with an existing record.',
      },
    });
  }

  console.error('Unhandled server error:', err?.name || 'Error', err?.message || '');

  return res.status(500).json({
    success: false,
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred.',
    },
  });
}
