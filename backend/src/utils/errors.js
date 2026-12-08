export const ERROR_CODES = Object.freeze({
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
  ACCOUNT_NOT_ACTIVE: 'ACCOUNT_NOT_ACTIVE',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  REPLACEMENT_REQUIRED: 'REPLACEMENT_REQUIRED',
  LAST_ADMIN: 'LAST_ADMIN',
  SELF_DELETE_FORBIDDEN: 'SELF_DELETE_FORBIDDEN',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  RATE_LIMITED: 'RATE_LIMITED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  CSRF_ORIGIN_REJECTED: 'CSRF_ORIGIN_REJECTED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

/**
 * Operational application error mapped to the standardized API error envelope.
 */
export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export function createValidationError(fieldErrors, message = 'Request validation failed.') {
  return new AppError(422, ERROR_CODES.VALIDATION_ERROR, message, { fieldErrors });
}
