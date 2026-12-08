import { useRef, useState } from 'react';
import workspaceVisualImg from '../../assets/insyra-workspace-visual.jpg';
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
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid lg:grid-cols-12">
          <div className="flex flex-col justify-between bg-slate-950 p-8 text-white lg:col-span-5">
            <div>
              <span className="inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-200">
                Contact
              </span>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-white">
                Get in touch with Insyra
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Tell us about your team and goals. Our team will follow up using the contact
                details you provide.
              </p>

              <ul className="mt-6 space-y-2.5 text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>Product walkthroughs tailored to your team structure</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>Direct pricing and enquiry discussions with our team</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>Enquiries route cleanly into our CRM account timeline</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 overflow-hidden rounded-2xl border border-white/10">
              <img
                src={workspaceVisualImg}
                alt="Insyra collaborative B2B revenue workspace"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>

          <div className="p-8 sm:p-10 lg:col-span-7">
            <h2 className="text-lg font-semibold text-slate-900">Send an enquiry</h2>
            <p className="mt-1 text-sm text-slate-600">
              Fill out the details below and we will reach out soon.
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
                  className="w-full rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {submitting ? 'Submitting...' : 'Submit Enquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
