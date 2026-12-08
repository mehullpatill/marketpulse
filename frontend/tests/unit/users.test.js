import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildApprovePayload,
  canAccessUserApprovals,
  canApproveUser,
  canAssignManager,
  canRejectUser,
  validateManagerAssignment,
} from '../../src/features/users/userUtils.js';
import { apiClient } from '../../src/services/apiClient.js';
import {
  approveUser,
  buildUserListQuery,
  listActiveSalesManagers,
  listUsers,
  rejectUser,
  setUserManager,
} from '../../src/services/usersApi.js';
import { getNavItemsForRole, ROLES } from '../../src/utils/navigation.js';

describe('user approvals role visibility and navigation', () => {
  it('restricts /users navigation and access strictly to Admin', () => {
    expect(canAccessUserApprovals(ROLES.ADMIN)).toBe(true);
    expect(canAccessUserApprovals(ROLES.SALES_MANAGER)).toBe(false);
    expect(canAccessUserApprovals(ROLES.SALES_REP)).toBe(false);
    expect(canAccessUserApprovals(ROLES.MARKETING_MANAGER)).toBe(false);

    const adminNav = getNavItemsForRole(ROLES.ADMIN);
    expect(adminNav.find((item) => item.to === '/app/users')?.implemented).toBe(true);

    for (const nonAdmin of [
      ROLES.SALES_MANAGER,
      ROLES.SALES_REP,
      ROLES.MARKETING_MANAGER,
    ]) {
      const nav = getNavItemsForRole(nonAdmin);
      expect(nav.some((item) => item.to === '/app/users')).toBe(false);
    }
  });

  it('enforces action eligibility for Pending users and Active Sales Representatives only', () => {
    const pendingRep = { id: '1', role: ROLES.SALES_REP, status: 'Pending' };
    const activeRep = { id: '2', role: ROLES.SALES_REP, status: 'Active' };
    const activeManager = { id: '3', role: ROLES.SALES_MANAGER, status: 'Active' };
    const rejectedUser = { id: '4', role: ROLES.SALES_REP, status: 'Rejected' };

    expect(canApproveUser(pendingRep)).toBe(true);
    expect(canRejectUser(pendingRep)).toBe(true);
    expect(canAssignManager(pendingRep)).toBe(false);

    expect(canApproveUser(activeRep)).toBe(false);
    expect(canRejectUser(activeRep)).toBe(false);
    expect(canAssignManager(activeRep)).toBe(true);

    expect(canAssignManager(activeManager)).toBe(false);
    expect(canAssignManager(rejectedUser)).toBe(false);
  });
});

describe('user approval and manager payload validation', () => {
  it('requires managerId for Sales Representative approval and omits it for other roles', () => {
    const missingMgr = buildApprovePayload({
      role: ROLES.SALES_REP,
      managerId: '',
    });
    expect(missingMgr.payload).toBeNull();
    expect(missingMgr.error).toBeTruthy();

    const validRep = buildApprovePayload({
      role: ROLES.SALES_REP,
      managerId: 'mgr-1',
    });
    expect(validRep).toEqual({
      payload: { role: ROLES.SALES_REP, managerId: 'mgr-1' },
      error: null,
    });

    const validMgr = buildApprovePayload({
      role: ROLES.SALES_MANAGER,
      managerId: 'mgr-1',
    });
    expect(validMgr).toEqual({
      payload: { role: ROLES.SALES_MANAGER },
      error: null,
    });
    expect(validMgr.payload).not.toHaveProperty('managerId');
  });

  it('validates manager assignment and prevents self-assignment', () => {
    expect(validateManagerAssignment({ managerId: '', targetUserId: 'u1' })).toBeTruthy();
    expect(validateManagerAssignment({ managerId: 'u1', targetUserId: 'u1' })).toBeTruthy();
    expect(validateManagerAssignment({ managerId: 'mgr-1', targetUserId: 'u1' })).toBeNull();
  });
});

describe('usersApi query construction and endpoints', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds clean query params and calls list, active managers, approve, reject, and setManager endpoints', async () => {
    const userObj = { id: 'u1', name: 'Rep', role: 'Sales Representative', status: 'Active' };
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce({
        data: { items: [userObj] },
        meta: { pagination: { page: 1, totalPages: 1, totalItems: 1, pageSize: 20 } },
      })
      .mockResolvedValueOnce({
        data: { items: [{ id: 'm1', name: 'Mgr', role: 'Sales Manager', status: 'Active' }] },
        meta: { pagination: { page: 1, totalPages: 1, totalItems: 1, pageSize: 100 } },
      });

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({ data: { user: userObj } })
      .mockResolvedValueOnce({ data: { user: { ...userObj, status: 'Rejected' } } });

    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValueOnce({ data: { user: { ...userObj, managerId: 'm1' } } });

    expect(
      buildUserListQuery({ page: 1, sortBy: 'createdAt', sortOrder: 'desc', q: '  alice  ', status: 'Pending', role: '' })
    ).toEqual({
      page: 1,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      q: 'alice',
      status: 'Pending',
    });

    const listed = await listUsers({ page: 1, status: 'Pending' });
    expect(getSpy).toHaveBeenNthCalledWith(1, '/users', {
      params: { page: 1, status: 'Pending' },
    });
    expect(listed.items).toEqual([userObj]);

    const managers = await listActiveSalesManagers();
    expect(getSpy).toHaveBeenNthCalledWith(2, '/users', {
      params: {
        role: 'Sales Manager',
        status: 'Active',
        page: 1,
        pageSize: 100,
        sortBy: 'name',
        sortOrder: 'asc',
      },
    });
    expect(managers).toHaveLength(1);

    const approved = await approveUser('u1', { role: 'Sales Representative', managerId: 'm1' });
    expect(postSpy).toHaveBeenNthCalledWith(1, '/users/u1/approve', {
      role: 'Sales Representative',
      managerId: 'm1',
    });
    expect(approved).toEqual(userObj);

    const rejected = await rejectUser('u1');
    expect(postSpy).toHaveBeenNthCalledWith(2, '/users/u1/reject', {});
    expect(rejected.status).toBe('Rejected');

    const managerUpdated = await setUserManager('u1', 'm1');
    expect(patchSpy).toHaveBeenCalledWith('/users/u1/manager', { managerId: 'm1' });
    expect(managerUpdated.managerId).toBe('m1');
  });
});
