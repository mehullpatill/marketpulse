const CODE_MESSAGES = {
  ACCOUNT_NOT_ACTIVE:
    'Your account is not active yet (Pending Admin approval, Rejected, or Disabled). Please contact an administrator.',
  AUTHENTICATION_REQUIRED: 'Your session has expired or you are not signed in.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  CSRF_ORIGIN_REJECTED: 'Request security check failed. Please refresh the page and try again.',
};

export class ApiError extends Error {
  constructor({ status = 0, code = 'NETWORK_ERROR', message, fieldErrors = {} }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function normalizeApiError(error) {
  if (error instanceof ApiError) {
    return error;
  }

  const response = error?.response;
  if (!response) {
    return new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the server. Check your network connection and try again.',
    });
  }

  const apiError = response.data?.error;
  const code = apiError?.code || 'INTERNAL_ERROR';
  const fieldErrors = apiError?.details?.fieldErrors || {};

  if (CODE_MESSAGES[code]) {
    return new ApiError({
      status: response.status,
      code,
      message: CODE_MESSAGES[code],
      fieldErrors,
    });
  }

  if (code === 'VALIDATION_ERROR') {
    const firstFieldMsg = Object.values(fieldErrors).flat()[0];
    return new ApiError({
      status: response.status,
      code,
      message: firstFieldMsg || apiError?.message || 'Please check the highlighted form fields.',
      fieldErrors,
    });
  }

  if (response.status >= 500) {
    return new ApiError({
      status: response.status,
      code,
      message: 'An unexpected server error occurred. Please try again later.',
      fieldErrors,
    });
  }

  return new ApiError({
    status: response.status,
    code,
    message: apiError?.message || 'Request could not be completed.',
    fieldErrors,
  });
}
