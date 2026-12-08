import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PaginationBar } from '../../components/PaginationBar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  deleteCampaign,
  getCampaignById,
  getCampaignReport,
  listCampaignMembers,
} from '../../services/campaignsApi.js';
import { formatDateTime } from '../companies/companyUtils.js';
import { LEAD_STATUSES } from '../leads/leadUtils.js';
import { CampaignFormModal } from './CampaignFormModal.jsx';
import {
  canManageCampaigns,
  formatCampaignDate,
  formatTargetMetricLabel,
  getCampaignStatusBadgeClass,
} from './campaignUtils.js';

function AudienceCriteriaSummary({ criteria }) {
  const entries = [];
  if (criteria?.industry) entries.push({ label: 'Industry', value: criteria.industry });
  if (criteria?.companySize) entries.push({ label: 'Company size', value: criteria.companySize });
  if (criteria?.location) entries.push({ label: 'Location', value: criteria.location });
  if (
    criteria?.minIntentScore !== undefined &&
    criteria?.minIntentScore !== null
  ) {
    entries.push({
      label: 'Min intent score',
      value: `${criteria.minIntentScore} / 80`,
    });
  }

  if (entries.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        All active companies (no narrowing criteria set).
      </p>
    );
  }

  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {entries.map((entry) => (
        <div
          key={entry.label}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
        >
          <dt className="text-xs font-medium text-slate-500">{entry.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900">
            {entry.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CampaignDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = canManageCampaigns(user?.role);

  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');

  const [members, setMembers] = useState([]);
  const [membersPagination, setMembersPagination] = useState(null);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState('');
  const [activeOnly, setActiveOnly] = useState('false');
  const [memberSortOrder, setMemberSortOrder] = useState('desc');
  const [memberPage, setMemberPage] = useState(1);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadCampaign = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const loaded = await getCampaignById(id);
      setCampaign(loaded);
    } catch (err) {
      setError(err?.message || 'Failed to load campaign.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadReport = useCallback(async () => {
    if (!canManage) return;
    setReportLoading(true);
    setReportError('');
    try {
      const data = await getCampaignReport(id);
      setReport(data);
    } catch (err) {
      setReportError(err?.message || 'Failed to load campaign report.');
    } finally {
      setReportLoading(false);
    }
  }, [id, canManage]);

  const loadMembers = useCallback(async () => {
    if (!canManage) return;
    setMembersLoading(true);
    setMembersError('');
    try {
      const payload = await listCampaignMembers(id, {
        page: memberPage,
        pageSize: 10,
        activeOnly,
        sortOrder: memberSortOrder,
      });
      setMembers(payload.data?.items || []);
      setMembersPagination(payload.meta?.pagination || null);
    } catch (err) {
      setMembersError(err?.message || 'Failed to load campaign membership history.');
    } finally {
      setMembersLoading(false);
    }
  }, [id, canManage, memberPage, activeOnly, memberSortOrder]);

  useEffect(() => {
    loadCampaign();
  }, [loadCampaign]);

  useEffect(() => {
    if (canManage) {
      loadReport();
    }
  }, [canManage, loadReport]);

  useEffect(() => {
    if (canManage) {
      loadMembers();
    }
  }, [canManage, loadMembers]);

  async function handleSaved() {
    await Promise.all([loadCampaign(), loadReport(), loadMembers()]);
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteCampaign(id);
      navigate('/app/campaigns', { replace: true });
    } catch (err) {
      setDeleteError(
        err?.message ||
          'Unable to delete campaign. Only Draft campaigns without attributed leads can be deleted.'
      );
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
        Loading campaign...
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="space-y-4">
        <Link
          to="/app/campaigns"
          className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-800"
        >
          &larr; Back to campaigns
        </Link>
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error || 'Campaign not found.'}
        </div>
      </div>
    );
  }

  const isDraft = campaign.status === 'Draft';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/app/campaigns"
            className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-800"
          >
            &larr; Back to campaigns
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {campaign.name}
            </h1>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getCampaignStatusBadgeClass(
                campaign.status
              )}`}
            >
              {campaign.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Schedule: {formatCampaignDate(campaign.startAt)} &ndash;{' '}
            {formatCampaignDate(campaign.endAt)}
          </p>
        </div>

        {canManage && (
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
              disabled={!isDraft}
              title={
                isDraft
                  ? 'Delete Draft campaign'
                  : 'Only Draft campaigns without attributed leads can be deleted'
              }
              onClick={() => {
                setDeleteError('');
                setDeleteConfirmOpen(true);
              }}
              className="rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 shadow-sm hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        )}
      </div>

      {!canManage && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Sales roles have metadata-only access to campaigns (name, status, and schedule).
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Campaign overview
        </h2>

        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {campaign.status}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Start Date
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {formatCampaignDate(campaign.startAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              End Date
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {formatCampaignDate(campaign.endAt)}
            </dd>
          </div>

          {canManage && (
            <>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Target Goal
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {formatTargetMetricLabel(campaign.targetMetric)}:{' '}
                  {campaign.targetValue}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Target Reached
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {campaign.targetReachedAt
                    ? formatDateTime(campaign.targetReachedAt)
                    : 'Not reached yet'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Created
                </dt>
                <dd className="mt-1 text-sm text-slate-700">
                  {formatDateTime(campaign.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Updated
                </dt>
                <dd className="mt-1 text-sm text-slate-700">
                  {formatDateTime(campaign.updatedAt)}
                </dd>
              </div>
            </>
          )}
        </dl>

        {canManage && campaign.description && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Description
            </h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
              {campaign.description}
            </p>
          </div>
        )}

        {canManage && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="mb-2.5 text-xs font-medium uppercase tracking-wide text-slate-500">
              Audience criteria
            </h3>
            <AudienceCriteriaSummary criteria={campaign.audienceCriteria} />
          </div>
        )}
      </div>

      {canManage && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Campaign report
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Attribution, conversions, and dynamic audience counts.
              </p>
            </div>
            {report?.targetReached && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                Target reached
              </span>
            )}
          </div>

          {reportLoading ? (
            <p className="mt-4 text-sm text-slate-500">Loading report...</p>
          ) : reportError ? (
            <p className="mt-4 text-sm text-rose-600">{reportError}</p>
          ) : report ? (
            <div className="mt-4 space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Enquiries</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {report.enquiriesCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Conversions</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {report.conversionsCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Conversion Rate
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {report.conversionRate ?? 0}%
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Active Members
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {report.activeMemberCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Historical Members
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {report.historicalMembershipCount ?? 0}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Attributed leads by status
                </h3>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {LEAD_STATUSES.map((status) => (
                    <div
                      key={status}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-center"
                    >
                      <p className="text-xs text-slate-500">{status}</p>
                      <p className="mt-0.5 text-base font-semibold text-slate-900">
                        {report.attributedLeadsByStatus?.[status] ?? 0}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {canManage && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Membership history
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Preserves historical campaign membership even when companies leave the audience.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter membership status"
                value={activeOnly}
                onChange={(e) => {
                  setMemberPage(1);
                  setActiveOnly(e.target.value);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
              >
                <option value="false">All history</option>
                <option value="true">Active members only</option>
              </select>
              <select
                aria-label="Sort membership history"
                value={memberSortOrder}
                onChange={(e) => {
                  setMemberPage(1);
                  setMemberSortOrder(e.target.value);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
              >
                <option value="desc">Newest joined first</option>
                <option value="asc">Oldest joined first</option>
              </select>
            </div>
          </div>

          {membersError ? (
            <p className="px-6 py-4 text-sm text-rose-600">{membersError}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Company</th>
                    <th className="px-6 py-3">Membership</th>
                    <th className="px-6 py-3">Joined At</th>
                    <th className="px-6 py-3">Left At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {membersLoading ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-6 py-8 text-center text-sm text-slate-500"
                      >
                        Loading membership history...
                      </td>
                    </tr>
                  ) : members.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-6 py-8 text-center text-sm text-slate-500"
                      >
                        No campaign members recorded yet.
                      </td>
                    </tr>
                  ) : (
                    members.map((member) => (
                      <tr key={member.id} className="hover:bg-slate-50/80">
                        <td className="px-6 py-3.5 font-medium text-slate-900">
                          {member.companyId && !member.isCompanyPurged ? (
                            <Link
                              to={`/app/companies/${member.companyId}`}
                              className="text-indigo-700 hover:underline"
                            >
                              {member.companyNameSnapshot}
                            </Link>
                          ) : (
                            <span className="inline-flex items-center gap-2 text-slate-700">
                              <span>{member.companyNameSnapshot}</span>
                              {member.isCompanyPurged && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                                  Purged
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              member.isActiveMember
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {member.isActiveMember ? 'Active' : 'Left'}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-slate-600">
                          {formatDateTime(member.joinedAt)}
                        </td>
                        <td className="px-6 py-3.5 text-slate-600">
                          {member.leftAt ? formatDateTime(member.leftAt) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar
            pagination={membersPagination}
            onPageChange={setMemberPage}
          />
        </div>
      )}

      {canManage && (
        <CampaignFormModal
          isOpen={editOpen}
          mode="edit"
          initialCampaign={campaign}
          onClose={() => setEditOpen(false)}
          onSaved={handleSaved}
        />
      )}

      {canManage && deleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-campaign-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="delete-campaign-title"
              className="text-lg font-semibold text-slate-900"
            >
              Delete campaign?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-slate-900">
                {campaign.name}
              </span>
              ? Only Draft campaigns without attributed leads can be deleted.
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
                {deleting ? 'Deleting...' : 'Delete campaign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
