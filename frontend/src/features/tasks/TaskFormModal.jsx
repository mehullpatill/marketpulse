import { useEffect, useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { listCompanies } from '../../services/companiesApi.js';
import { listLeads } from '../../services/leadsApi.js';
import { createTask, listActiveTaskAssignees, updateTask } from '../../services/tasksApi.js';
import { ROLES } from '../../utils/navigation.js';
import {
  buildTaskFormPayload,
  canFilterOrAssignTasks,
  getTaskPersistedStatus,
  TASK_CREATE_STATUSES,
  TASK_PERSISTED_STATUSES,
  toDateTimeLocalInput,
} from './taskUtils.js';

function extractId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.id || value._id || '';
}

function createInitialState(task, callerUser) {
  const persistedStatus = getTaskPersistedStatus(task);
  const defaultAssignee =
    callerUser?.role === ROLES.SALES_MANAGER ? callerUser.id || '' : '';

  return {
    title: task?.title || '',
    description: task?.description || '',
    companyId: extractId(task?.companyId),
    leadId: extractId(task?.leadId),
    assignedTo: extractId(task?.assignedTo) || defaultAssignee,
    status: task ? persistedStatus : 'Pending',
    dueAt: toDateTimeLocalInput(task?.dueAt),
  };
}

export function TaskFormModal({
  isOpen,
  mode = 'create',
  initialTask = null,
  onClose,
  onSaved,
}) {
  const isCreate = mode === 'create';
  const { user } = useAuth();
  const showAssignee = canFilterOrAssignTasks(user?.role);

  const [form, setForm] = useState(() => createInitialState(initialTask, user));
  const [companies, setCompanies] = useState([]);
  const [leads, setLeads] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [lookupsLoading, setLookupsLoading] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(createInitialState(initialTask, user));
    setFieldErrors({});
    setFormError('');
  }, [isOpen, initialTask, mode, user]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    async function loadLookups() {
      setLookupsLoading(true);
      try {
        const requests = [
          listCompanies({ page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' }),
        ];

        if (user?.role === ROLES.ADMIN) {
          requests.push(listActiveTaskAssignees());
        }

        const [companiesRes, adminUsers] = await Promise.all(requests);
        if (!active) return;

        setCompanies(companiesRes.items || []);

        if (user?.role === ROLES.ADMIN) {
          setAssignees(adminUsers || []);
        } else if (user?.role === ROLES.SALES_MANAGER) {
          const options = user?.id
            ? [{ id: user.id, name: `${user.name || user.email} (Self)` }]
            : [];
          const existingAssignee = initialTask?.assignedTo;
          const existingId = extractId(existingAssignee);
          if (existingId && existingId !== user?.id) {
            const label =
              typeof existingAssignee === 'object'
                ? existingAssignee.name || existingAssignee.email || existingId
                : existingId;
            options.push({ id: existingId, name: label });
          }
          setAssignees(options);
        } else {
          setAssignees([]);
        }
      } catch {
        if (!active) return;
      } finally {
        if (active) setLookupsLoading(false);
      }
    }

    loadLookups();
    return () => {
      active = false;
    };
  }, [isOpen, user, initialTask]);

  useEffect(() => {
    if (!isOpen) return;
    if (!form.companyId) {
      setLeads([]);
      return;
    }

    let active = true;
    async function loadCompanyLeads() {
      try {
        const res = await listLeads({
          companyId: form.companyId,
          page: 1,
          pageSize: 100,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        });
        if (!active) return;
        const companyLeads = res.items || [];
        setLeads(companyLeads);
        setForm((prev) => {
          if (!prev.leadId) return prev;
          const stillValid = companyLeads.some((l) => l.id === prev.leadId);
          return stillValid ? prev : { ...prev, leadId: '' };
        });
      } catch {
        if (active) setLeads([]);
      }
    }

    loadCompanyLeads();
    return () => {
      active = false;
    };
  }, [isOpen, form.companyId]);

  if (!isOpen) {
    return null;
  }

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => {
        if (field === 'companyId') {
          return { ...prev, companyId: value, leadId: '' };
        }
        return { ...prev, [field]: value };
      });
      setFieldErrors((prev) => ({
        ...prev,
        [field]: undefined,
        ...(field === 'companyId' ? { leadId: undefined } : {}),
      }));
      setFormError('');
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    const { payload, fieldErrors: localErrors } = buildTaskFormPayload(form, {
      isCreate,
      callerRole: user?.role,
    });
    if (!payload) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmitting(true);
    try {
      const saved = isCreate
        ? await createTask(payload)
        : await updateTask(initialTask.id, payload);
      await onSaved?.(saved);
      onClose?.();
    } catch (error) {
      if (error?.fieldErrors) {
        setFieldErrors(error.fieldErrors);
      }
      setFormError(error?.message || 'Unable to save task.');
    } finally {
      setSubmitting(false);
    }
  }

  const statusOptions = isCreate ? TASK_CREATE_STATUSES : TASK_PERSISTED_STATUSES;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2
              id="task-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              {isCreate ? 'Create task' : 'Edit task'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isCreate
                ? 'Schedule a follow-up task linked to an active company.'
                : 'Update task details, due date, lead link, or completion status.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormField
                id="task-title"
                label="Title"
                value={form.title}
                onChange={handleChange('title')}
                placeholder="Follow up on Enterprise proposal"
                required
                error={fieldErrors.title?.[0]}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="task-description"
                className="block text-sm font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="task-description"
                rows={3}
                value={form.description}
                onChange={handleChange('description')}
                placeholder="Optional task context or next steps..."
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {fieldErrors.description?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.description[0]}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="task-companyId"
                className="block text-sm font-medium text-slate-700"
              >
                Company <span className="text-rose-600">*</span>
              </label>
              <select
                id="task-companyId"
                value={form.companyId}
                onChange={handleChange('companyId')}
                disabled={!isCreate || lookupsLoading}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-100"
              >
                <option value="">Select active company...</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
              {!isCreate && (
                <p className="mt-1 text-xs text-slate-500">
                  Company cannot be changed after task creation.
                </p>
              )}
              {fieldErrors.companyId?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.companyId[0]}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="task-leadId"
                className="block text-sm font-medium text-slate-700"
              >
                Lead (optional)
              </label>
              <select
                id="task-leadId"
                value={form.leadId}
                onChange={handleChange('leadId')}
                disabled={!form.companyId}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-100"
              >
                <option value="">None (optional)</option>
                {leads.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.title}
                  </option>
                ))}
              </select>
              {fieldErrors.leadId?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.leadId[0]}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="task-status"
                className="block text-sm font-medium text-slate-700"
              >
                Status <span className="text-rose-600">*</span>
              </label>
              <select
                id="task-status"
                value={form.status}
                onChange={handleChange('status')}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {statusOptions.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusOption}
                  </option>
                ))}
              </select>
              {fieldErrors.status?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.status[0]}
                </p>
              )}
            </div>

            <FormField
              id="task-dueAt"
              label="Due date & time (IST)"
              type="datetime-local"
              value={form.dueAt}
              onChange={handleChange('dueAt')}
              required
              error={fieldErrors.dueAt?.[0]}
            />

            {showAssignee && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="task-assignedTo"
                  className="block text-sm font-medium text-slate-700"
                >
                  Assigned to <span className="text-rose-600">*</span>
                </label>
                <select
                  id="task-assignedTo"
                  value={form.assignedTo}
                  onChange={handleChange('assignedTo')}
                  disabled={lookupsLoading}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="">Select assignee...</option>
                  {assignees.map((assignee) => (
                    <option key={assignee.id} value={assignee.id}>
                      {assignee.name}
                    </option>
                  ))}
                </select>
                {user?.role === ROLES.SALES_MANAGER && (
                  <p className="mt-1 text-xs text-slate-500">
                    Self-assignment is supported here; direct-report lookup is not yet exposed by the API.
                  </p>
                )}
                {fieldErrors.assignedTo?.[0] && (
                  <p className="mt-1 text-xs font-medium text-rose-600">
                    {fieldErrors.assignedTo[0]}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? isCreate
                  ? 'Creating...'
                  : 'Saving...'
                : isCreate
                  ? 'Create task'
                  : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
