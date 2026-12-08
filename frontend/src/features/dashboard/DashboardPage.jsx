import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { getMarketingAnalytics, getSalesAnalytics } from '../../services/analyticsApi.js';
import { listTasks } from '../../services/tasksApi.js';
import { ROLES } from '../../utils/navigation.js';
import {
  canViewMarketingAnalytics,
  canViewSalesAnalytics,
  formatMonetarySummary,
} from '../analytics/analyticsUtils.js';
import { formatDateTime } from '../companies/companyUtils.js';
import {
  formatTaskDueDateTime,
  getTaskDisplayStatus,
  getTaskStatusBadgeClass,
} from '../tasks/taskUtils.js';

export function DashboardPage() {
  const { user, socketStatus, socketError } = useAuth();
  const { items: recentNotifications, unreadCount } = useNotifications();
  const role = user?.role || '';

  const showSales = canViewSalesAnalytics(role);
  const showMarketing = canViewMarketingAnalytics(role);
  const isMarketingOnly = role === ROLES.MARKETING_MANAGER;

  const [salesData, setSalesData] = useState(null);
  const [marketingData, setMarketingData] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!role) return undefined;
    let ignore = false;
    setLoading(true);
    setError('');

    (async () => {
      try {
        const requests = [];
        if (showSales) {
          requests.push(getSalesAnalytics().then((d) => ({ kind: 'sales', data: d })));
          requests.push(
            listTasks({ page: 1, pageSize: 5, sortBy: 'dueAt', sortOrder: 'asc' }, role).then(
              (d) => ({ kind: 'tasks', data: d.items || [] })
            )
          );
        }
        if (showMarketing && (isMarketingOnly || role === ROLES.ADMIN)) {
          requests.push(getMarketingAnalytics().then((d) => ({ kind: 'marketing', data: d })));
        }

        const results = await Promise.all(requests);
        if (ignore) return;
        for (const res of results) {
          if (res.kind === 'sales') setSalesData(res.data);
          if (res.kind === 'tasks') setTasks(res.data);
          if (res.kind === 'marketing') setMarketingData(res.data);
        }
      } catch (err) {
        if (!ignore) {
          setError(err?.message || 'Unable to load dashboard summary.');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    })();

    return () => {
      ignore = true;
    };
  }, [role, showSales, showMarketing, isMarketingOnly]);

  const convertedMoney = salesData
    ? formatMonetarySummary({
        scalarAmount: salesData.leadSummary?.convertedValue,
        currency: salesData.leadSummary?.convertedCurrency,
        byCurrency: salesData.leadSummary?.convertedValueByCurrency,
      })
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Welcome back, {user?.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Role: <span className="font-semibold text-indigo-700">{user?.role}</span> ·{' '}
            <span className="capitalize">{socketStatus}</span>
            {socketError ? ` (${socketError})` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/app/analytics"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            Full Analytics
          </Link>
          <Link
            to="/app/notifications"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Notifications ({unreadCount})
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          Loading dashboard summary...
        </div>
      ) : (
        <>
          {showSales && salesData && (
            <section aria-label="Sales overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 border-t-4 border-t-indigo-600 bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Active Companies
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {salesData.companySummary?.totalActive ?? 0}
                </p>
                <p className="mt-1 text-xs font-medium text-emerald-700">
                  {salesData.companySummary?.intentTierCounts?.High ?? 0} High Intent (70–80)
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 border-t-4 border-t-sky-500 bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Leads &amp; Win Rate
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {salesData.leadSummary?.total ?? 0}{' '}
                  <span className="text-base font-semibold text-indigo-700">
                    ({salesData.leadSummary?.winRate ?? 0}%)
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Scope: <span className="capitalize">{salesData.scope}</span>
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 border-t-4 border-t-emerald-500 bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Converted Value
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {convertedMoney?.primaryText || '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {salesData.leadSummary?.byStatus?.Converted ?? 0} converted leads
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 border-t-4 border-t-rose-500 bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tasks Attention
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-rose-700">
                  {salesData.taskSummary?.overdue ?? 0} overdue
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {(salesData.taskSummary?.pending ?? 0) +
                    (salesData.taskSummary?.inProgress ?? 0)}{' '}
                  open tasks
                </p>
              </div>
            </section>
          )}

          {showMarketing && marketingData && (isMarketingOnly || role === ROLES.ADMIN) && (
            <section
              aria-label="Marketing overview"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Total Campaigns
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {marketingData.campaignTotals?.total ?? 0}
                </p>
                <p className="mt-1 text-xs text-emerald-700">
                  {marketingData.campaignTotals?.active ?? 0} Active
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                  High-Intent Companies
                </p>
                <p className="mt-2 text-2xl font-bold text-emerald-950">
                  {marketingData.highIntentCompanyCount ?? 0}
                </p>
                <p className="mt-1 text-xs text-emerald-700">Active accounts &ge; 70</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Campaign Enquired Leads
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {(marketingData.perCampaign || []).reduce(
                    (acc, c) => acc + (c.enquiryCount || 0),
                    0
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-500">Across tracked campaigns</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Campaign Conversions
                </p>
                <p className="mt-2 text-2xl font-bold text-indigo-700">
                  {(marketingData.perCampaign || []).reduce(
                    (acc, c) => acc + (c.conversionCount || 0),
                    0
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-500">Includes purge-preserved counts</p>
              </div>
            </section>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {showSales && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">Upcoming &amp; Due Tasks</h2>
                  <Link
                    to="/app/tasks"
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    View all tasks →
                  </Link>
                </div>
                {tasks.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">No upcoming tasks in scope.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {tasks.map((task) => {
                      const displayStatus = getTaskDisplayStatus(task);
                      return (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <Link
                              to={`/app/tasks/${task.id}`}
                              className="font-medium text-slate-900 hover:text-indigo-600 hover:underline"
                            >
                              {task.title}
                            </Link>
                            <p className="text-xs text-slate-500">
                              Due {formatTaskDueDateTime(task.dueAt)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${getTaskStatusBadgeClass(
                              displayStatus
                            )}`}
                          >
                            {displayStatus}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            <section
              className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${
                !showSales ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Recent Notifications</h2>
                <Link
                  to="/app/notifications"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Open inbox ({unreadCount} unread) →
                </Link>
              </div>
              {recentNotifications.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">You have no notifications yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {recentNotifications.slice(0, 5).map((notif) => (
                    <li key={notif.id} className="py-2.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">{notif.title}</span>
                        <span className="text-xs text-slate-500">
                          {formatDateTime(notif.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{notif.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
