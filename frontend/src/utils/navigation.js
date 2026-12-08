export const ROLES = Object.freeze({
  ADMIN: 'Admin',
  SALES_MANAGER: 'Sales Manager',
  SALES_REP: 'Sales Representative',
  MARKETING_MANAGER: 'Marketing Manager',
});

const NAV_ITEMS = [
  {
    to: '/',
    label: 'Dashboard',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/companies',
    label: 'Companies',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/contacts',
    label: 'Contacts',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: true,
  },
  {
    to: '/leads',
    label: 'Leads',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP],
    implemented: false,
  },
  {
    to: '/campaigns',
    label: 'Campaigns',
    roles: [ROLES.ADMIN, ROLES.MARKETING_MANAGER, ROLES.SALES_MANAGER, ROLES.SALES_REP],
    implemented: false,
  },
  {
    to: '/tasks',
    label: 'Tasks',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP],
    implemented: false,
  },
  {
    to: '/analytics',
    label: 'Analytics',
    roles: [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP, ROLES.MARKETING_MANAGER],
    implemented: false,
  },
  {
    to: '/users',
    label: 'User Approvals',
    roles: [ROLES.ADMIN],
    implemented: false,
  },
];

/**
 * Return role-scoped navigation items matching auth-matrix.md §2 (UX only; backend enforces authority).
 */
export function getNavItemsForRole(role) {
  if (!role) return [];
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
