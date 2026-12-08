import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IntentBadge } from '../../components/IntentBadge.jsx';
import { ListToolbar } from '../../components/ListToolbar.jsx';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebouncedSearch } from '../../hooks/useDebouncedValue.js';
import { getSalesAnalytics } from '../../services/analyticsApi.js';
import { createCompany, listCompanies } from '../../services/companiesApi.js';
import { listActiveAssignableUsers } from '../../services/leadsApi.js';
import { ROLES } from '../../utils/navigation.js';
import { CompanyFormModal } from './CompanyFormModal.jsx';
import {
  buildCompanyListQuery,
  canFilterCompanyOwnership,
  canViewArchivedCompanies,
  canWriteCompanies,
  COMPANY_ACCOUNT_STATUSES,
  COMPANY_INDUSTRIES,
  COMPANY_SIZES,
  COMPANY_SORT_OPTIONS,
  INTENT_TIERS,
} from './companyUtils.js';

export function CompaniesListPage() {
  const { user } = useAuth();
  const canWrite = canWriteCompanies(user?.role);
  const canViewArchived = canViewArchivedCompanies(user?.role);
  const canFilterOwnership = canFilterCompanyOwnership(user?.role);

  const [industry, setIndustry] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [intentTier, setIntentTier] = useState('');
  const [unassigned, setUnassigned] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [sortBy, setSortBy] = useState('updatedAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const {
    searchInput,
    setSearchInput,
    debouncedQuery: debouncedSearch,
    clearSearch,
  } = useDebouncedSearch(350, () => setPage(1));

  const [assignableOwners, setAssignableOwners] = useState([]);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!canFilterOwnership || !user?.role) {
      setAssignableOwners([]);
      return undefined;
    }

    let ignore = false;
    (async () => {
      try {
        if (user.role === ROLES.ADMIN) {
          const users = await listActiveAssignableUsers();
          if (!ignore) setAssignableOwners(users || []);
        } else if (user.role === ROLES.SALES_MANAGER && user?.id) {
          const salesAnalytics = await getSalesAnalytics().catch(() => null);
          const seen = new Set([String(user.id)]);
          const options = [
            { id: user.id, name: `${user.name || user.email} (Me)` },
          ];
          for (const rep of salesAnalytics?.repPerformance || []) {
            const repId = String(rep.userId);
            if (!seen.has(repId)) {
              seen.add(repId);
              options.push({ id: repId, name: rep.name });
            }
          }
          if (!ignore) setAssignableOwners(options);
        }
      } catch {
        // Owner lookup degrades gracefully without blocking companies list.
      }
    })();

    return () => {
      ignore = true;
    };
  }, [canFilterOwnership, user?.id, user?.name, user?.email, user?.role]);

  const ownerNameMap = useMemo(() => {
    const map = new Map(assignableOwners.map((u) => [String(u.id), u.name]));
    if (user?.id && user?.name) {
      map.set(String(user.id), user.name);
    }
    return map;
  }, [assignableOwners, user?.id, user?.name]);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const query = buildCompanyListQuery(
        {
          page,
          pageSize: 20,
          sortBy,
          sortOrder,
          q: debouncedSearch,
          industry,
          companySize,
          accountStatus,
          intentTier,
          archivedOnly,
          unassigned,
          ownerId,
        },
        user?.role
      );
      return await listCompanies(query);
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortOrder,
    debouncedSearch,
    industry,
    companySize,
    accountStatus,
    intentTier,
    archivedOnly,
    unassigned,
    ownerId,
    user?.role,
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

  function handleResetFilters() {
    clearSearch();
    setIndustry('');
    setCompanySize('');
    setAccountStatus('');
    setIntentTier('');
    setUnassigned('');
    setOwnerId('');
    setArchivedOnly(false);
    setSortBy('updatedAt');
    setSortOrder('desc');
    setPage(1);
  }

  const secondaryActiveCount = [
    industry,
    companySize,
    intentTier,
    canFilterOwnership ? unassigned : '',
    canFilterOwnership ? ownerId : '',
    canViewArchived && archivedOnly ? 'archived' : '',
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      accountStatus ||
      secondaryActiveCount > 0 ||
      sortBy !== 'updatedAt' ||
      sortOrder !== 'desc'
  );

  async function handleCreate(payload) {
    await createCompany(payload);
    setShowCreateModal(false);
    setPage(1);
    setReloadTick((t) => t + 1);
  }

  const secondaryFilters = (
    <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      <select
        aria-label="Filter by industry"
        value={industry}
        onChange={(e) => resetToFirstPage(setIndustry)(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All industries</option>
        {COMPANY_INDUSTRIES.map((ind) => (
          <option key={ind} value={ind}>
            {ind}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by company size"
        value={companySize}
        onChange={(e) => resetToFirstPage(setCompanySize)(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All sizes</option>
        {COMPANY_SIZES.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by intent tier"
        value={intentTier}
        onChange={(e) => resetToFirstPage(setIntentTier)(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All intent tiers</option>
        {INTENT_TIERS.map((tier) => (
          <option key={tier} value={tier}>
            {tier} intent
          </option>
        ))}
      </select>

      {canFilterOwnership && (
        <select
          aria-label="Filter by ownership pool"
          value={unassigned}
          onChange={(e) => {
            const val = e.target.value;
            setPage(1);
            setUnassigned(val);
            if (val === 'true') {
              setOwnerId('');
            }
          }}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        >
          <option value="">All ownership</option>
          <option value="true">Unassigned pool</option>
          <option value="false">Assigned only</option>
        </select>
      )}

      {canFilterOwnership && assignableOwners.length > 0 && (
        <select
          aria-label="Filter by owner"
          value={ownerId}
          disabled={unassigned === 'true'}
          onChange={(e) => resetToFirstPage(setOwnerId)(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        >
          <option value="">Any owner</option>
          {assignableOwners.map((owner) => (
            <option key={owner.id} value={owner.id}>
              {owner.name}
            </option>
          ))}
        </select>
      )}

      {canViewArchived && (
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={archivedOnly}
            onChange={(e) => resetToFirstPage(setArchivedOnly)(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Archived only</span>
        </label>
      )}
    </div>
  );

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

      <ListToolbar
        toolbarLabel="Company filters"
        secondaryFilters={secondaryFilters}
        secondaryActiveCount={secondaryActiveCount}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      >
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5">
          <div className="col-span-2">
            <label htmlFor="company-search" className="sr-only">
              Search companies
            </label>
            <input
              id="company-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, domain, or location..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <select
            aria-label="Filter by account status"
            value={accountStatus}
            onChange={(e) => resetToFirstPage(setAccountStatus)(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="">All statuses</option>
            {COMPANY_ACCOUNT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort companies by"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(':');
              setPage(1);
              setSortBy(field);
              setSortOrder(order);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {COMPANY_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </ListToolbar>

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
                        ownerNameMap.get(String(company.ownerId)) || (
                          <span className="font-mono">{company.ownerId.slice(-6)}</span>
                        )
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
