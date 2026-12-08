import { describe, expect, it, vi } from 'vitest';
import {
  canAssignCompanyOwner,
  canArchiveOrRestoreCompany,
} from '../../src/features/companies/companyUtils.js';
import { canDeleteContacts } from '../../src/features/contacts/contactUtils.js';
import {
  buildChangeRolePayload,
  canChangeUserRole,
  canDeleteUser,
  canDisableUser,
  getCompatibleReplacements,
} from '../../src/features/users/userUtils.js';
import { apiClient } from '../../src/services/apiClient.js';
import {
  changeOwnPasswordRequest,
  updateOwnProfileRequest,
} from '../../src/services/authApi.js';
import { assignCompanyOwner } from '../../src/services/companiesApi.js';
import { deleteContact } from '../../src/services/contactsApi.js';
import {
  changeUserRole,
  deleteUser,
  disableUser,
} from '../../src/services/usersApi.js';
import { ROLES } from '../../src/utils/navigation.js';

describe('Batch 2 — User Admin, Profile/Password, Contact Delete & Company Owner Assignment', () => {
  it('TASK 2A: enforces compatibility matrix, self-delete block, role change payload, and Admin user endpoints', async () => {
    const activePool = [
      { id: 'a1', role: ROLES.ADMIN, status: 'Active' },
      { id: 'a2', role: ROLES.ADMIN, status: 'Active' },
      { id: 'sm1', role: ROLES.SALES_MANAGER, status: 'Active' },
      { id: 'sm2', role: ROLES.SALES_MANAGER, status: 'Disabled' },
      { id: 'sr1', role: ROLES.SALES_REP, status: 'Active' },
      { id: 'mm1', role: ROLES.MARKETING_MANAGER, status: 'Active' },
    ];

    // Compatibility matrix checks (excludes self and Disabled)
    expect(getCompatibleReplacements(activePool[0], activePool).map((u) => u.id)).toEqual(['a2']);
    expect(getCompatibleReplacements(activePool[2], activePool).map((u) => u.id)).toEqual([
      'a1',
      'a2',
    ]);
    expect(getCompatibleReplacements(activePool[4], activePool).map((u) => u.id)).toEqual([
      'sm1',
    ]);
    expect(getCompatibleReplacements(activePool[5], activePool).map((u) => u.id)).toEqual([
      'a1',
      'a2',
    ]);

    expect(canDeleteUser({ id: 'a1' }, 'a1')).toBe(false);
    expect(canDeleteUser({ id: 'a2' }, 'a1')).toBe(true);
    expect(canChangeUserRole({ status: 'Active' })).toBe(true);
    expect(canChangeUserRole({ status: 'Disabled' })).toBe(false);
    expect(canDisableUser({ status: 'Pending' })).toBe(false);

    // Role change payload requires managerId only for Sales Representative
    expect(buildChangeRolePayload({ role: ROLES.SALES_REP }).payload).toBeNull();
    expect(
      buildChangeRolePayload({
        role: ROLES.SALES_REP,
        managerId: 'sm1',
        replacementUserId: 'a2',
      }).payload
    ).toEqual({
      role: ROLES.SALES_REP,
      managerId: 'sm1',
      replacementUserId: 'a2',
    });
    expect(
      buildChangeRolePayload({ role: ROLES.MARKETING_MANAGER, managerId: 'sm1' }).payload
    ).toEqual({ role: ROLES.MARKETING_MANAGER });

    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValue({ data: { user: { id: 'sr1', role: ROLES.SALES_MANAGER } } });
    const delSpy = vi.spyOn(apiClient, 'delete').mockResolvedValue({
      data: { deletedUserId: 'sr1', replacementUserId: 'sm1' },
    });

    await changeUserRole('sr1', { role: ROLES.SALES_MANAGER, replacementUserId: 'sm1' });
    expect(patchSpy).toHaveBeenNthCalledWith(1, '/users/sr1/role', {
      role: ROLES.SALES_MANAGER,
      replacementUserId: 'sm1',
    });

    await disableUser('sr1', { replacementUserId: 'sm1' });
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/users/sr1/status', {
      status: 'Disabled',
      replacementUserId: 'sm1',
    });

    await deleteUser('sr1', { replacementUserId: 'sm1' });
    expect(delSpy).toHaveBeenCalledWith('/users/sr1', {
      data: { replacementUserId: 'sm1' },
    });

    patchSpy.mockRestore();
    delSpy.mockRestore();
  });

  it('TASK 2B: sends PATCH /users/me and PATCH /auth/password payloads without extra fields', async () => {
    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValue({ data: { user: { id: 'u1', name: 'Updated Name', email: 'new@x.com' } } });

    await updateOwnProfileRequest({ name: 'Updated Name' });
    expect(patchSpy).toHaveBeenNthCalledWith(1, '/users/me', { name: 'Updated Name' });

    await updateOwnProfileRequest({
      email: 'new@x.com',
      currentPassword: 'Password123!',
    });
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/users/me', {
      email: 'new@x.com',
      currentPassword: 'Password123!',
    });

    await changeOwnPasswordRequest({
      currentPassword: 'Password123!',
      newPassword: 'NewPassword456!',
    });
    expect(patchSpy).toHaveBeenNthCalledWith(3, '/auth/password', {
      currentPassword: 'Password123!',
      newPassword: 'NewPassword456!',
    });

    patchSpy.mockRestore();
  });

  it('TASK 2C: restricts Contact deletion to Admin & Sales Manager and sends DELETE /contacts/:id', async () => {
    expect(canDeleteContacts(ROLES.ADMIN)).toBe(true);
    expect(canDeleteContacts(ROLES.SALES_MANAGER)).toBe(true);
    expect(canDeleteContacts(ROLES.SALES_REP)).toBe(false);
    expect(canDeleteContacts(ROLES.MARKETING_MANAGER)).toBe(false);

    const delSpy = vi
      .spyOn(apiClient, 'delete')
      .mockResolvedValue({ data: { deletedContactId: 'c1', replacementContactId: 'c2' } });

    await deleteContact('c1', { replacementContactId: 'c2' });
    expect(delSpy).toHaveBeenNthCalledWith(1, '/contacts/c1', {
      data: { replacementContactId: 'c2' },
    });

    await deleteContact('c1');
    expect(delSpy).toHaveBeenNthCalledWith(2, '/contacts/c1', { data: {} });

    delSpy.mockRestore();
  });

  it('TASK 2D: restricts Company owner assignment to Admin & Sales Manager and handles unassign', async () => {
    expect(canAssignCompanyOwner(ROLES.ADMIN)).toBe(true);
    expect(canAssignCompanyOwner(ROLES.SALES_MANAGER)).toBe(true);
    expect(canAssignCompanyOwner(ROLES.SALES_REP)).toBe(false);
    expect(canAssignCompanyOwner(ROLES.MARKETING_MANAGER)).toBe(false);
    expect(canArchiveOrRestoreCompany(ROLES.ADMIN)).toBe(true);

    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValue({ data: { company: { id: 'co1', ownerId: null } } });

    await assignCompanyOwner('co1', 'sr1');
    expect(patchSpy).toHaveBeenNthCalledWith(1, '/companies/co1/owner', { ownerId: 'sr1' });

    await assignCompanyOwner('co1', '');
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/companies/co1/owner', { ownerId: null });

    patchSpy.mockRestore();
  });
});
