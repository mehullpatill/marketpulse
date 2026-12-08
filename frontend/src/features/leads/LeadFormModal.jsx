import { useEffect, useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { listContacts } from '../../services/contactsApi.js';
import { formatContactName } from '../contacts/contactUtils.js';
import {
  CRM_LEAD_SOURCES,
  LEAD_STATUSES,
  buildLeadFormPayload,
  canAssignLeads,
  canEditLeadStatus,
} from './leadUtils.js';

export function LeadFormModal({
  title,
  submitLabel,
  companies = [],
  assignableUsers = [],
  initialValues = null,
  isCreate = false,
  onSubmit,
  onClose,
}) {
  const { user } = useAuth();
  const canAssign = canAssignLeads(user?.role);
  const currentStatus = initialValues?.status || 'New';
  const statusLocked = !isCreate && !canEditLeadStatus(user?.role, currentStatus);

  const [formState, setFormState] = useState({
    title: initialValues?.title || '',
    companyId: initialValues?.companyId || '',
    contactId: initialValues?.contactId || '',
    assignedTo: initialValues?.assignedTo || '',
    status: currentStatus,
    estimatedValue: initialValues?.estimatedValue ?? '',
    currency: initialValues?.currency || '',
    expectedCloseDate: initialValues?.expectedCloseDate
      ? initialValues.expectedCloseDate.slice(0, 10)
      : '',
    source:
      initialValues?.source && CRM_LEAD_SOURCES.includes(initialValues.source)
        ? initialValues.source
        : '',
  });

  const [companyContacts, setCompanyContacts] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const activeCompanyId = isCreate ? formState.companyId : initialValues?.companyId;

  useEffect(() => {
    if (!activeCompanyId) {
      setCompanyContacts([]);
      return;
    }
    let ignore = false;
    setLoadingContacts(true);
    (async () => {
      try {
        const res = await listContacts({
          companyId: activeCompanyId,
          page: 1,
          pageSize: 100,
          sortBy: 'firstName',
          sortOrder: 'asc',
        });
        if (!ignore) {
          setCompanyContacts(res.items);
        }
      } catch {
        if (!ignore) {
          setCompanyContacts([]);
        }
      } finally {
        if (!ignore) {
          setLoadingContacts(false);
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [activeCompanyId]);

  function updateField(key, value) {
    setFormState((prev) => {
      if (key === 'companyId' && value !== prev.companyId) {
        return { ...prev, companyId: value, contactId: '' };
      }
      return { ...prev, [key]: value };
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setFieldErrors({});

    const { payload, fieldErrors: clientErrors } = buildLeadFormPayload(formState, {
      isCreate,
      callerRole: user?.role,
      currentStatus,
      existingSource: initialValues?.source || null,
    });
    if (!payload) {
      setFieldErrors(clientErrors);
      setErrorMessage('Please correct the highlighted fields.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setErrorMessage(err.message || 'Could not save lead.');
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-form-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="lead-form-title" className="text-lg font-bold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <FormField
            id="lead-title"
            label="Lead title"
            value={formState.title}
            onChange={(e) => updateField('title', e.target.value)}
            required
            disabled={submitting}
            error={fieldErrors.title?.[0]}
          />

          {isCreate && (
            <div>
              <label
                htmlFor="lead-company"
                className="block text-sm font-medium text-slate-700"
              >
                Company<span className="ml-0.5 text-rose-600">*</span>
              </label>
              <select
                id="lead-company"
                value={formState.companyId}
                onChange={(e) => updateField('companyId', e.target.value)}
                disabled={submitting}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                <option value="">Select an active company...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {fieldErrors.companyId?.[0] && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.companyId[0]}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="lead-contact"
              className="block text-sm font-medium text-slate-700"
            >
              Contact (same company)
            </label>
            <select
              id="lead-contact"
              value={formState.contactId}
              onChange={(e) => updateField('contactId', e.target.value)}
              disabled={submitting || !activeCompanyId || loadingContacts}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm disabled:bg-slate-100"
            >
              <option value="">
                {!activeCompanyId
                  ? 'Select a company first...'
                  : loadingContacts
                    ? 'Loading contacts...'
                    : 'No contact linked'}
              </option>
              {companyContacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatContactName(c)}
                  {c.email ? ` (${c.email})` : ''}
                </option>
              ))}
            </select>
            {fieldErrors.contactId?.[0] && (
              <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                {fieldErrors.contactId[0]}
              </p>
            )}
          </div>

          {isCreate && canAssign && (
            <div>
              <label
                htmlFor="lead-assignee"
                className="block text-sm font-medium text-slate-700"
              >
                Assignee
              </label>
              <select
                id="lead-assignee"
                value={formState.assignedTo}
                onChange={(e) => updateField('assignedTo', e.target.value)}
                disabled={submitting}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm"
              >
                <option value="">Unassigned (Pool)</option>
                {user?.role === 'Admin' ? (
                  assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))
                ) : (
                  <option value={user?.id}>Assign to me ({user?.name})</option>
                )}
              </select>
              {user?.role === 'Sales Manager' && (
                <p className="mt-1 text-xs text-slate-500">
                  Direct-report lookup is unavailable to Managers in the current API; you may
                  assign to yourself or leave unassigned.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="lead-status"
                className="block text-sm font-medium text-slate-700"
              >
                Status
              </label>
              <select
                id="lead-status"
                value={formState.status}
                onChange={(e) => updateField('status', e.target.value)}
                disabled={submitting || statusLocked}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm disabled:bg-slate-100"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              {statusLocked && (
                <p className="mt-1 text-xs text-amber-700">
                  Final statuses (Converted / Lost) can only be reopened by an Admin or Sales
                  Manager.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="lead-source"
                className="block text-sm font-medium text-slate-700"
              >
                Source
              </label>
              <select
                id="lead-source"
                value={formState.source}
                onChange={(e) => updateField('source', e.target.value)}
                disabled={submitting}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm"
              >
                <option value="">
                  {initialValues?.source === 'website_form'
                    ? 'website_form (preserved)'
                    : 'Unspecified'}
                </option>
                {CRM_LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              id="lead-value"
              label="Estimated value"
              value={formState.estimatedValue}
              onChange={(e) => updateField('estimatedValue', e.target.value)}
              placeholder="250000.00"
              disabled={submitting}
              error={fieldErrors.estimatedValue?.[0]}
            />
            <FormField
              id="lead-currency"
              label="Currency"
              value={formState.currency}
              onChange={(e) => updateField('currency', e.target.value)}
              placeholder="INR"
              disabled={submitting}
              error={fieldErrors.currency?.[0]}
            />
            <FormField
              id="lead-close-date"
              label="Expected close"
              type="date"
              value={formState.expectedCloseDate}
              onChange={(e) => updateField('expectedCloseDate', e.target.value)}
              disabled={submitting}
              error={fieldErrors.expectedCloseDate?.[0]}
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
