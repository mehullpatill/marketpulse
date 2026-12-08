import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import {
  getMarketingAnalytics,
  getSalesAnalytics,
} from '../../services/analyticsApi.js';
import {
  formatCampaignDate,
  formatTargetMetricLabel,
} from '../campaigns/campaignUtils.js';
import { LEAD_STATUSES } from '../leads/leadUtils.js';
import {
  canViewMarketingAnalytics,
  canViewRepPerformance,
  canViewSalesAnalytics,
  formatMonetarySummary,
  getAvailableAnalyticsTabs,
  validateAnalyticsDateRange,
} from './analyticsUtils.js';

function MonetaryValueCard({ title, scalarAmount, currency, byCurrency }) {
  const formatted = formatMonetarySummary({
    scalarAmount,
    currency,
    byCurrency,
  });

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {title}
      </p>
      <p className="mt-1.5 text-2xl font-bold text-slate-900">
        {formatted.primaryText}
      </p>
      {formatted.isMixed && formatted.breakdown.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
          {formatted.breakdown.map((entry) => (
            <li
              key={entry.currencyLabel}
              className="flex items-center justify-between"
            >
              <span>{entry.currencyLabel}</span>
              <span className="font-semibold text-slate-900">
                {entry.amount}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SalesAnalyticsView({ data, callerRole }) {
  if (!data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
        No sales analytics available.
      </div>
    );
  }

  const { companySummary, leadSummary, taskSummary, repPerformance } = data;
  const showRepPerformance =
    canViewRepPerformance(callerRole) && Array.isArray(repPerformance);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active Companies
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {companySummary?.totalActive ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Scope: <span className="font-medium capitalize">{data.scope}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Leads & Win Rate
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {leadSummary?.total ?? 0}{' '}
            <span className="text-base font-semibold text-indigo-700">
              ({leadSummary?.winRate ?? 0}% win)
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Converted / (Converted + Lost)
          </p>
        </div>

        <MonetaryValueCard
          title="Total Estimated Value"
          scalarAmount={leadSummary?.totalEstimatedValue}
          currency={leadSummary?.totalEstimatedCurrency}
          byCurrency={leadSummary?.totalEstimatedValueByCurrency}
        />

        <MonetaryValueCard
          title="Converted Value"
          scalarAmount={leadSummary?.convertedValue}
          currency={leadSummary?.convertedCurrency}
          byCurrency={leadSummary?.convertedValueByCurrency}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Company Intent Tiers (Max 80)
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { label: 'Low (0–39)', key: 'Low', style: 'bg-slate-50 text-slate-900' },
              { label: 'Medium (40–69)', key: 'Medium', style: 'bg-amber-50 text-amber-900' },
              { label: 'High (70–80)', key: 'High', style: 'bg-emerald-50 text-emerald-900' },
            ].map((tier) => (
              <div
                key={tier.key}
                className={`rounded-lg border border-slate-200 p-3.5 text-center ${tier.style}`}
              >
                <p className="text-xs font-medium">{tier.label}</p>
                <p className="mt-1 text-2xl font-bold">
                  {companySummary?.intentTierCounts?.[tier.key] ?? 0}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Task Summary
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-xs text-slate-500">Pending</p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {taskSummary?.pending ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center">
              <p className="text-xs text-amber-700">In Progress</p>
              <p className="mt-1 text-xl font-bold text-amber-900">
                {taskSummary?.inProgress ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-center">
              <p className="text-xs text-emerald-700">Completed</p>
              <p className="mt-1 text-xl font-bold text-emerald-900">
                {taskSummary?.completed ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-center">
              <p className="text-xs text-rose-700">Overdue</p>
              <p className="mt-1 text-xl font-bold text-rose-900">
                {taskSummary?.overdue ?? 0}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Leads by Status
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {LEAD_STATUSES.map((status) => (
            <div
              key={status}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-center"
            >
              <p className="text-xs text-slate-500">{status}</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {leadSummary?.byStatus?.[status] ?? 0}
              </p>
            </div>
          ))}
        </div>
      </div>

      {showRepPerformance && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Representative Performance
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Scoped to Sales Representatives within your authorization boundary.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Representative</th>
                  <th className="px-4 py-3">Leads</th>
                  <th className="px-4 py-3">Converted</th>
                  <th className="px-4 py-3">Converted Value</th>
                  <th className="px-4 py-3">Win Rate</th>
                  <th className="px-4 py-3">Tasks Completed</th>
                  <th className="px-4 py-3">Tasks Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {repPerformance.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      No Sales Representatives in scope.
                    </td>
                  </tr>
                ) : (
                  repPerformance.map((rep) => {
                    const repMonetary = formatMonetarySummary({
                      scalarAmount: rep.convertedValue,
                      currency: rep.convertedCurrency,
                      byCurrency: rep.convertedValueByCurrency,
                    });
                    return (
                      <tr key={rep.userId} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3.5 font-medium text-slate-900">
                          {rep.name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {rep.leadsTotal}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {rep.convertedLeads}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {repMonetary.isMixed ? (
                            <ul className="space-y-0.5 text-xs">
                              {repMonetary.breakdown.map((b) => (
                                <li key={b.currencyLabel}>
                                  {b.currencyLabel}: {b.amount}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            repMonetary.primaryText
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {rep.winRate}%
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {rep.tasksCompleted}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {rep.tasksOverdue}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function MarketingAnalyticsView({ data }) {
  if (!data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
        No marketing analytics available.
      </div>
    );
  }

  const {
    campaignTotals,
    activeCampaigns = [],
    attributedLeadsByStatus,
    highIntentCompanyCount,
  } = data;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Campaigns
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {campaignTotals?.total ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700">
            {campaignTotals?.active ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Draft
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-700">
            {campaignTotals?.draft ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Completed
          </p>
          <p className="mt-1.5 text-2xl font-bold text-indigo-700">
            {campaignTotals?.completed ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">
            High-Intent Companies
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-950">
            {highIntentCompanyCount ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-emerald-700">Active, score &ge; 70</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Attributed Leads by Status
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {LEAD_STATUSES.map((status) => (
            <div
              key={status}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-center"
            >
              <p className="text-xs text-slate-500">{status}</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {attributedLeadsByStatus?.[status] ?? 0}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Active Campaign Performance
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Schedule</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Enquiries</th>
                <th className="px-4 py-3">Conversions</th>
                <th className="px-4 py-3">Conversion Rate</th>
                <th className="px-4 py-3">Goal Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {activeCampaigns.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-sm text-slate-500"
                  >
                    No active campaigns match the selected date range.
                  </td>
                </tr>
              ) : (
                activeCampaigns.map((campaign) => (
                  <tr key={campaign.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      <Link
                        to={`/app/campaigns/${campaign.id}`}
                        className="text-indigo-700 hover:underline"
                      >
                        {campaign.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {formatCampaignDate(campaign.startAt)} &ndash;{' '}
                      {formatCampaignDate(campaign.endAt)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {formatTargetMetricLabel(campaign.targetMetric)}:{' '}
                      {campaign.targetValue}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {campaign.enquiriesCount}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {campaign.conversionsCount}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      {campaign.conversionRate}%
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          campaign.targetReached
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {campaign.targetReached ? 'Reached' : 'In progress'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const userRole = user?.role || '';
  const availableTabs = useMemo(
    () => getAvailableAnalyticsTabs(userRole),
    [userRole]
  );

  const [activeTab, setActiveTab] = useState(() => availableTabs[0] || 'sales');
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [appliedRange, setAppliedRange] = useState({});
  const [dateErrors, setDateErrors] = useState({});

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  const fetchAnalytics = useCallback(async () => {
    const canFetchActive =
      activeTab === 'sales'
        ? canViewSalesAnalytics(userRole)
        : canViewMarketingAnalytics(userRole);
    if (!canFetchActive) return;

    setLoading(true);
    setError('');
    try {
      const result =
        activeTab === 'sales'
          ? await getSalesAnalytics(appliedRange)
          : await getMarketingAnalytics(appliedRange);
      setData(result);
    } catch (err) {
      setError(err?.message || 'Failed to load analytics.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [activeTab, appliedRange, userRole]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  function handleApplyDates(event) {
    event.preventDefault();
    const validation = validateAnalyticsDateRange({
      from: fromInput,
      to: toInput,
    });
    if (!validation.valid) {
      setDateErrors(validation.fieldErrors);
      return;
    }
    setDateErrors({});
    setAppliedRange(validation.params);
  }

  function handleResetDates() {
    setFromInput('');
    setToInput('');
    setDateErrors({});
    setAppliedRange({});
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Role-scoped pipeline, task, and campaign performance metrics (Asia/Kolkata).
          </p>
        </div>

        {availableTabs.length > 1 && (
          <div
            role="tablist"
            aria-label="Analytics views"
            className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm"
          >
            {availableTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => setActiveTab(tab)}
                className={`rounded-md px-3.5 py-1.5 text-sm font-medium capitalize transition-colors ${
                  activeTab === tab
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={handleApplyDates}
        noValidate
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="analytics-from"
              className="block text-xs font-medium text-slate-600"
            >
              From (IST)
            </label>
            <input
              id="analytics-from"
              type="date"
              value={fromInput}
              onChange={(e) => setFromInput(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label
              htmlFor="analytics-to"
              className="block text-xs font-medium text-slate-600"
            >
              To (IST)
            </label>
            <input
              id="analytics-to"
              type="date"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            Apply
          </button>

          <button
            type="button"
            onClick={handleResetDates}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
        </div>

        {(dateErrors.from?.[0] || dateErrors.to?.[0]) && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
            {dateErrors.from?.[0] || dateErrors.to?.[0]}
          </p>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchAnalytics}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          Loading analytics...
        </div>
      ) : activeTab === 'sales' ? (
        <SalesAnalyticsView data={data} callerRole={user?.role} />
      ) : (
        <MarketingAnalyticsView data={data} />
      )}
    </div>
  );
}
