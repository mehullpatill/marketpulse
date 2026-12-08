import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IntentBadge } from '../../components/IntentBadge.jsx';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { createCompany, listCompanies } from '../../services/companiesApi.js';
import { CompanyFormModal } from './CompanyFormModal.jsx';
import {
  COMPANY_ACCOUNT_STATUSES,
  COMPANY_INDUSTRIES,
  INTENT_TIERS,
  canViewArchivedCompanies,
  canWriteCompanies,
} from './companyUtils.js';

export function CompaniesListPage() {
  const { user } = useAuth();
  const canWrite = canWriteCompanies(user?.role);
  const canViewArchived = canViewArchivedCompanies(user?.role);

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 350);

  const [industry, setIndustry] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [intentTier, setIntentTier] = useState('');
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [sortBy, setSortBy] = useState('updatedAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const result = await listCompanies({
        page,
        pageSize: 20,
        sortBy,
        sortOrder,
        q: debouncedSearch.trim(),
        industry,
        accountStatus,
        intentTier,
        archived: canViewArchived && archivedOnly ? 'true' : undefined,
      });
      return result;
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortOrder,
    debouncedSearch,
    industry,
    accountStatus,
    intentTier,
    canViewArchived,
    archivedOnly,
    reloadTick,
  ]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const result = await loadCompanies();
        if (!ignore) {
          setItems(result.items);
          setPagination(result.pagination);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(err.message || 'Failed to load companies.');
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [loadCompanies]);

  function resetToFirstPage(setter) {
    return (value) => {
      setPage(1);
      setter(value);
    };
  }

  async function handleCreate(payload) {
    await createCompany(payload);
    setShowCreateModal(false);
    setPage(1);
    setReloadTick((t) => t + 1);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Companies</h1>
          <p className="mt-1 text-sm text-slate-600">
            Accounts, firmographic profiles, and intent scores across your accessible scope.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            New company
          </button>
        )}
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <label htmlFor="company-search" className="sr-only">
            Search companies
          </label>
          <input
            id="company-search"
            type="search"
            value={searchInput}
            onChange={(e) => {
              setPage(1);
              setSearchInput(e.target.value);
            }}
            placeholder="Search name, domain, or location..."
            className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        <select
          aria-label="Filter by industry"
          value={industry}
          onChange={(e) => resetToFirstPage(setIndustry)(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All industries</option>
          {COMPANY_INDUSTRIES.map((ind) => (
            <option key={ind} value={ind}>
              {ind}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by account status"
          value={accountStatus}
          onChange={(e) => resetToFirstPage(setAccountStatus)(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All statuses</option>
          {COMPANY_ACCOUNT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by intent tier"
          value={intentTier}
          onChange={(e) => resetToFirstPage(setIntentTier)(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="">All intent tiers</option>
          {INTENT_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {tier} intent
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            aria-label="Sort companies by"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(':');
              setPage(1);
              setSortBy(field);
              setSortOrder(order);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
          >
            <option value="updatedAt:desc">Recently updated</option>
            <option value="intentScore:desc">Highest intent</option>
            <option value="name:asc">Name (A–Z)</option>
            <option value="annualRevenue:desc">Highest revenue</option>
            <option value="createdAt:desc">Newest</option>
          </select>
        </div>

        {canViewArchived && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2 lg:col-span-6">
            <input
              type="checkbox"
              checked={archivedOnly}
              onChange={(e) => resetToFirstPage(setArchivedOnly)(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Show archived companies only
          </label>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading companies...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No {archivedOnly ? 'archived ' : ''}companies match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Industry</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Intent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {items.map((company) => (
                  <tr key={company.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={
                          archivedOnly
                            ? `/app/companies/${company.id}?includeArchived=true`
                            : `/app/companies/${company.id}`
                        }
                        className="text-indigo-700 hover:underline"
                      >
                        {company.name}
                      </Link>
                      {company.domain && (
                        <p className="text-xs font-normal text-slate-500">{company.domain}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{company.industry || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{company.location || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{company.accountStatus}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {company.ownerId ? (
                        <span className="font-mono">{company.ownerId.slice(-6)}</span>
                      ) : (
                        'Unassigned'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <IntentBadge score={company.intentScore} tier={company.intentTier} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </div>

      {showCreateModal && (
        <CompanyFormModal
          title="New company"
          submitLabel="Create company"
          isCreate
          onSubmit={handleCreate}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}
