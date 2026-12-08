import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ListToolbar } from '../../components/ListToolbar.jsx';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebouncedSearch } from '../../hooks/useDebouncedValue.js';
import { listCompanies } from '../../services/companiesApi.js';
import { createContact, listContacts } from '../../services/contactsApi.js';
import { ContactFormModal } from './ContactFormModal.jsx';
import {
  buildContactListQuery,
  canWriteContacts,
  CONTACT_SORT_OPTIONS,
  formatContactName,
} from './contactUtils.js';

export function ContactsListPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canWrite = canWriteContacts(user?.role);

  const urlCompanyId = searchParams.get('companyId') || '';
  const [companyIdFilter, setCompanyIdFilter] = useState(urlCompanyId);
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
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await listCompanies({ page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' });
        if (!ignore) {
          setCompanies(res.items);
        }
      } catch {
        // Company dropdown fallback stays empty; contact list handles its own errors.
      }
    })();
    return () => {
      ignore = true;
    };
  }, []);

  const companyNameMap = useMemo(
    () => new Map(companies.map((c) => [c.id, c.name])),
    [companies]
  );

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const query = buildContactListQuery({
        page,
        pageSize: 20,
        sortBy,
        sortOrder,
        q: debouncedSearch,
        companyId: companyIdFilter,
      });
      return await listContacts(query);
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortOrder, debouncedSearch, companyIdFilter, reloadTick]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const result = await loadContacts();
        if (!ignore) {
          setItems(result.items);
          setPagination(result.pagination);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(err.message || 'Failed to load contacts.');
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [loadContacts]);

  useEffect(() => {
    if (urlCompanyId !== companyIdFilter) {
      setCompanyIdFilter(urlCompanyId);
      setPage(1);
    }
  }, [urlCompanyId, companyIdFilter]);

  function handleCompanyFilterChange(nextCompanyId) {
    setPage(1);
    setCompanyIdFilter(nextCompanyId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextCompanyId) {
        next.set('companyId', nextCompanyId);
      } else {
        next.delete('companyId');
      }
      return next;
    });
  }

  function handleResetFilters() {
    clearSearch();
    setSortBy('createdAt');
    setSortOrder('desc');
    handleCompanyFilterChange('');
  }

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      companyIdFilter ||
      sortBy !== 'createdAt' ||
      sortOrder !== 'desc'
  );

  async function handleCreate(payload) {
    await createContact(payload);
    setShowCreateModal(false);
    setPage(1);
    setReloadTick((t) => t + 1);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Contacts</h1>
          <p className="mt-1 text-sm text-slate-600">
            People associated with active companies in your accessible scope.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            New contact
          </button>
        )}
      </div>

      <ListToolbar
        toolbarLabel="Contact filters"
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-2.5">
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor="contact-search" className="sr-only">
              Search contacts
            </label>
            <input
              id="contact-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, or job title..."
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <select
            aria-label="Filter by company"
            value={companyIdFilter}
            onChange={(e) => handleCompanyFilterChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="">All accessible companies</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort contacts by"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(':');
              setPage(1);
              setSortBy(field);
              setSortOrder(order);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {CONTACT_SORT_OPTIONS.map((option) => (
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
          <div className="p-8 text-center text-sm text-slate-500">Loading contacts...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No contacts match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Job title</th>
                  <th className="px-4 py-3">Company</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {items.map((contact) => {
                  const companyLabel =
                    contact.companyIntent?.name ||
                    companyNameMap.get(contact.companyId) ||
                    contact.companyId;
                  return (
                    <tr key={contact.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <Link
                          to={`/app/contacts/${contact.id}`}
                          className="text-indigo-700 hover:underline"
                        >
                          {formatContactName(contact)}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{contact.email || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{contact.phone || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{contact.jobTitle || '—'}</td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/app/companies/${contact.companyId}`}
                          className="text-indigo-600 hover:underline"
                        >
                          {companyLabel}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </div>

      {showCreateModal && (
        <ContactFormModal
          title="New contact"
          submitLabel="Create contact"
          companies={companies}
          defaultCompanyId={companyIdFilter}
          isCreate
          onSubmit={handleCreate}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}
