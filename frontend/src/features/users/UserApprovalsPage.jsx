import { useCallback, useEffect, useMemo, useState } from 'react';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import {
  approveUser,
  listActiveSalesManagers,
  listUsers,
  rejectUser,
  setUserManager,
} from '../../services/usersApi.js';
import { ROLES } from '../../utils/navigation.js';
import { formatDateTime } from '../companies/companyUtils.js';
import {
  buildApprovePayload,
  canApproveUser,
  canAssignManager,
  canRejectUser,
  getUserStatusBadgeClass,
  USER_ROLES,
  USER_SORT_OPTIONS,
  USER_STATUSES,
  validateManagerAssignment,
} from './userUtils.js';

export function UserApprovalsPage() {
  const [searchInput, setSearchInput] = useState('');
  const debouncedQuery = useDebouncedValue(searchInput, 300);

  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Modal states
  const [approveTarget, setApproveTarget] = useState(null);
  const [approveRole, setApproveRole] = useState(ROLES.SALES_REP);
  const [approveManagerId, setApproveManagerId] = useState('');

  const [rejectTarget, setRejectTarget] = useState(null);

  const [managerTarget, setManagerTarget] = useState(null);
  const [selectedManagerId, setSelectedManagerId] = useState('');

  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const managerNameMap = useMemo(() => {
    const map = new Map();
    for (const mgr of managers) {
      map.set(mgr.id, mgr.name);
    }
    return map;
  }, [managers]);

  const fetchUsersAndManagers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, activeManagers] = await Promise.all([
        listUsers({
          page,
          pageSize: 20,
          sortBy,
          sortOrder,
          q: debouncedQuery,
          role: roleFilter,
          status: statusFilter,
        }),
        listActiveSalesManagers(),
      ]);
      setItems(usersRes.items || []);
      setPagination(usersRes.pagination || null);
      setManagers(activeManagers || []);
    } catch (err) {
      setError(err?.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortOrder, debouncedQuery, roleFilter, statusFilter]);

  useEffect(() => {
    fetchUsersAndManagers();
  }, [fetchUsersAndManagers]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, roleFilter, statusFilter, sortBy, sortOrder]);

  function openApproveModal(targetUser) {
    setApproveTarget(targetUser);
    setApproveRole(targetUser.role || ROLES.SALES_REP);
    setApproveManagerId(targetUser.managerId || managers[0]?.id || '');
    setModalError('');
    setSuccessMessage('');
  }

  function openRejectModal(targetUser) {
    setRejectTarget(targetUser);
    setModalError('');
    setSuccessMessage('');
  }

  function openManagerModal(targetUser) {
    setManagerTarget(targetUser);
    setSelectedManagerId(targetUser.managerId || managers[0]?.id || '');
    setModalError('');
    setSuccessMessage('');
  }

  async function handleConfirmApprove(event) {
    event.preventDefault();
    if (submitting || !approveTarget) return;

    const { payload, error: validationError } = buildApprovePayload({
      role: approveRole,
      managerId: approveManagerId,
    });
    if (!payload) {
      setModalError(validationError);
      return;
    }

    setSubmitting(true);
    setModalError('');
    try {
      const updated = await approveUser(approveTarget.id, payload);
      setApproveTarget(null);
      setSuccessMessage(`Approved ${updated.name} as ${updated.role}.`);
      await fetchUsersAndManagers();
    } catch (err) {
      setModalError(err?.message || 'Unable to approve user.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReject() {
    if (submitting || !rejectTarget) return;
    setSubmitting(true);
    setModalError('');
    try {
      const updated = await rejectUser(rejectTarget.id);
      setRejectTarget(null);
      setSuccessMessage(`Rejected ${updated.name}.`);
      await fetchUsersAndManagers();
    } catch (err) {
      setModalError(err?.message || 'Unable to reject user.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmManager(event) {
    event.preventDefault();
    if (submitting || !managerTarget) return;

    const validationError = validateManagerAssignment({
      managerId: selectedManagerId,
      targetUserId: managerTarget.id,
    });
    if (validationError) {
      setModalError(validationError);
      return;
    }

    setSubmitting(true);
    setModalError('');
    try {
      const updated = await setUserManager(managerTarget.id, selectedManagerId);
      setManagerTarget(null);
      setSuccessMessage(`Updated manager for ${updated.name}.`);
      await fetchUsersAndManagers();
    } catch (err) {
      setModalError(err?.message || 'Unable to update manager.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          User Approvals
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Review pending registrations, assign roles, and manage Sales Representative reporting lines.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="users-search" className="sr-only">
              Search users
            </label>
            <input
              id="users-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name or email..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label htmlFor="users-role" className="sr-only">
              Filter by role
            </label>
            <select
              id="users-role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All roles</option>
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="users-status" className="sr-only">
              Filter by status
            </label>
            <select
              id="users-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All statuses</option>
              {USER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="users-sortBy" className="sr-only">
              Sort by
            </label>
            <select
              id="users-sortBy"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              {USER_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="users-sortOrder" className="sr-only">
              Sort order
            </label>
            <select
              id="users-sortOrder"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest / A–Z</option>
            </select>
          </div>
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchUsersAndManagers}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Manager</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Loading users...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      {u.name}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3.5 text-slate-700">{u.role}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getUserStatusBadgeClass(
                          u.status
                        )}`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {u.managerId
                        ? managerNameMap.get(u.managerId) || u.managerId
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {formatDateTime(u.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {canApproveUser(u) && (
                          <button
                            type="button"
                            onClick={() => openApproveModal(u)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Approve
                          </button>
                        )}
                        {canRejectUser(u) && (
                          <button
                            type="button"
                            onClick={() => openRejectModal(u)}
                            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Reject
                          </button>
                        )}
                        {canAssignManager(u) && (
                          <button
                            type="button"
                            onClick={() => openManagerModal(u)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {u.managerId ? 'Change manager' : 'Assign manager'}
                          </button>
                        )}
                        {!canApproveUser(u) &&
                          !canRejectUser(u) &&
                          !canAssignManager(u) && (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </div>

      {approveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-user-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="approve-user-title"
              className="text-lg font-semibold text-slate-900"
            >
              Approve {approveTarget.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{approveTarget.email}</p>

            <form onSubmit={handleConfirmApprove} noValidate className="mt-4 space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                >
                  {modalError}
                </div>
              )}

              <div>
                <label
                  htmlFor="approve-role"
                  className="block text-sm font-medium text-slate-700"
                >
                  Role
                </label>
                <select
                  id="approve-role"
                  value={approveRole}
                  onChange={(e) => {
                    setApproveRole(e.target.value);
                    setModalError('');
                  }}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  {USER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              {approveRole === ROLES.SALES_REP && (
                <div>
                  <label
                    htmlFor="approve-managerId"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Sales Manager <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="approve-managerId"
                    value={approveManagerId}
                    onChange={(e) => {
                      setApproveManagerId(e.target.value);
                      setModalError('');
                    }}
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  >
                    <option value="">Select Active Sales Manager...</option>
                    {managers.map((mgr) => (
                      <option key={mgr.id} value={mgr.id}>
                        {mgr.name} ({mgr.email})
                      </option>
                    ))}
                  </select>
                  {managers.length === 0 && (
                    <p className="mt-1 text-xs text-amber-700">
                      No Active Sales Managers available. Approve a Sales Manager first.
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setApproveTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'Approving...' : 'Confirm approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-user-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="reject-user-title"
              className="text-lg font-semibold text-slate-900"
            >
              Reject user registration?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Reject pending account for{' '}
              <span className="font-semibold text-slate-900">
                {rejectTarget.name}
              </span>{' '}
              ({rejectTarget.email})?
            </p>

            {modalError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {modalError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmReject}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Rejecting...' : 'Confirm reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {managerTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-manager-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="assign-manager-title"
              className="text-lg font-semibold text-slate-900"
            >
              Assign manager for {managerTarget.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{managerTarget.email}</p>

            <form onSubmit={handleConfirmManager} noValidate className="mt-4 space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                >
                  {modalError}
                </div>
              )}

              <div>
                <label
                  htmlFor="assign-managerId"
                  className="block text-sm font-medium text-slate-700"
                >
                  Active Sales Manager <span className="text-rose-600">*</span>
                </label>
                <select
                  id="assign-managerId"
                  value={selectedManagerId}
                  onChange={(e) => {
                    setSelectedManagerId(e.target.value);
                    setModalError('');
                  }}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="">Select Active Sales Manager...</option>
                  {managers.map((mgr) => (
                    <option key={mgr.id} value={mgr.id}>
                      {mgr.name} ({mgr.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setManagerTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save manager'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
