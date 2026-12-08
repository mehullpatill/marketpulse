import { useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import { buildContactFormPayload } from './contactUtils.js';

export function ContactFormModal({
  title,
  submitLabel,
  companies = [],
  initialValues = null,
  defaultCompanyId = '',
  isCreate = false,
  onSubmit,
  onClose,
}) {
  const [formState, setFormState] = useState({
    companyId: initialValues?.companyId || defaultCompanyId || '',
    firstName: initialValues?.firstName || '',
    lastName: initialValues?.lastName || '',
    email: initialValues?.email || '',
    phone: initialValues?.phone || '',
    jobTitle: initialValues?.jobTitle || '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  function updateField(key, value) {
    setFormState((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setFieldErrors({});

    const { payload, fieldErrors: clientErrors } = buildContactFormPayload(formState, {
      isCreate,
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
      setErrorMessage(err.message || 'Could not save contact.');
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-form-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="contact-form-title" className="text-lg font-bold text-slate-900">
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
          {isCreate && (
            <div>
              <label
                htmlFor="contact-company"
                className="block text-sm font-medium text-slate-700"
              >
                Company<span className="ml-0.5 text-rose-600">*</span>
              </label>
              <select
                id="contact-company"
                value={formState.companyId}
                onChange={(e) => updateField('companyId', e.target.value)}
                disabled={submitting}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                <option value="">Select an active company...</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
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

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="contact-first-name"
              label="First name"
              value={formState.firstName}
              onChange={(e) => updateField('firstName', e.target.value)}
              required
              disabled={submitting}
              error={fieldErrors.firstName?.[0]}
            />
            <FormField
              id="contact-last-name"
              label="Last name"
              value={formState.lastName}
              onChange={(e) => updateField('lastName', e.target.value)}
              disabled={submitting}
              error={fieldErrors.lastName?.[0]}
            />
          </div>

          <FormField
            id="contact-email"
            label="Email"
            type="email"
            value={formState.email}
            onChange={(e) => updateField('email', e.target.value)}
            placeholder="name@company.com"
            disabled={submitting}
            error={fieldErrors.email?.[0]}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="contact-phone"
              label="Phone"
              type="tel"
              value={formState.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              placeholder="+91 98765 43210"
              disabled={submitting}
              helpText="7–15 digits, optional leading +."
              error={fieldErrors.phone?.[0]}
            />
            <FormField
              id="contact-job-title"
              label="Job title"
              value={formState.jobTitle}
              onChange={(e) => updateField('jobTitle', e.target.value)}
              placeholder="VP Procurement"
              disabled={submitting}
              error={fieldErrors.jobTitle?.[0]}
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
