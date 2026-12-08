import { useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import {
  COMPANY_ACCOUNT_STATUSES,
  COMPANY_INDUSTRIES,
  buildCompanyFormPayload,
} from './companyUtils.js';

export function CompanyFormModal({
  title,
  submitLabel,
  initialValues = null,
  isCreate = false,
  onSubmit,
  onClose,
}) {
  const [formState, setFormState] = useState({
    name: initialValues?.name || '',
    domain: initialValues?.domain || '',
    industry: initialValues?.industry || '',
    website: initialValues?.website || '',
    location: initialValues?.location || '',
    employeeCount:
      initialValues?.employeeCount !== null && initialValues?.employeeCount !== undefined
        ? String(initialValues.employeeCount)
        : '',
    annualRevenue: initialValues?.annualRevenue || '',
    accountStatus: initialValues?.accountStatus || 'Prospect',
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

    const { payload, fieldErrors: clientErrors } = buildCompanyFormPayload(formState, {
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
      setErrorMessage(err.message || 'Could not save company.');
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="company-form-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="company-form-title" className="text-lg font-bold text-slate-900">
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
            id="company-name"
            label="Company name"
            value={formState.name}
            onChange={(e) => updateField('name', e.target.value)}
            required
            disabled={submitting}
            error={fieldErrors.name?.[0]}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="company-domain"
              label="Domain"
              value={formState.domain}
              onChange={(e) => updateField('domain', e.target.value)}
              placeholder="acme.com"
              disabled={submitting}
              error={fieldErrors.domain?.[0]}
            />

            <div>
              <label
                htmlFor="company-industry"
                className="block text-sm font-medium text-slate-700"
              >
                Industry
              </label>
              <select
                id="company-industry"
                value={formState.industry}
                onChange={(e) => updateField('industry', e.target.value)}
                disabled={submitting}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                <option value="">Unspecified</option>
                {COMPANY_INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
              {fieldErrors.industry?.[0] && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.industry[0]}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="company-website"
              label="Website"
              type="url"
              value={formState.website}
              onChange={(e) => updateField('website', e.target.value)}
              placeholder="https://acme.com"
              disabled={submitting}
              error={fieldErrors.website?.[0]}
            />

            <FormField
              id="company-location"
              label="Location"
              value={formState.location}
              onChange={(e) => updateField('location', e.target.value)}
              placeholder="Mumbai"
              disabled={submitting}
              error={fieldErrors.location?.[0]}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              id="company-employees"
              label="Employees"
              type="number"
              value={formState.employeeCount}
              onChange={(e) => updateField('employeeCount', e.target.value)}
              placeholder="120"
              disabled={submitting}
              error={fieldErrors.employeeCount?.[0]}
            />

            <FormField
              id="company-revenue"
              label="Annual revenue (INR)"
              value={formState.annualRevenue}
              onChange={(e) => updateField('annualRevenue', e.target.value)}
              placeholder="1500000.00"
              disabled={submitting}
              error={fieldErrors.annualRevenue?.[0]}
            />

            <div>
              <label
                htmlFor="company-status"
                className="block text-sm font-medium text-slate-700"
              >
                Account status
              </label>
              <select
                id="company-status"
                value={formState.accountStatus}
                onChange={(e) => updateField('accountStatus', e.target.value)}
                disabled={submitting}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {COMPANY_ACCOUNT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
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
