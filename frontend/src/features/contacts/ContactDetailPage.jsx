import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IntentBadge } from '../../components/IntentBadge.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { getCompanyById } from '../../services/companiesApi.js';
import { getContactById, updateContact } from '../../services/contactsApi.js';
import { formatDateTime } from '../companies/companyUtils.js';
import { ContactFormModal } from './ContactFormModal.jsx';
import { canWriteContacts, formatContactName } from './contactUtils.js';

export function ContactDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canWrite = canWriteContacts(user?.role);

  const [contact, setContact] = useState(null);
  const [companyName, setCompanyName] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [showEditModal, setShowEditModal] = useState(false);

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

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading contact...</div>;
  }

  if (errorMessage || !contact) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <p className="text-sm text-rose-700">{errorMessage || 'Contact not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/contacts')}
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
          <Link to="/contacts" className="text-xs font-medium text-indigo-600 hover:underline">
            ← Back to contacts
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {formatContactName(contact)}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Company:{' '}
            <Link
              to={`/companies/${contact.companyId}`}
              className="font-medium text-indigo-600 hover:underline"
            >
              {companyName || contact.companyId}
            </Link>
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setShowEditModal(true)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Edit contact
          </button>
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
