import { ROLES } from '../../utils/navigation.js';

export const USER_ROLES = Object.freeze([
  ROLES.ADMIN,
  ROLES.SALES_MANAGER,
  ROLES.SALES_REP,
  ROLES.MARKETING_MANAGER,
]);

export const USER_STATUSES = Object.freeze([
  'Pending',
  'Active',
  'Rejected',
  'Disabled',
]);

export const USER_SORT_OPTIONS = Object.freeze([
  { value: 'createdAt', label: 'Created Date' },
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'role', label: 'Role' },
  { value: 'status', label: 'Status' },
]);

export function canAccessUserApprovals(role) {
  return role === ROLES.ADMIN;
}

export function canApproveUser(targetUser) {
  return targetUser?.status === 'Pending';
}

export function canRejectUser(targetUser) {
  return targetUser?.status === 'Pending';
}

export function canAssignManager(targetUser) {
  return (
    targetUser?.role === ROLES.SALES_REP && targetUser?.status === 'Active'
  );
}

export function buildApprovePayload({ role, managerId } = {}) {
  const trimmedRole = String(role || '').trim();
  if (!USER_ROLES.includes(trimmedRole)) {
    return { payload: null, error: 'Select a valid role.' };
  }

  if (trimmedRole === ROLES.SALES_REP) {
    const trimmedManagerId = String(managerId || '').trim();
    if (!trimmedManagerId) {
      return {
        payload: null,
        error: 'An Active Sales Manager is required when approving a Sales Representative.',
      };
    }
    return {
      payload: { role: trimmedRole, managerId: trimmedManagerId },
      error: null,
    };
  }

  return { payload: { role: trimmedRole }, error: null };
}

export function validateManagerAssignment({ managerId, targetUserId } = {}) {
  const trimmed = String(managerId || '').trim();
  if (!trimmed) {
    return 'Select an Active Sales Manager.';
  }
  if (targetUserId && trimmed === String(targetUserId)) {
    return 'A user cannot be assigned as their own manager.';
  }
  return null;
}

export function getUserStatusBadgeClass(status) {
  switch (status) {
    case 'Active':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200';
    case 'Pending':
      return 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200';
    case 'Rejected':
      return 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200';
    case 'Disabled':
    default:
      return 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200';
  }
}
