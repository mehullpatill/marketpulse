import axios from 'axios';
import { ApiError, normalizeApiError } from '../utils/errorMessages.js';

const STATE_CHANGING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

export const apiClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const method = String(config.method || 'get').toLowerCase();
  if (STATE_CHANGING_METHODS.has(method)) {
    config.headers = config.headers || {};
    config.headers['X-Requested-With'] = 'XMLHttpRequest';
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    if (response.status === 204 || response.data === '' || response.data === undefined) {
      return { success: true, data: null, meta: undefined };
    }
    if (response.data && response.data.success === false) {
      throw new ApiError({
        status: response.status,
        code: response.data.error?.code || 'INTERNAL_ERROR',
        message: response.data.error?.message || 'Request failed.',
        fieldErrors: response.data.error?.details?.fieldErrors || {},
      });
    }
    return response.data;
  },
  (error) => Promise.reject(normalizeApiError(error))
);
