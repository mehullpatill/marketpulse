import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { getCompanyById } from '../../services/companiesApi.js';
import { getContactById } from '../../services/contactsApi.js';
import {
  addLeadNote,
  assignLead,
  getLeadById,
  listActiveAssignableUsers,
  listCampaignMetadata,
  updateLead,
} from '../../services/leadsApi.js';
import { ROLES } from '../../utils/navigation.js';
import { formatDateTime } from '../companies/companyUtils.js';
import { formatContactName } from '../contacts/contactUtils.js';
import { LeadFormModal } from './LeadFormModal.jsx';
import {
  canAssignLeads,
  formatLeadValue,
  isFinalLeadStatus,
} from './leadUtils.js';

export function LeadDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canAssign = canAssignLeads(user?.role);

  const [lead, setLead] = useState(null);
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [selectedAssignee, setSelectedAssignee] = useState('');
  const [assignPending, setAssignPending] = useState(false);
  const [assignError, setAssignError] = useState('');

  const [noteBody, setNoteBody] = useState('');
  const [notePending, setNotePending] = useState(false);
  const [noteError, setNoteError] = useState('');

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showEditModal, setShowEditModal] = useState(false);

  const loadLead = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const doc = await getLeadById(id);
      setLead(doc);
      setSelectedAssignee(doc.assignedTo || '');

      const [companyRes, contactRes, campaignsRes] = await Promise.all([
        getCompanyById(doc.companyId).catch(() => null),
        doc.contactId ? getContactById(doc.contactId).catch(() => null) : null,
        doc.campaignId ? listCampaignMetadata().catch(() => []) : [],
      ]);

      setCompanyName(companyRes?.name || doc.companyId);
      setContactName(contactRes ? formatContactName(contactRes) : '');
      if (doc.campaignId) {
        const matchedCamp = campaignsRes.find((c) => c.id === doc.campaignId);
        setCampaignName(matchedCamp?.name || doc.campaignId);
      } else {
        setCampaignName('');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Lead could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadLead();
  }, [loadLead]);

  useEffect(() => {
    if (user?.role !== ROLES.ADMIN) {
      return;
    }
    let ignore = false;
    (async () => {
      try {
        const users = await listActiveAssignableUsers();
        if (!ignore) {
          setAssignableUsers(users);
        }
      } catch {
        // Non-blocking lookup.
      }
    })();
    return () => {
      ignore = true;
    };
  }, [user?.role]);

  async function handleUpdate(payload) {
    const updated = await updateLead(id, payload);
    setLead(updated);
    setShowEditModal(false);
    if (updated.contactId) {
      const ct = await getContactById(updated.contactId).catch(() => null);
      setContactName(ct ? formatContactName(ct) : updated.contactId);
    } else {
      setContactName('');
    }
  }

  async function handleAssignSubmit(event) {
    event.preventDefault();
    setAssignError('');
    setAssignPending(true);
    try {
      const updated = await assignLead(id, selectedAssignee || null);
      setLead(updated);
      setSelectedAssignee(updated.assignedTo || '');
    } catch (err) {
      setAssignError(err.message || 'Could not update assignment.');
    } finally {
      setAssignPending(false);
    }
  }

  async function handleAddNote(event) {
    event.preventDefault();
    setNoteError('');
    const trimmed = noteBody.trim();
    if (!trimmed) {
      setNoteError('Please enter a note before submitting.');
      return;
    }

    setNotePending(true);
    try {
      const newNote = await addLeadNote(id, trimmed);
      setLead((prev) => ({
        ...prev,
        notes: [
          ...(prev.notes || []),
          {
            ...newNote,
            authorName: user?.name || newNote.authorId,
          },
        ],
      }));
      setNoteBody('');
    } catch (err) {
      setNoteError(err.message || 'Could not add note.');
    } finally {
      setNotePending(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading lead...</div>;
  }

  if (errorMessage || !lead) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <p className="text-sm text-rose-700">{errorMessage || 'Lead not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/app/leads')}
          className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to leads
        </button>
      </div>
    );
  }

  const assignedDisplay = lead.assignedTo
    ? assignableUsers.find((u) => u.id === lead.assignedTo)?.name ||
      (lead.assignedTo === user?.id ? user.name : lead.assignedTo)
    : 'Unassigned';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/leads" className="text-xs font-medium text-indigo-600 hover:underline">
            ← Back to leads
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{lead.title}</h1>
            <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-xs font-semibold text-indigo-700">
              {lead.status}
              {isFinalLeadStatus(lead.status) ? ' (Final)' : ''}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowEditModal(true)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Edit lead
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">Lead Details</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Company</dt>
              <dd className="mt-0.5">
                <Link
                  to={`/app/companies/${lead.companyId}`}
                  className="font-medium text-indigo-600 hover:underline"
                >
                  {companyName}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Contact</dt>
              <dd className="mt-0.5">
                {lead.contactId ? (
                  <Link
                    to={`/app/contacts/${lead.contactId}`}
                    className="font-medium text-indigo-600 hover:underline"
                  >
                    {contactName || lead.contactId}
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Estimated Value</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {formatLeadValue(lead.estimatedValue, lead.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Expected Close Date</dt>
              <dd className="mt-0.5 text-slate-900">
                {formatDateTime(lead.expectedCloseDate)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Source</dt>
              <dd className="mt-0.5 text-slate-900">{lead.source || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Campaign Attribution</dt>
              <dd className="mt-0.5 text-slate-900">{campaignName || 'None'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Assignee</dt>
              <dd className="mt-0.5 text-slate-900">{assignedDisplay}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Created By</dt>
              <dd className="mt-0.5 text-slate-700">
                {lead.createdBy ? lead.createdBy : 'Website form (Public)'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Created / Updated</dt>
              <dd className="mt-0.5 text-slate-700">
                {formatDateTime(lead.createdAt)} / {formatDateTime(lead.updatedAt)}
              </dd>
            </div>
            {lead.convertedAt && (
              <div>
                <dt className="text-xs font-medium text-slate-500">Converted At</dt>
                <dd className="mt-0.5 text-emerald-700">
                  {formatDateTime(lead.convertedAt)}
                </dd>
              </div>
            )}
          </dl>
        </section>

        {canAssign && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Assignment</h2>
            {assignError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
              >
                {assignError}
              </div>
            )}
            <form onSubmit={handleAssignSubmit} className="mt-3 space-y-3">
              <div>
                <label
                  htmlFor="detail-assign-select"
                  className="block text-xs font-medium text-slate-600"
                >
                  Assigned owner
                </label>
                <select
                  id="detail-assign-select"
                  value={selectedAssignee}
                  onChange={(e) => setSelectedAssignee(e.target.value)}
                  disabled={assignPending}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Unassigned (Pool)</option>
                  {user?.role === ROLES.ADMIN ? (
                    assignableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))
                  ) : (
                    <>
                      <option value={user?.id}>Assign to me ({user?.name})</option>
                      {lead.assignedTo && lead.assignedTo !== user?.id && (
                        <option value={lead.assignedTo}>
                          Current assignee ({lead.assignedTo.slice(-6)})
                        </option>
                      )}
                    </>
                  )}
                </select>
                {user?.role === ROLES.SALES_MANAGER && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Direct-report list lookup is Admin-only in the current API; Managers can
                    assign to themselves or unassign.
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={assignPending}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {assignPending ? 'Updating...' : 'Update assignment'}
              </button>
            </form>
          </section>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Notes ({lead.notes?.length || 0})
        </h2>

        <form onSubmit={handleAddNote} className="mt-4 space-y-3">
          {noteError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {noteError}
            </div>
          )}
          <label htmlFor="lead-note-body" className="sr-only">
            Add follow-up note
          </label>
          <textarea
            id="lead-note-body"
            rows={3}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            disabled={notePending}
            placeholder="Write a follow-up note..."
            maxLength={2000}
            className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={notePending}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {notePending ? 'Adding note...' : 'Add note'}
            </button>
          </div>
        </form>

        {lead.notes?.length > 0 ? (
          <ul className="mt-6 space-y-3 border-t border-slate-200 pt-4">
            {lead.notes.map((note) => (
              <li
                key={note._id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">
                    {note.authorName || note.authorId}
                  </span>
                  <span>{formatDateTime(note.createdAt)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-slate-800">{note.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No notes yet.</p>
        )}
      </section>

      {showEditModal && (
        <LeadFormModal
          title="Edit lead"
          submitLabel="Save changes"
          initialValues={lead}
          onSubmit={handleUpdate}
          onClose={() => setShowEditModal(false)}
        />
      )}
    </div>
  );
}
