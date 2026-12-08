import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IntentBadge } from '../../components/IntentBadge.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { getCompanyById } from '../../services/companiesApi.js';
import {
  deleteContact,
  getContactById,
  listContacts,
  updateContact,
} from '../../services/contactsApi.js';
import { listLeads } from '../../services/leadsApi.js';
import { formatDateTime } from '../companies/companyUtils.js';
import { ContactFormModal } from './ContactFormModal.jsx';
import {
  canDeleteContacts,
  canWriteContacts,
  formatContactName,
} from './contactUtils.js';

export function ContactDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canWrite = canWriteContacts(user?.role);
  const canDelete = canDeleteContacts(user?.role);

  const [contact, setContact] = useState(null);
  const [companyName, setCompanyName] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showEditModal, setShowEditModal] = useState(false);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [siblingContacts, setSiblingContacts] = useState([]);
  const [referencingLeadCount, setReferencingLeadCount] = useState(0);
  const [replacementContactId, setReplacementContactId] = useState('');
  const [deleteLoadingDeps, setDeleteLoadingDeps] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadContact = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const doc = await getContactById(id);
      let resolvedCompanyName = doc.companyIntent?.name || '';
      if (!resolvedCompanyName && doc.companyId) {
        try {
          const company = await getCompanyById(doc.companyId);
          resolvedCompanyName = company.name;
        } catch {
          resolvedCompanyName = doc.companyId;
        }
      }
      return { doc, resolvedCompanyName };
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const { doc, resolvedCompanyName } = await loadContact();
        if (!ignore) {
          setContact(doc);
          setCompanyName(resolvedCompanyName);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(err.message || 'Contact could not be loaded.');
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [loadContact]);

  async function handleUpdate(payload) {
    const updated = await updateContact(id, payload);
    setContact(updated);
    setShowEditModal(false);
  }

  async function openDeleteModal() {
    if (!contact) return;
    setConfirmingDelete(true);
    setDeleteError('');
    setDeleteLoadingDeps(true);
    setReplacementContactId('');

    try {
      const [contactsRes, leadsRes] = await Promise.all([
        listContacts({ companyId: contact.companyId, page: 1, pageSize: 100 }),
        listLeads({ contactId: contact.id, page: 1, pageSize: 1 }),
      ]);
      const sameCompanyOthers = (contactsRes.items || []).filter(
        (c) =>
          String(c.companyId) === String(contact.companyId) &&
          String(c.id) !== String(contact.id)
      );
      setSiblingContacts(sameCompanyOthers);
      setReferencingLeadCount(leadsRes.pagination?.totalItems || 0);
    } catch (err) {
      setDeleteError(err?.message || 'Unable to verify same-company contacts.');
    } finally {
      setDeleteLoadingDeps(false);
    }
  }

  async function handleConfirmDelete(event) {
    event.preventDefault();
    if (!contact || deleteSubmitting) return;
    setDeleteError('');

    if (referencingLeadCount > 0 && !replacementContactId) {
      setDeleteError(
        siblingContacts.length === 0
          ? 'At least one other contact in the same company is required to reassign leads before deletion.'
          : 'Select a same-company replacement contact for associated leads.'
      );
      return;
    }

    setDeleteSubmitting(true);
    try {
      await deleteContact(contact.id, {
        replacementContactId: replacementContactId || undefined,
      });
      navigate('/app/contacts', { replace: true });
    } catch (err) {
      setDeleteError(err?.message || 'Unable to delete contact.');
    } finally {
      setDeleteSubmitting(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading contact...</div>;
  }

  if (errorMessage || !contact) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <p className="text-sm text-rose-700">{errorMessage || 'Contact not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/app/contacts')}
          className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to contacts
        </button>
      </div>
    );
  }

  const intent = contact.companyIntent;
  const breakdown = intent?.intentBreakdown || {};

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/contacts" className="text-xs font-medium text-indigo-600 hover:underline">
            ← Back to contacts
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {formatContactName(contact)}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Company:{' '}
            <Link
              to={`/app/companies/${contact.companyId}`}
              className="font-medium text-indigo-600 hover:underline"
            >
              {companyName || contact.companyId}
            </Link>
          </p>
        </div>

        {(canWrite || canDelete) && (
          <div className="flex flex-wrap gap-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Edit contact
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={openDeleteModal}
                className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
              >
                Delete contact
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">Contact Details</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">First name</dt>
              <dd className="mt-0.5 text-slate-900">{contact.firstName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Last name</dt>
              <dd className="mt-0.5 text-slate-900">{contact.lastName || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Email</dt>
              <dd className="mt-0.5 text-slate-900">{contact.email || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Phone</dt>
              <dd className="mt-0.5 text-slate-900">{contact.phone || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Job title</dt>
              <dd className="mt-0.5 text-slate-900">{contact.jobTitle || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Visitor ID</dt>
              <dd className="mt-0.5 font-mono text-xs text-slate-700">
                {contact.visitorId || 'Not linked'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Created</dt>
              <dd className="mt-0.5 text-slate-700">{formatDateTime(contact.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Updated</dt>
              <dd className="mt-0.5 text-slate-700">{formatDateTime(contact.updatedAt)}</dd>
            </div>
          </dl>
        </section>

        {intent && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Company Intent</h2>
              <IntentBadge score={intent.intentScore} tier={intent.intentTier} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{intent.name}</p>
            <ul className="mt-4 space-y-2 text-sm">
              <li className="flex justify-between">
                <span className="text-slate-600">Homepage visit</span>
                <span className="font-semibold">{breakdown.homepageVisit ? 'Yes' : 'No'}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-600">Product page</span>
                <span className="font-semibold">{breakdown.productPageVisit ? 'Yes' : 'No'}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-600">Pricing page</span>
                <span className="font-semibold">{breakdown.pricingPageVisit ? 'Yes' : 'No'}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-600">Brochure download</span>
                <span className="font-semibold">{breakdown.brochureDownload ? 'Yes' : 'No'}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-600">Contact form</span>
                <span className="font-semibold">
                  {breakdown.contactFormSubmission ? 'Yes' : 'No'}
                </span>
              </li>
              <li className="flex justify-between border-t border-slate-100 pt-2">
                <span className="text-slate-600">Repeat visits</span>
                <span className="font-semibold">{breakdown.repeatVisit ?? 0}</span>
              </li>
            </ul>
          </section>
        )}
      </div>

      {confirmingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-contact-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 id="delete-contact-title" className="text-lg font-semibold text-slate-900">
              Delete {formatContactName(contact)}?
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              This permanently removes the contact from {companyName || 'its company'} and clears
              referencing activity links.
            </p>

            <form onSubmit={handleConfirmDelete} noValidate className="mt-4 space-y-4">
              {deleteError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                >
                  {deleteError}
                </div>
              )}

              {deleteLoadingDeps ? (
                <p className="text-sm text-slate-500">Checking associated leads and contacts...</p>
              ) : (
                <>
                  {referencingLeadCount > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      {referencingLeadCount} lead{referencingLeadCount === 1 ? '' : 's'} currently
                      reference this contact. You must reassign them to another contact in{' '}
                      <span className="font-semibold">{companyName}</span>.
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="delete-contact-replacement"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Same-company replacement contact{' '}
                      {referencingLeadCount > 0 && <span className="text-rose-600">*</span>}
                    </label>
                    <select
                      id="delete-contact-replacement"
                      value={replacementContactId}
                      onChange={(e) => {
                        setReplacementContactId(e.target.value);
                        setDeleteError('');
                      }}
                      disabled={deleteSubmitting}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="">
                        {referencingLeadCount > 0
                          ? 'Select same-company replacement contact...'
                          : 'None (no lead reassignment needed)'}
                      </option>
                      {siblingContacts.map((sibling) => (
                        <option key={sibling.id} value={sibling.id}>
                          {formatContactName(sibling)}
                          {sibling.email ? ` (${sibling.email})` : ''}
                        </option>
                      ))}
                    </select>
                    {siblingContacts.length === 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        No other contacts exist in {companyName}.
                      </p>
                    )}
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={deleteSubmitting}
                  onClick={() => setConfirmingDelete(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteSubmitting || deleteLoadingDeps}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {deleteSubmitting ? 'Deleting...' : 'Confirm delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showEditModal && (
        <ContactFormModal
          title="Edit contact"
          submitLabel="Save changes"
          initialValues={contact}
          onSubmit={handleUpdate}
          onClose={() => setShowEditModal(false)}
        />
      )}
    </div>
  );
}
