import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { IntentBadge } from '../../components/IntentBadge.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  ACTIVITY_EVENT_LABELS,
  canViewActivities,
  listActivities,
} from '../../services/activitiesApi.js';
import { getSalesAnalytics } from '../../services/analyticsApi.js';
import {
  archiveCompany,
  assignCompanyOwner,
  getCompanyById,
  restoreCompany,
  updateCompany,
} from '../../services/companiesApi.js';
import { listActiveAssignableUsers } from '../../services/leadsApi.js';
import { ROLES } from '../../utils/navigation.js';
import { CompanyFormModal } from './CompanyFormModal.jsx';
import {
  canArchiveOrRestoreCompany,
  canAssignCompanyOwner,
  canWriteCompanies,
  formatDateTime,
  formatInrAmount,
} from './companyUtils.js';

export function CompanyDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const includeArchived = searchParams.get('includeArchived') === 'true';
  const canWrite = canWriteCompanies(user?.role);
  const canArchiveRestore = canArchiveOrRestoreCompany(user?.role);
  const canAssignOwner = canAssignCompanyOwner(user?.role);
  const canReadTimeline = canViewActivities(user?.role);

  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [showEditModal, setShowEditModal] = useState(false);
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const [lifecyclePending, setLifecyclePending] = useState(false);
  const [assignableOwners, setAssignableOwners] = useState([]);
  const [selectedOwnerId, setSelectedOwnerId] = useState('');
  const [ownerPending, setOwnerPending] = useState(false);
  const [ownerSuccess, setOwnerSuccess] = useState('');
  const [ownerError, setOwnerError] = useState('');
  const [activities, setActivities] = useState([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activitiesError, setActivitiesError] = useState('');

  const loadCompany = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const doc = await getCompanyById(id, { includeArchived });
      return doc;
    } finally {
      setLoading(false);
    }
  }, [id, includeArchived]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const doc = await loadCompany();
        if (!ignore) {
          setCompany(doc);
          setSelectedOwnerId(doc?.ownerId || '');
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(err.message || 'Company could not be loaded.');
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [loadCompany]);

  useEffect(() => {
    if (!company || company.archivedAt || !canReadTimeline) {
      setActivities([]);
      setActivitiesError('');
      return undefined;
    }

    let ignore = false;
    setActivitiesLoading(true);
    setActivitiesError('');
    listActivities({ companyId: company.id, page: 1, pageSize: 25 })
      .then((res) => {
        if (!ignore) {
          setActivities(res.items);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setActivitiesError(err?.message || 'Unable to load visitor activity timeline.');
        }
      })
      .finally(() => {
        if (!ignore) {
          setActivitiesLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [company?.id, company?.archivedAt, canReadTimeline]);

  useEffect(() => {
    if (!canAssignOwner || !user?.role) {
      setAssignableOwners([]);
      return undefined;
    }

    let ignore = false;
    (async () => {
      try {
        if (user.role === ROLES.ADMIN) {
          const users = await listActiveAssignableUsers();
          if (!ignore) {
            setAssignableOwners(users);
          }
        } else if (user.role === ROLES.SALES_MANAGER) {
          const salesAnalytics = await getSalesAnalytics().catch(() => null);
          const seen = new Set();
          const candidates = [
            { id: user.id, name: user.name, role: ROLES.SALES_MANAGER },
          ];
          seen.add(String(user.id));
          for (const rep of salesAnalytics?.repPerformance || []) {
            const repId = String(rep.userId);
            if (!seen.has(repId)) {
              seen.add(repId);
              candidates.push({
                id: repId,
                name: rep.name,
                role: rep.role || ROLES.SALES_REP,
              });
            }
          }
          if (!ignore) {
            setAssignableOwners(candidates);
          }
        }
      } catch {
        // Non-blocking lookup fallback
      }
    })();

    return () => {
      ignore = true;
    };
  }, [canAssignOwner, user?.id, user?.name, user?.role]);

  const ownerDisplay = useMemo(() => {
    if (!company?.ownerId) return 'Unassigned';
    if (user?.id && String(company.ownerId) === String(user.id)) {
      return `${user.name} (${user.role})`;
    }
    const matched = assignableOwners.find(
      (candidate) => String(candidate.id) === String(company.ownerId)
    );
    return matched ? `${matched.name} (${matched.role})` : company.ownerId;
  }, [company?.ownerId, assignableOwners, user?.id, user?.name, user?.role]);

  async function handleAssignOwner(event) {
    event.preventDefault();
    if (!company || ownerPending || company.archivedAt) return;
    setOwnerError('');
    setOwnerSuccess('');
    setOwnerPending(true);
    try {
      const updated = await assignCompanyOwner(company.id, selectedOwnerId || null);
      setCompany(updated);
      setSelectedOwnerId(updated.ownerId || '');
      setOwnerSuccess(
        updated.ownerId
          ? 'Company ownership updated.'
          : 'Company is now unassigned.'
      );
    } catch (err) {
      setOwnerError(err?.message || 'Unable to assign company owner.');
    } finally {
      setOwnerPending(false);
    }
  }

  async function handleUpdate(payload) {
    const updated = await updateCompany(id, payload);
    setCompany(updated);
    setShowEditModal(false);
  }

  async function handleArchive() {
    setActionError('');
    setLifecyclePending(true);
    try {
      await archiveCompany(id);
      setConfirmingArchive(false);
      setSearchParams({ includeArchived: 'true' }, { replace: true });
      const refreshed = await getCompanyById(id, { includeArchived: true });
      setCompany(refreshed);
    } catch (err) {
      setActionError(err.message || 'Failed to archive company.');
    } finally {
      setLifecyclePending(false);
    }
  }

  async function handleRestore() {
    setActionError('');
    setLifecyclePending(true);
    try {
      const restored = await restoreCompany(id);
      setSearchParams({}, { replace: true });
      setCompany(restored);
    } catch (err) {
      setActionError(err.message || 'Failed to restore company.');
    } finally {
      setLifecyclePending(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading company...</div>;
  }

  if (errorMessage || !company) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <p className="text-sm text-rose-700">{errorMessage || 'Company not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/app/companies')}
          className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to companies
        </button>
      </div>
    );
  }

  const isArchived = Boolean(company.archivedAt);
  const breakdown = company.intentBreakdown || {};

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/companies" className="text-xs font-medium text-indigo-600 hover:underline">
            ← Back to companies
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{company.name}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isArchived
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {isArchived ? 'Archived' : 'Active'}
            </span>
            <IntentBadge score={company.intentScore} tier={company.intentTier} />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isArchived && (
            <Link
              to={`/app/contacts?companyId=${company.id}`}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              View contacts
            </Link>
          )}
          {!isArchived && canWrite && (
            <button
              type="button"
              onClick={() => setShowEditModal(true)}
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Edit company
            </button>
          )}
          {!isArchived && canArchiveRestore && (
            <button
              type="button"
              onClick={() => setConfirmingArchive(true)}
              className="rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
            >
              Archive
            </button>
          )}
          {isArchived && canArchiveRestore && (
            <button
              type="button"
              onClick={handleRestore}
              disabled={lifecyclePending}
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {lifecyclePending ? 'Restoring...' : 'Restore company'}
            </button>
          )}
        </div>
      </div>

      {isArchived && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <p className="font-semibold">This company is archived (soft-deleted).</p>
          <p className="mt-1">
            Associated contacts, leads, tasks, and activities are hidden from normal CRM views.
            Archived on {formatDateTime(company.archivedAt)}. Retention purge-eligible date:{' '}
            <span className="font-semibold">{formatDateTime(company.purgeEligibleAt)}</span>.
          </p>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {actionError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">Company Profile</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Domain</dt>
              <dd className="mt-0.5 text-slate-900">{company.domain || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Industry</dt>
              <dd className="mt-0.5 text-slate-900">{company.industry || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Website</dt>
              <dd className="mt-0.5 text-slate-900">{company.website || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Location</dt>
              <dd className="mt-0.5 text-slate-900">{company.location || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Employees / Derived Size</dt>
              <dd className="mt-0.5 text-slate-900">
                {company.employeeCount ?? '—'}{' '}
                {company.companySize ? `(${company.companySize})` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Annual Revenue (INR)</dt>
              <dd className="mt-0.5 text-slate-900">
                {formatInrAmount(company.annualRevenue)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Account Status</dt>
              <dd className="mt-0.5 text-slate-900">{company.accountStatus}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Current Owner</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{ownerDisplay}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Intent Breakdown</h2>
          <p className="mt-1 text-xs text-slate-500">
            Score {company.intentScore} / 80 ({company.intentTier})
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            <li className="flex justify-between">
              <span className="text-slate-600">Homepage visit (+5)</span>
              <span className="font-semibold">{breakdown.homepageVisit ? 'Yes' : 'No'}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-600">Product page (+10)</span>
              <span className="font-semibold">{breakdown.productPageVisit ? 'Yes' : 'No'}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-600">Pricing page (+20)</span>
              <span className="font-semibold">{breakdown.pricingPageVisit ? 'Yes' : 'No'}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-600">Brochure download (+15)</span>
              <span className="font-semibold">{breakdown.brochureDownload ? 'Yes' : 'No'}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-600">Contact form (+30)</span>
              <span className="font-semibold">
                {breakdown.contactFormSubmission ? 'Yes' : 'No'}
              </span>
            </li>
            <li className="flex justify-between border-t border-slate-100 pt-2">
              <span className="text-slate-600">Repeat visits (display only)</span>
              <span className="font-semibold">{breakdown.repeatVisit ?? 0}</span>
            </li>
          </ul>
        </section>
      </div>

      {!isArchived && canAssignOwner && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Owner Assignment</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Current owner: <span className="font-medium text-slate-800">{ownerDisplay}</span>
              </p>
            </div>
          </div>

          {ownerSuccess && (
            <div
              role="status"
              className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
            >
              {ownerSuccess}
            </div>
          )}

          {ownerError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {ownerError}
            </div>
          )}

          <form
            onSubmit={handleAssignOwner}
            className="mt-4 flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[240px] flex-1">
              <label
                htmlFor="company-owner-select"
                className="block text-xs font-medium text-slate-600"
              >
                Assign owner
              </label>
              <select
                id="company-owner-select"
                value={selectedOwnerId}
                onChange={(e) => {
                  setSelectedOwnerId(e.target.value);
                  setOwnerError('');
                  setOwnerSuccess('');
                }}
                disabled={ownerPending}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Unassigned</option>
                {assignableOwners.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} ({candidate.role})
                  </option>
                ))}
                {company.ownerId &&
                  !assignableOwners.some(
                    (c) => String(c.id) === String(company.ownerId)
                  ) && <option value={company.ownerId}>{ownerDisplay}</option>}
              </select>
            </div>
            <button
              type="submit"
              disabled={ownerPending}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {ownerPending ? 'Saving...' : 'Save owner'}
            </button>
          </form>
        </section>
      )}

      {!isArchived && canReadTimeline && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Visitor Activity Timeline</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Recent website interactions associated with contacts at this company.
              </p>
            </div>
          </div>

          {activitiesLoading ? (
            <p className="mt-4 text-sm text-slate-500">Loading visitor activities...</p>
          ) : activitiesError ? (
            <p className="mt-4 text-sm text-rose-700" role="alert">
              {activitiesError}
            </p>
          ) : activities.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No tracked visitor activities recorded for this company yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {activities.map((activity) => (
                <li
                  key={activity.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {ACTIVITY_EVENT_LABELS[activity.eventType] || activity.eventType}
                      {activity.page && (
                        <span className="ml-2 font-mono text-xs font-normal text-slate-500">
                          {activity.page}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Visitor <span className="font-mono">{activity.visitorId}</span> ·{' '}
                      {formatDateTime(activity.occurredAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        activity.scoreApplied
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {activity.scoreApplied ? `+${activity.scorePoints} pts` : '0 pts'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {confirmingArchive && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-confirm-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 id="archive-confirm-title" className="text-lg font-bold text-slate-900">
              Archive {company.name}?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Archiving hides this company and its associated contacts, leads, tasks, and
              activities from active CRM views. You can restore it within the 30-day retention
              window; permanent data deletion does not happen immediately.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmingArchive(false)}
                disabled={lifecyclePending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleArchive}
                disabled={lifecyclePending}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {lifecyclePending ? 'Archiving...' : 'Confirm archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditModal && (
        <CompanyFormModal
          title="Edit company"
          submitLabel="Save changes"
          initialValues={company}
          onSubmit={handleUpdate}
          onClose={() => setShowEditModal(false)}
        />
      )}
    </div>
  );
}
