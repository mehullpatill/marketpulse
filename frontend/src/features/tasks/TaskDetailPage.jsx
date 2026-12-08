import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteTask, getTaskById } from '../../services/tasksApi.js';
import { formatDateTime } from '../companies/companyUtils.js';
import { TaskFormModal } from './TaskFormModal.jsx';
import {
  formatTaskDueDateTime,
  getTaskDisplayStatus,
  getTaskPersistedStatus,
  getTaskStatusBadgeClass,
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

export function TaskDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadTask = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const loaded = await getTaskById(id);
      setTask(loaded);
    } catch (err) {
      setError(err?.message || 'Failed to load task.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadTask();
  }, [loadTask]);

  async function handleConfirmDelete() {
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteTask(id);
      navigate('/app/tasks', { replace: true });
    } catch (err) {
      setDeleteError(err?.message || 'Unable to delete task.');
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
        Loading task...
      </div>
    );
  }

  if (error || !task) {
    return (
      <div className="space-y-4">
        <Link
          to="/app/tasks"
          className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-800"
        >
          &larr; Back to tasks
        </Link>
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{error || 'Task not found.'}</span>
          <button
            type="button"
            onClick={loadTask}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const displayStatus = getTaskDisplayStatus(task);
  const persistedStatus = getTaskPersistedStatus(task);
  const companyId = getRelationId(task.companyId);
  const leadId = getRelationId(task.leadId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/app/tasks"
            className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-800"
          >
            &larr; Back to tasks
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {task.title}
            </h1>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getTaskStatusBadgeClass(
                displayStatus
              )}`}
            >
              {displayStatus}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Due: {formatTaskDueDateTime(task.dueAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              setDeleteError('');
              setDeleteConfirmOpen(true);
            }}
            className="rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 shadow-sm hover:bg-rose-50"
          >
            Delete
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Task details</h2>

        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Display Status
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {displayStatus}
              {task.isOverdue ? ' (Overdue)' : ''}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Persisted Status
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {persistedStatus}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Due Date & Time (IST)
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {formatTaskDueDateTime(task.dueAt)}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Company
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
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
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Related Lead
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {leadId ? (
                <Link
                  to={`/app/leads/${leadId}`}
                  className="text-indigo-700 hover:underline"
                >
                  {getRelationLabel(task.leadId, leadId)}
                </Link>
              ) : (
                'None'
              )}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Assigned To
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {getRelationLabel(task.assignedTo)}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Created By
            </dt>
            <dd className="mt-1 text-sm text-slate-700">
              {getRelationLabel(task.createdBy)}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Completed At
            </dt>
            <dd className="mt-1 text-sm text-slate-700">
              {task.completedAt ? formatDateTime(task.completedAt) : 'Not completed'}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Updated At
            </dt>
            <dd className="mt-1 text-sm text-slate-700">
              {formatDateTime(task.updatedAt)}
            </dd>
          </div>
        </dl>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Description
          </h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
            {task.description || 'No description provided.'}
          </p>
        </div>
      </div>

      <TaskFormModal
        isOpen={editOpen}
        mode="edit"
        initialTask={task}
        onClose={() => setEditOpen(false)}
        onSaved={loadTask}
      />

      {deleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-task-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="delete-task-title"
              className="text-lg font-semibold text-slate-900"
            >
              Delete task?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-slate-900">{task.title}</span>?
            </p>

            {deleteError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteConfirmOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
