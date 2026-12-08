import { useEffect, useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import { createCampaign, updateCampaign } from '../../services/campaignsApi.js';
import { COMPANY_INDUSTRIES } from '../companies/companyUtils.js';
import {
  buildCampaignFormPayload,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TARGET_METRICS,
  COMPANY_SIZES,
  formatTargetMetricLabel,
  toCalendarDateInput,
} from './campaignUtils.js';

function createInitialState(campaign) {
  const criteria = campaign?.audienceCriteria || {};
  return {
    name: campaign?.name || '',
    description: campaign?.description || '',
    status: campaign?.status || 'Draft',
    startAt: toCalendarDateInput(campaign?.startAt),
    endAt: toCalendarDateInput(campaign?.endAt),
    targetMetric: campaign?.targetMetric || 'enquiries',
    targetValue:
      campaign?.targetValue !== undefined && campaign?.targetValue !== null
        ? String(campaign.targetValue)
        : '10',
    audienceCriteria: {
      industry: criteria.industry || '',
      location: criteria.location || '',
      minIntentScore:
        criteria.minIntentScore !== undefined && criteria.minIntentScore !== null
          ? String(criteria.minIntentScore)
          : '',
      companySize: criteria.companySize || '',
    },
  };
}

export function CampaignFormModal({
  isOpen,
  mode = 'create',
  initialCampaign = null,
  onClose,
  onSaved,
}) {
  const isCreate = mode === 'create';
  const [form, setForm] = useState(() => createInitialState(initialCampaign));
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(createInitialState(initialCampaign));
    setFieldErrors({});
    setFormError('');
  }, [isOpen, initialCampaign, mode]);

  if (!isOpen) {
    return null;
  }

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
      setFormError('');
    };
  }

  function handleCriteriaChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({
        ...prev,
        audienceCriteria: {
          ...prev.audienceCriteria,
          [field]: value,
        },
      }));
      setFieldErrors((prev) => ({
        ...prev,
        [`audienceCriteria.${field}`]: undefined,
      }));
      setFormError('');
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    const { payload, fieldErrors: localErrors } = buildCampaignFormPayload(
      form,
      { isCreate }
    );
    if (!payload) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmitting(true);
    try {
      const saved = isCreate
        ? await createCampaign(payload)
        : await updateCampaign(initialCampaign.id, payload);
      await onSaved?.(saved);
      onClose?.();
    } catch (error) {
      if (error?.fieldErrors) {
        setFieldErrors(error.fieldErrors);
      }
      setFormError(error?.message || 'Unable to save campaign.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2
              id="campaign-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              {isCreate ? 'Create campaign' : 'Edit campaign'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isCreate
                ? 'Configure campaign schedule, target goal, and dynamic audience criteria.'
                : 'Update campaign details, schedule, target goal, or audience criteria.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormField
                id="campaign-name"
                label="Campaign name"
                value={form.name}
                onChange={handleChange('name')}
                placeholder="Q4 Enterprise Pricing Push"
                required
                error={fieldErrors.name?.[0]}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="campaign-description"
                className="block text-sm font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="campaign-description"
                rows={3}
                value={form.description}
                onChange={handleChange('description')}
                placeholder="Optional campaign summary and positioning notes..."
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              {fieldErrors.description?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.description[0]}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="campaign-status"
                className="block text-sm font-medium text-slate-700"
              >
                Status
              </label>
              <select
                id="campaign-status"
                value={form.status}
                onChange={handleChange('status')}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {CAMPAIGN_STATUSES.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusOption}
                  </option>
                ))}
              </select>
              {fieldErrors.status?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.status[0]}
                </p>
              )}
            </div>

            <div className="hidden sm:block" />

            <FormField
              id="campaign-startAt"
              label="Start date"
              type="date"
              value={form.startAt}
              onChange={handleChange('startAt')}
              required
              error={fieldErrors.startAt?.[0]}
            />

            <FormField
              id="campaign-endAt"
              label="End date"
              type="date"
              value={form.endAt}
              onChange={handleChange('endAt')}
              required
              error={fieldErrors.endAt?.[0]}
            />

            <div>
              <label
                htmlFor="campaign-targetMetric"
                className="block text-sm font-medium text-slate-700"
              >
                Target metric <span className="text-rose-600">*</span>
              </label>
              <select
                id="campaign-targetMetric"
                value={form.targetMetric}
                onChange={handleChange('targetMetric')}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {CAMPAIGN_TARGET_METRICS.map((metric) => (
                  <option key={metric} value={metric}>
                    {formatTargetMetricLabel(metric)}
                  </option>
                ))}
              </select>
              {fieldErrors.targetMetric?.[0] && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.targetMetric[0]}
                </p>
              )}
            </div>

            <FormField
              id="campaign-targetValue"
              label="Target value"
              type="number"
              value={form.targetValue}
              onChange={handleChange('targetValue')}
              placeholder="10"
              required
              error={fieldErrors.targetValue?.[0]}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Audience criteria (optional)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Leave fields blank to match all active companies.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="criteria-industry"
                  className="block text-sm font-medium text-slate-700"
                >
                  Industry
                </label>
                <select
                  id="criteria-industry"
                  value={form.audienceCriteria.industry}
                  onChange={handleCriteriaChange('industry')}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="">Any industry</option>
                  {COMPANY_INDUSTRIES.map((industry) => (
                    <option key={industry} value={industry}>
                      {industry}
                    </option>
                  ))}
                </select>
                {fieldErrors['audienceCriteria.industry']?.[0] && (
                  <p className="mt-1 text-xs font-medium text-rose-600">
                    {fieldErrors['audienceCriteria.industry'][0]}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="criteria-companySize"
                  className="block text-sm font-medium text-slate-700"
                >
                  Company size
                </label>
                <select
                  id="criteria-companySize"
                  value={form.audienceCriteria.companySize}
                  onChange={handleCriteriaChange('companySize')}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="">Any size</option>
                  {COMPANY_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
                {fieldErrors['audienceCriteria.companySize']?.[0] && (
                  <p className="mt-1 text-xs font-medium text-rose-600">
                    {fieldErrors['audienceCriteria.companySize'][0]}
                  </p>
                )}
              </div>

              <FormField
                id="criteria-location"
                label="Location"
                value={form.audienceCriteria.location}
                onChange={handleCriteriaChange('location')}
                placeholder="Bengaluru"
                error={fieldErrors['audienceCriteria.location']?.[0]}
              />

              <FormField
                id="criteria-minIntentScore"
                label="Min intent score (0–80)"
                type="number"
                value={form.audienceCriteria.minIntentScore}
                onChange={handleCriteriaChange('minIntentScore')}
                placeholder="40"
                error={fieldErrors['audienceCriteria.minIntentScore']?.[0]}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? isCreate
                  ? 'Creating...'
                  : 'Saving...'
                : isCreate
                  ? 'Create campaign'
                  : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
