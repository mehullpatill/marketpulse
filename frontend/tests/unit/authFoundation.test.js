import { describe, expect, it } from 'vitest';
import { apiClient } from '../../src/services/apiClient.js';
import { ApiError, normalizeApiError } from '../../src/utils/errorMessages.js';
import { ROLES, getNavItemsForRole } from '../../src/utils/navigation.js';

describe('Frontend TASK-001 foundation unit tests', () => {
  it('configures apiClient with /api baseURL, withCredentials, and X-Requested-With on mutations', () => {
    expect(apiClient.defaults.baseURL).toBe('/api');
    expect(apiClient.defaults.withCredentials).toBe(true);

    const reqHandler = apiClient.interceptors.request.handlers[0].fulfilled;

    const getConfig = reqHandler({ method: 'get', headers: {} });
    expect(getConfig.headers['X-Requested-With']).toBeUndefined();

    for (const method of ['post', 'put', 'patch', 'delete']) {
      const cfg = reqHandler({ method, headers: {} });
      expect(cfg.headers['X-Requested-With']).toBe('XMLHttpRequest');
    }
  });

  it('normalizes backend error envelopes into safe user-facing messages', () => {
    const inactive = normalizeApiError({
      response: {
        status: 403,
        data: { error: { code: 'ACCOUNT_NOT_ACTIVE', message: 'raw' } },
      },
    });
    expect(inactive).toBeInstanceOf(ApiError);
    expect(inactive.code).toBe('ACCOUNT_NOT_ACTIVE');
    expect(inactive.message).toMatch(/Pending Admin approval/i);

    const validation = normalizeApiError({
      response: {
        status: 422,
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed',
            details: { fieldErrors: { password: ['Password must be at least 8 characters.'] } },
          },
        },
      },
    });
    expect(validation.message).toBe('Password must be at least 8 characters.');

    const serverErr = normalizeApiError({
      response: {
        status: 500,
        data: { error: { code: 'INTERNAL_ERROR', message: 'secret trace' } },
      },
    });
    expect(serverErr.message).not.toContain('secret trace');

    const networkErr = normalizeApiError(new Error('connect ECONNREFUSED'));
    expect(networkErr.code).toBe('NETWORK_ERROR');
    expect(networkErr.message).toMatch(/network connection/i);
  });

  it('returns role-aware navigation entries for all four CRM roles', () => {
    const adminLabels = getNavItemsForRole(ROLES.ADMIN).map((i) => i.label);
    expect(adminLabels).toContain('User Approvals');
    expect(adminLabels).toContain('Leads');

    const mmLabels = getNavItemsForRole(ROLES.MARKETING_MANAGER).map((i) => i.label);
    expect(mmLabels).toContain('Campaigns');
    expect(mmLabels).not.toContain('Leads');
    expect(mmLabels).not.toContain('Tasks');
    expect(mmLabels).not.toContain('User Approvals');

    const repLabels = getNavItemsForRole(ROLES.SALES_REP).map((i) => i.label);
    expect(repLabels).toContain('Companies');
    expect(repLabels).toContain('Leads');
    expect(repLabels).not.toContain('User Approvals');

    const smLabels = getNavItemsForRole(ROLES.SALES_MANAGER).map((i) => i.label);
    expect(smLabels).toContain('Tasks');
    expect(smLabels).not.toContain('User Approvals');
  });
});
