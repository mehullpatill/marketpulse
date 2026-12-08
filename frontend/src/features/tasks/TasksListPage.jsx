import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { listCompanies } from '../../services/companiesApi.js';
import { listLeads } from '../../services/leadsApi.js';
import { listActiveTaskAssignees, listTasks } from '../../services/tasksApi.js';
import { ROLES } from '../../utils/navigation.js';
import { TaskFormModal } from './TaskFormModal.jsx';
import {
  canFilterOrAssignTasks,
  formatTaskDueDateTime,
  getTaskDisplayStatus,
  getTaskPersistedStatus,
  getTaskStatusBadgeClass,
  TASK_FILTER_STATUSES,
  TASK_SORT_OPTIONS,
} from './taskUtils.js';

function getRelationId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.id || value._id || '';
}

function getRelationLabel(value, fallback = '—') {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  return value.name || value.title || value.email || value.id || fallback;
}

export function TasksListPage() {
  const { user } = useAuth();
  const canFilterAssignee = canFilterOrAssignTasks(user?.role);

  const [searchInput, setSearchInput] = useState('');
  const debouncedQuery = useDebouncedValue(searchInput, 300);

  const [statusFilter, setStatusFilter] = useState('');
  const [companyIdFilter, setCompanyIdFilter] = useState('');
  const [leadIdFilter, setLeadIdFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [sortBy, setSortBy] = useState('dueAt');
  const [sortOrder, setSortOrder] = useState('asc');
  const [page, setPage] = useState(1);

  const [companies, setCompanies] = useState([]);
  const [leads, setLeads] = useState([]);
  const [assignees, setAssignees] = useState([]);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadFilterOptions() {
      try {
        const requests = [
          listCompanies({ page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' }),
          listLeads({
            page: 1,
            pageSize: 100,
            sortBy: 'createdAt',
            sortOrder: 'desc',
            ...(companyIdFilter ? { companyId: companyIdFilter } : {}),
          }),
        ];
        if (user?.role === ROLES.ADMIN) {
          requests.push(listActiveTaskAssignees());
        }

        const [companiesRes, leadsRes, adminUsers] = await Promise.all(requests);
        if (!active) return;

        setCompanies(companiesRes.items || []);
        setLeads(leadsRes.items || []);

        if (user?.role === ROLES.ADMIN) {
          setAssignees(adminUsers || []);
        } else if (user?.role === ROLES.SALES_MANAGER && user?.id) {
          setAssignees([{ id: user.id, name: `${user.name || user.email} (Self)` }]);
        } else {
          setAssignees([]);
        }
      } catch {
        if (!active) return;
      }
    }

    loadFilterOptions();
    return () => {
      active = false;
    };
  }, [companyIdFilter, user]);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await listTasks(
        {
          page,
          pageSize: 20,
          sortBy,
          sortOrder,
          q: debouncedQuery,
          status: statusFilter,
          companyId: companyIdFilter,
          leadId: leadIdFilter,
          assignedTo: canFilterAssignee ? assignedToFilter : undefined,
          dueFrom,
          dueTo,
        },
        user?.role
      );
      setItems(payload.items || []);
      setPagination(payload.pagination || null);
    } catch (err) {
      setError(err?.message || 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortOrder,
    debouncedQuery,
    statusFilter,
    companyIdFilter,
    leadIdFilter,
    assignedToFilter,
    dueFrom,
    dueTo,
    canFilterAssignee,
    user?.role,
  ]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    setPage(1);
  }, [
    debouncedQuery,
    statusFilter,
    companyIdFilter,
    leadIdFilter,
    assignedToFilter,
    dueFrom,
    dueTo,
    sortBy,
    sortOrder,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track scheduled follow-ups, due dates, and overdue work across companies and leads.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          + New task
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="tasks-search" className="sr-only">
              Search tasks
            </label>
            <input
              id="tasks-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search task title..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label htmlFor="tasks-status" className="sr-only">
              Filter by status
            </label>
            <select
              id="tasks-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All statuses</option>
              {TASK_FILTER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tasks-companyId" className="sr-only">
              Filter by company
            </label>
            <select
              id="tasks-companyId"
              value={companyIdFilter}
              onChange={(e) => {
                setCompanyIdFilter(e.target.value);
                setLeadIdFilter('');
              }}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All companies</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tasks-leadId" className="sr-only">
              Filter by lead
            </label>
            <select
              id="tasks-leadId"
              value={leadIdFilter}
              onChange={(e) => setLeadIdFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All leads</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.title}
                </option>
              ))}
            </select>
          </div>

          {canFilterAssignee && (
            <div>
              <label htmlFor="tasks-assignedTo" className="sr-only">
                Filter by assignee
              </label>
              <select
                id="tasks-assignedTo"
                value={assignedToFilter}
                onChange={(e) => setAssignedToFilter(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                <option value="">All assignees</option>
                {assignees.map((assignee) => (
                  <option key={assignee.id} value={assignee.id}>
                    {assignee.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="tasks-dueFrom" className="block text-xs font-medium text-slate-500">
              Due from
            </label>
            <input
              id="tasks-dueFrom"
              type="date"
              value={dueFrom}
              onChange={(e) => setDueFrom(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label htmlFor="tasks-dueTo" className="block text-xs font-medium text-slate-500">
              Due to
            </label>
            <input
              id="tasks-dueTo"
              type="date"
              value={dueTo}
              onChange={(e) => setDueTo(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="flex gap-2 self-end">
            <select
              aria-label="Sort tasks by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              {TASK_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort direction"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="block w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchTasks}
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
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Due Date (IST)</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">Assignee</th>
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
                    Loading tasks...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No tasks match your filters.
                  </td>
                </tr>
              ) : (
                items.map((task) => {
                  const displayStatus = getTaskDisplayStatus(task);
                  const persistedStatus = getTaskPersistedStatus(task);
                  const companyId = getRelationId(task.companyId);
                  const leadId = getRelationId(task.leadId);

                  return (
                    <tr key={task.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 font-medium text-slate-900">
                        <Link
                          to={`/app/tasks/${task.id}`}
                          className="text-indigo-700 hover:underline"
                        >
                          {task.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-0.5">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getTaskStatusBadgeClass(
                              displayStatus
                            )}`}
                          >
                            {displayStatus}
                          </span>
                          {(task.isOverdue || displayStatus !== persistedStatus) && (
                            <span className="text-[11px] text-slate-500">
                              Stored: {persistedStatus}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {formatTaskDueDateTime(task.dueAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        {companyId ? (
                          <Link
                            to={`/app/companies/${companyId}`}
                            className="text-indigo-700 hover:underline"
                          >
                            {getRelationLabel(task.companyId, companyId)}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {leadId ? (
                          <Link
                            to={`/app/leads/${leadId}`}
                            className="text-indigo-700 hover:underline"
                          >
                            {getRelationLabel(task.leadId, leadId)}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {getRelationLabel(task.assignedTo)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          to={`/app/tasks/${task.id}`}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </div>

      <TaskFormModal
        isOpen={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSaved={fetchTasks}
      />
    </div>
  );
}
