import { useRef, useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import {
  createOpaqueId,
  submitPublicIdentify,
} from '../../services/trackingClient.js';

const INITIAL_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  jobTitle: '',
  companyName: '',
  enquiryCategory: 'product_demo',
  subject: '',
};

const ENQUIRY_CATEGORIES = [
  { value: 'product_demo', label: 'Product Walkthrough' },
  { value: 'pricing_quote', label: 'Pricing & Licensing' },
  { value: 'general_enquiry', label: 'General Enquiry' },
];

export function ContactPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const idempotencyKeyRef = useRef(createOpaqueId('idf'));

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      setSubmitted(false);
      setErrorMessage('');
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
      // Rotate idempotency key when payload changes so exact retries share the same key
      idempotencyKeyRef.current = createOpaqueId('idf');
    };
  }

  function validateForm() {
    const errors = {};
    if (!form.firstName.trim()) {
      errors.firstName = ['First name is required.'];
    }
    const emailTrimmed = form.email.trim();
    if (!emailTrimmed) {
      errors.email = ['Work email is required.'];
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      errors.email = ['Please enter a valid email address.'];
    }
    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setSubmitted(false);

    const clientErrors = validateForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setErrorMessage('Please review the highlighted fields.');
      return;
    }

    setSubmitting(true);
    try {
      await submitPublicIdentify({
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        phone: form.phone,
        jobTitle: form.jobTitle,
        companyName: form.companyName,
        page: '/contact',
        metadata: {
          enquiryCategory: form.enquiryCategory,
          subject: form.subject,
        },
        idempotencyKey: idempotencyKeyRef.current,
      });
      setSubmitted(true);
      setFieldErrors({});
      setForm(INITIAL_FORM);
      idempotencyKeyRef.current = createOpaqueId('idf');
    } catch (err) {
      if (err?.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
        setFieldErrors(err.fieldErrors);
      }
      setErrorMessage(
        err?.status === 422
          ? 'Please verify your details and try again.'
          : err?.status === 429
            ? 'Too many requests right now. Please wait a moment and try again.'
            : 'We could not submit your enquiry right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Contact</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
          Get in touch with MarketPulse
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Tell us about your team and goals. Our team will follow up using the contact details you
          provide.
        </p>

        {submitted && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
          >
            Thank you. Your enquiry has been received and our team will be in touch soon.
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              id="contact-firstName"
              label="First name"
              required
              value={form.firstName}
              onChange={handleChange('firstName')}
              error={fieldErrors.firstName?.[0]}
              placeholder="Jane"
            />
            <FormField
              id="contact-lastName"
              label="Last name"
              value={form.lastName}
              onChange={handleChange('lastName')}
              error={fieldErrors.lastName?.[0]}
              placeholder="Doe"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              id="contact-email"
              label="Work email"
              type="email"
              required
              value={form.email}
              onChange={handleChange('email')}
              error={fieldErrors.email?.[0]}
              placeholder="jane@company.com"
            />
            <FormField
              id="contact-phone"
              label="Phone"
              type="tel"
              value={form.phone}
              onChange={handleChange('phone')}
              error={fieldErrors.phone?.[0]}
              placeholder="+14155550100"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              id="contact-companyName"
              label="Company name"
              value={form.companyName}
              onChange={handleChange('companyName')}
              error={fieldErrors.companyName?.[0]}
              placeholder="Acme Corp"
            />
            <FormField
              id="contact-jobTitle"
              label="Job title"
              value={form.jobTitle}
              onChange={handleChange('jobTitle')}
              error={fieldErrors.jobTitle?.[0]}
              placeholder="VP of Sales"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="contact-enquiryCategory"
                className="block text-sm font-medium text-slate-700"
              >
                Enquiry topic
              </label>
              <select
                id="contact-enquiryCategory"
                value={form.enquiryCategory}
                onChange={handleChange('enquiryCategory')}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {ENQUIRY_CATEGORIES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <FormField
              id="contact-subject"
              label="Subject"
              value={form.subject}
              onChange={handleChange('subject')}
              error={fieldErrors['metadata.subject']?.[0]}
              placeholder="Team onboarding enquiry"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Enquiry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
