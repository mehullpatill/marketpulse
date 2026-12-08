import { Link } from 'react-router-dom';
import { usePublicPageTracking } from './usePublicPageTracking.js';

const CAPABILITIES = [
  {
    title: 'Account & Contact Directory',
    description:
      'Maintain structured B2B company profiles, domain matching, contact records, and lifecycle history in one shared workspace.',
  },
  {
    title: 'Lead & Opportunity Pipeline',
    description:
      'Track enquiries from initial capture through qualification, proposal, negotiation, and final conversion or closure.',
  },
  {
    title: 'Visitor Intent Signals',
    description:
      'Capture product, pricing, brochure, and contact-form engagement and associate anonymous visits once a contact is identified.',
  },
  {
    title: 'Campaign Attribution',
    description:
      'Organize targeted marketing campaigns with dynamic account audiences, historical membership logs, and enquiry tracking.',
  },
  {
    title: 'Tasks & Reminders',
    description:
      'Coordinate follow-up work across sales teams with due-date reminders and real-time notification delivery.',
  },
  {
    title: 'Role-Scoped Analytics',
    description:
      'Provide tailored visibility for Sales Representatives, Sales Managers, Marketing Managers, and Platform Admins.',
  },
];

export function HomePage() {
  usePublicPageTracking({
    eventType: 'homepage_visit',
    page: '/',
    metadata: { landingSection: 'hero' },
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          B2B Sales &amp; Marketing Intelligence
        </p>
        <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Connect account engagement signals with your sales and marketing workflow.
        </h1>
        <p className="mt-4 max-w-2xl text-base text-slate-600">
          MarketPulse brings company and contact management, visitor intent tracking, campaign
          attribution, follow-up tasks, and role-scoped analytics into one unified platform.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/product"
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            Explore Product
          </Link>
          <Link
            to="/pricing"
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            View Pricing Approach
          </Link>
          <Link
            to="/contact"
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-5 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            Contact Sales
          </Link>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-bold text-slate-900">Core Platform Capabilities</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{item.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
