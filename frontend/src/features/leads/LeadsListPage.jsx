import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListToolbar } from '../../components/ListToolbar.jsx';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebouncedSearch } from '../../hooks/useDebouncedValue.js';
import { getSalesAnalytics } from '../../services/analyticsApi.js';
import { listCompanies } from '../../services/companiesApi.js';
import { listContacts } from '../../services/contactsApi.js';
import {
  createLead,
  listActiveAssignableUsers,
  listCampaignMetadata,
  listLeads,
} from '../../services/leadsApi.js';
import { ROLES } from '../../utils/navigation.js';
import { formatContactName } from '../contacts/contactUtils.js';
import { LeadFormModal } from './LeadFormModal.jsx';
import {
  buildLeadListQuery,
  canFilterUnassignedOrAssignee,
  formatLeadValue,
  LEAD_SORT_OPTIONS,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from './leadUtils.js';

const STATUS_BADGE_STYLES = {
  New: 'bg-slate-100 text-slate-700',
  Contacted: 'bg-sky-100 text-sky-800',
  Qualified: 'bg-indigo-100 text-indigo-800',
  Proposal: 'bg-violet-100 text-violet-800',
  Negotiation: 'bg-amber-100 text-amber-900',
  Converted: 'bg-emerald-100 text-emerald-800',
  Lost: 'bg-rose-100 text-rose-800',
};

export function LeadsListPage() {
  const { user } = useAuth();
  const canFilterPool = canFilterUnassignedOrAssignee(user?.role);

  const [statusFilter, setStatusFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [contactFilter, setContactFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [campaignFilter, setCampaignFilter] = useState('');
  const [unassignedFilter, setUnassignedFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const {
    searchInput,
    setSearchInput,
    debouncedQuery: debouncedSearch,
    clearSearch,
  } = useDebouncedSearch(350, () => setPage(1));

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const [coRes, ctRes, campRes] = await Promise.all([
          listCompanies({ page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' }),
          listContacts({ page: 1, pageSize: 100, sortBy: 'firstName', sortOrder: 'asc' }),
          listCampaignMetadata().catch(() => []),
        ]);
        if (!ignore) {
          setCompanies(coRes.items);
          setContacts(ctRes.items);
          setCampaigns(campRes);
        }
      } catch {
        // Dropdown lookups degrade gracefully without blocking lead list.
      }

      if (user?.role === ROLES.ADMIN) {
        try {
          const users = await listActiveAssignableUsers();
          if (!ignore) {
            setAssignableUsers(users);
          }
        } catch {
          // Ignore optional lookup errors.
        }
      } else if (user?.role === ROLES.SALES_MANAGER && user?.id) {
        try {
          const salesAnalytics = await getSalesAnalytics().catch(() => null);
          const seen = new Set([String(user.id)]);
          const teamUsers = [
            { id: user.id, name: `${user.name || user.email} (Me)` },
          ];
          for (const rep of salesAnalytics?.repPerformance || []) {
            const repId = String(rep.userId);
            if (!seen.has(repId)) {
              seen.add(repId);
              teamUsers.push({ id: repId, name: rep.name });
            }
          }
          if (!ignore) {
            setAssignableUsers(teamUsers);
          }
        } catch {
          // Ignore optional lookup errors.
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [user?.role, user?.id, user?.name, user?.email]);

  const companyNameMap = useMemo(
    () => new Map(companies.map((c) => [c.id, c.name])),
    [companies]
  );
  const contactMap = useMemo(
    () => new Map(contacts.map((c) => [c.id, formatContactName(c)])),
    [contacts]
  );
  const campaignNameMap = useMemo(
    () => new Map(campaigns.map((c) => [c.id, c.name])),
    [campaigns]
  );
  const userNameMap = useMemo(() => {
    const map = new Map(assignableUsers.map((u) => [u.id, u.name]));
    if (user?.id) {
      map.set(user.id, user.name);
    }
    return map;
  }, [assignableUsers, user?.id, user?.name]);

  const filteredContactsForSelect = useMemo(() => {
    if (!companyFilter) return contacts;
    return contacts.filter((c) => c.companyId === companyFilter);
  }, [contacts, companyFilter]);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const query = buildLeadListQuery(
        {
          page,
          pageSize: 20,
          sortBy,
          sortOrder,
          q: debouncedSearch,
          status: statusFilter,
          companyId: companyFilter,
          contactId: contactFilter,
          source: sourceFilter,
          campaignId: campaignFilter,
          unassigned: unassignedFilter,
          assignedTo: assignedToFilter,
        },
        user?.role
      );
      return await listLeads(query);
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortOrder,
    debouncedSearch,
    statusFilter,
    companyFilter,
    contactFilter,
    sourceFilter,
    campaignFilter,
    canFilterPool,
    unassignedFilter,
    assignedToFilter,
    user?.role,
    reloadTick,
  ]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const result = await loadLeads();
        if (!ignore) {
          setItems(result.items);
          setPagination(result.pagination);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(err.message || 'Failed to load leads.');
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [loadLeads]);

  function resetPageAndSet(setter) {
    return (value) => {
      setPage(1);
      setter(value);
    };
  }

  function handleResetFilters() {
    clearSearch();
    setStatusFilter('');
    setCompanyFilter('');
    setContactFilter('');
    setSourceFilter('');
    setCampaignFilter('');
    setUnassignedFilter('');
    setAssignedToFilter('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  }

  const secondaryActiveCount = [
    companyFilter,
    contactFilter,
    sourceFilter,
    campaignFilter,
    canFilterPool ? unassignedFilter : '',
    canFilterPool ? assignedToFilter : '',
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      statusFilter ||
      secondaryActiveCount > 0 ||
      sortBy !== 'createdAt' ||
      sortOrder !== 'desc'
  );

  async function handleCreate(payload) {
    await createLead(payload);
    setShowCreateModal(false);
    setPage(1);
    setReloadTick((t) => t + 1);
  }

  const secondaryFilters = (
    <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
      <select
        aria-label="Filter by company"
        value={companyFilter}
        onChange={(e) => {
          setPage(1);
          setCompanyFilter(e.target.value);
          setContactFilter('');
        }}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All accessible companies</option>
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by contact"
        value={contactFilter}
        onChange={(e) => resetPageAndSet(setContactFilter)(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All contacts</option>
        {filteredContactsForSelect.map((c) => (
          <option key={c.id} value={c.id}>
            {formatContactName(c)}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by source"
        value={sourceFilter}
        onChange={(e) => resetPageAndSet(setSourceFilter)(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All sources</option>
        {LEAD_SOURCES.map((src) => (
          <option key={src} value={src}>
            {src}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by campaign"
        value={campaignFilter}
        onChange={(e) => resetPageAndSet(setCampaignFilter)(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        <option value="">All campaigns</option>
        {campaigns.map((camp) => (
          <option key={camp.id} value={camp.id}>
            {camp.name}
          </option>
        ))}
      </select>

      {canFilterPool && (
        <select
          aria-label="Filter by assignment pool"
          value={unassignedFilter}
          onChange={(e) => {
            const val = e.target.value;
            setPage(1);
            setUnassignedFilter(val);
            if (val === 'true') {
              setAssignedToFilter('');
            }
          }}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        >
          <option value="">All assignments</option>
          <option value="true">Unassigned pool only</option>
          <option value="false">Assigned only</option>
        </select>
      )}

      {canFilterPool && (
        <select
          aria-label="Filter by assignee"
          value={assignedToFilter}
          disabled={unassignedFilter === 'true'}
          onChange={(e) => resetPageAndSet(setAssignedToFilter)(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        >
          <option value="">Any assignee</option>
          {assignableUsers.length > 0 ? (
            assignableUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))
          ) : (
            user?.id && <option value={user.id}>Assigned to me ({user.name})</option>
          )}
        </select>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Leads</h1>
          <p className="mt-1 text-sm text-slate-600">
            Sales opportunities, assignments, pipeline stages, and follow-up notes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          New lead
        </button>
      </div>

      <ListToolbar
        toolbarLabel="Lead filters"
        secondaryFilters={secondaryFilters}
        secondaryActiveCount={secondaryActiveCount}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      >
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5">
          <div className="col-span-2">
            <label htmlFor="lead-search" className="sr-only">
              Search leads
            </label>
            <input
              id="lead-search"
              type="search"
              aria-label="Search leads by title"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search lead title..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => resetPageAndSet(setStatusFilter)(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort leads by"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(':');
              setPage(1);
              setSortBy(field);
              setSortOrder(order);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {LEAD_SORT_OPTIONS.map((option) => (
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
          <div className="p-8 text-center text-sm text-slate-500">Loading leads...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No leads match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Company & Contact</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3">Source / Campaign</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {items.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        to={`/app/leads/${lead.id}`}
                        className="text-indigo-700 hover:underline"
                      >
                        {lead.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_BADGE_STYLES[lead.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {lead.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>
                        <Link
                          to={`/app/companies/${lead.companyId}`}
                          className="text-indigo-600 hover:underline"
                        >
                          {companyNameMap.get(lead.companyId) || lead.companyId}
                        </Link>
                      </div>
                      {lead.contactId && (
                        <div className="text-xs">
                          <Link
                            to={`/app/contacts/${lead.contactId}`}
                            className="text-slate-600 hover:underline"
                          >
                            {contactMap.get(lead.contactId) || lead.contactId}
                          </Link>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {lead.assignedTo
                        ? userNameMap.get(lead.assignedTo) || lead.assignedTo.slice(-6)
                        : 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatLeadValue(lead.estimatedValue, lead.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{lead.source || '—'}</div>
                      {lead.campaignId && (
                        <div className="mt-0.5 font-medium text-indigo-700">
                          {campaignNameMap.get(lead.campaignId) || lead.campaignId}
                        </div>
                      )}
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
        <LeadFormModal
          title="New lead"
          submitLabel="Create lead"
          companies={companies}
          assignableUsers={assignableUsers}
          isCreate
          onSubmit={handleCreate}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}
