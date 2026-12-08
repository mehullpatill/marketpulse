import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { listCampaigns } from '../../services/campaignsApi.js';
import { CampaignFormModal } from './CampaignFormModal.jsx';
import {
  CAMPAIGN_SORT_OPTIONS,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TARGET_METRICS,
  canManageCampaigns,
  formatCampaignDate,
  formatTargetMetricLabel,
  getCampaignStatusBadgeClass,
} from './campaignUtils.js';

export function CampaignsListPage() {
  const { user } = useAuth();
  const canManage = canManageCampaigns(user?.role);

  const [searchInput, setSearchInput] = useState('');
  const debouncedQuery = useDebouncedValue(searchInput, 300);

  const [statusFilter, setStatusFilter] = useState('');
  const [targetMetricFilter, setTargetMetricFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        page,
        pageSize: 20,
        sortBy,
        sortOrder,
        q: debouncedQuery,
        status: statusFilter,
      };
      if (canManage && targetMetricFilter) {
        params.targetMetric = targetMetricFilter;
      }
      const payload = await listCampaigns(params, user?.role);
      setItems(payload.data?.items || []);
      setPagination(payload.meta?.pagination || null);
    } catch (err) {
      setError(err?.message || 'Failed to load campaigns.');
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortOrder,
    debouncedQuery,
    statusFilter,
    targetMetricFilter,
    canManage,
    user?.role,
  ]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, statusFilter, targetMetricFilter, sortBy, sortOrder]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Campaigns
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {canManage
              ? 'Manage marketing campaigns, dynamic account audiences, and target performance.'
              : 'Browse campaign schedules and statuses across the pipeline.'}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            + New campaign
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div
          className={`grid gap-3 ${
            canManage ? 'sm:grid-cols-2 lg:grid-cols-5' : 'sm:grid-cols-2 lg:grid-cols-4'
          }`}
        >
          <div>
            <label htmlFor="campaigns-search" className="sr-only">
              Search campaigns
            </label>
            <input
              id="campaigns-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search campaign name..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label htmlFor="campaigns-status" className="sr-only">
              Filter by status
            </label>
            <select
              id="campaigns-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All statuses</option>
              {CAMPAIGN_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          {canManage && (
            <div>
              <label htmlFor="campaigns-metric" className="sr-only">
                Filter by target metric
              </label>
              <select
                id="campaigns-metric"
                value={targetMetricFilter}
                onChange={(e) => setTargetMetricFilter(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                <option value="">All target metrics</option>
                {CAMPAIGN_TARGET_METRICS.map((metric) => (
                  <option key={metric} value={metric}>
                    {formatTargetMetricLabel(metric)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="campaigns-sortBy" className="sr-only">
              Sort by
            </label>
            <select
              id="campaigns-sortBy"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              {CAMPAIGN_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="campaigns-sortOrder" className="sr-only">
              Sort direction
            </label>
            <select
              id="campaigns-sortOrder"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>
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

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Status</th>
                {canManage && <th className="px-4 py-3">Target</th>}
                <th className="px-4 py-3">Start Date</th>
                <th className="px-4 py-3">End Date</th>
                {canManage && <th className="px-4 py-3">Target Reached</th>}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td
                    colSpan={canManage ? 7 : 5}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Loading campaigns...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage ? 7 : 5}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No campaigns match your filters.
                  </td>
                </tr>
              ) : (
                items.map((campaign) => (
                  <tr key={campaign.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      <Link
                        to={`/app/campaigns/${campaign.id}`}
                        className="text-indigo-700 hover:underline"
                      >
                        {campaign.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getCampaignStatusBadgeClass(
                          campaign.status
                        )}`}
                      >
                        {campaign.status}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3.5 text-slate-700">
                        {formatTargetMetricLabel(campaign.targetMetric)}:{' '}
                        <span className="font-medium text-slate-900">
                          {campaign.targetValue}
                        </span>
                      </td>
                    )}
                    <td className="px-4 py-3.5 text-slate-600">
                      {formatCampaignDate(campaign.startAt)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {formatCampaignDate(campaign.endAt)}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3.5 text-slate-600">
                        {campaign.targetReachedAt ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            {formatCampaignDate(campaign.targetReachedAt)}
                          </span>
                        ) : (
                          'In progress'
                        )}
                      </td>
                    )}
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        to={`/app/campaigns/${campaign.id}`}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </div>

      {canManage && (
        <CampaignFormModal
          isOpen={createOpen}
          mode="create"
          onClose={() => setCreateOpen(false)}
          onSaved={fetchCampaigns}
        />
      )}
    </div>
  );
}
