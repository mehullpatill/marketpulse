export const ROLES = Object.freeze({
  ADMIN: 'Admin',
  SALES_MANAGER: 'Sales Manager',
  SALES_REP: 'Sales Representative',
  MARKETING_MANAGER: 'Marketing Manager',
});

const NAV_ITEMS = [
  {
    to: '/app/dashboard',
    label: 'Dashboard',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/app/companies',
    label: 'Companies',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/app/contacts',
    label: 'Contacts',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/app/leads',
    label: 'Leads',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP],
    implemented: true,
  },
  {
    to: '/app/campaigns',
    label: 'Campaigns',
    roles: [ROLES.ADMIN, ROLES.MARKETING_MANAGER, ROLES.SALES_MANAGER, ROLES.SALES_REP],
    implemented: true,
  },
  {
    to: '/app/tasks',
    label: 'Tasks',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP],
    implemented: true,
  },
  {
    to: '/app/analytics',
    label: 'Analytics',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/app/notifications',
    label: 'Notifications',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/app/users',
    label: 'User Approvals',
    roles: [ROLES.ADMIN],
    implemented: true,
  },
];

/**
 * Return role-scoped navigation items matching auth-matrix.md §2 (UX only; backend enforces authority).
 */
export function getNavItemsForRole(role) {
  if (!role) return [];
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
