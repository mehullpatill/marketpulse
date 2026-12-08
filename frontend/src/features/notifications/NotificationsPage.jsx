import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ListToolbar } from '../../components/ListToolbar.jsx';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { NOTIFICATION_TYPE_LABELS } from '../../services/notificationsApi.js';
import { ROLES } from '../../utils/navigation.js';
import { formatDateTime } from '../companies/companyUtils.js';

function resolveEntityRoute(entityType, entityId, role) {
  if (!entityType || !entityId) return null;
  if (entityType === 'Company') return `/app/companies/${entityId}`;
  if (entityType === 'Campaign') return `/app/campaigns/${entityId}`;
  if (entityType === 'Lead' && role !== ROLES.MARKETING_MANAGER) {
    return `/app/leads/${entityId}`;
  }
  if (entityType === 'Task' && role !== ROLES.MARKETING_MANAGER) {
    return `/app/tasks/${entityId}`;
  }
  return null;
}

export function NotificationsPage() {
  const { user } = useAuth();
  const {
    items,
    pagination,
    unreadCount,
    loading,
    error,
    unreadOnly,
    typeFilter,
    setPage,
    setUnreadOnly,
    setTypeFilter,
    resetFilters,
    refresh,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  async function handleMarkRead(id) {
    setActionError('');
    setBusyId(id);
    try {
      await markAsRead(id);
    } catch (err) {
      setActionError(err?.message || 'Unable to mark notification as read.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setActionError('');
    setMarkingAll(true);
    try {
      await markAllAsRead();
    } catch (err) {
      setActionError(err?.message || 'Unable to mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time alerts and operational reminders scoped strictly to your account (
            {unreadCount} unread).
          </p>
        </div>

        <button
          type="button"
          onClick={handleMarkAllRead}
          disabled={markingAll || unreadCount === 0}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {markingAll ? 'Marking all...' : 'Mark all as read'}
        </button>
      </div>

      <ListToolbar
        toolbarLabel="Notification filters"
        hasActiveFilters={Boolean(unreadOnly || typeFilter)}
        onResetFilters={resetFilters}
      >
        <div className="grid grid-cols-2 gap-2 md:gap-2.5">
          <div>
            <label htmlFor="notif-unread-filter" className="block text-xs font-medium text-slate-600">
              Read state
            </label>
            <select
              id="notif-unread-filter"
              value={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All notifications</option>
              <option value="true">Unread only</option>
              <option value="false">Read only</option>
            </select>
          </div>

          <div>
            <label htmlFor="notif-type-filter" className="block text-xs font-medium text-slate-600">
              Notification type
            </label>
            <select
              id="notif-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All types</option>
              {Object.entries(NOTIFICATION_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </ListToolbar>

      {(error || actionError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{actionError || error}</span>
          {error && (
            <button
              type="button"
              onClick={refresh}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No notifications found.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => {
              const targetRoute = resolveEntityRoute(
                item.entityType,
                item.entityId,
                user?.role
              );
              const isUnread = !item.readAt;
              return (
                <li
                  key={item.id}
                  className={`flex flex-wrap items-start justify-between gap-4 p-4 ${
                    isUnread ? 'bg-indigo-50/40' : 'bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {NOTIFICATION_TYPE_LABELS[item.type] || item.type}
                      </span>
                      {isUnread && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          Unread
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-sm font-semibold text-slate-900">{item.title}</h2>
                    <p className="mt-0.5 text-sm text-slate-600">{item.message}</p>
                    {targetRoute && (
                      <Link
                        to={targetRoute}
                        className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        View {item.entityType} →
                      </Link>
                    )}
                  </div>

                  {isUnread && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleMarkRead(item.id)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {busyId === item.id ? 'Updating...' : 'Mark read'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </div>
    </div>
  );
}
