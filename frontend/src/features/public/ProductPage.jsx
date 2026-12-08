import { Link } from 'react-router-dom';
import signalsFlowImg from '../../assets/insyra-signals-flow.jpg';
import { usePublicPageTracking } from './usePublicPageTracking.js';

const PRODUCT_MODULES = [
  {
    name: 'Accounts & Contacts',
    tag: 'Directory & Lifecycle',
    details:
      'Centralize company records, domain identifiers, ownership assignment, archive/restore lifecycle, and company-linked contacts.',
  },
  {
    name: 'Lead Pipeline & Notes',
    tag: 'Opportunity Tracking',
    details:
      'Route enquiries to account owners or managers, progress leads across lifecycle stages, record estimated value, and keep timestamped follow-up notes.',
  },
  {
    name: 'Intent & Activity Timeline',
    tag: '0–80 Intent Score',
    details:
      'Record product, pricing, brochure, and enquiry interactions, with automatic backfill when an anonymous visitor submits an enquiry.',
  },
  {
    name: 'Campaign Management',
    tag: 'Dynamic Audiences',
    details:
      'Define target audiences, preserve historical membership snapshots, attribute website enquiries, and monitor enquiry/conversion targets.',
  },
  {
    name: 'Tasks & Notifications',
    tag: 'IST Reminders',
    details:
      'Assign follow-up tasks with due-date reminder scheduling and real-time in-app notifications.',
  },
  {
    name: 'Role-Based Access Control',
    tag: '4 Workspace Roles',
    details:
      'Separate permissions for Admins, Sales Managers, Sales Representatives, and Marketing Managers enforced by the backend API.',
  },
];

const INTENT_WEIGHTS = [
  { label: 'Homepage Visit', pts: '+5' },
  { label: 'Product Overview', pts: '+10' },
  { label: 'Brochure Download', pts: '+15' },
  { label: 'Pricing Visit', pts: '+20' },
  { label: 'Contact Enquiry', pts: '+30' },
  { label: 'Raw Score Cap', pts: 'Max 80' },
];

export function ProductPage() {
  usePublicPageTracking({
    eventType: 'product_page_visit',
    page: '/product',
    metadata: {
      productId: 'insyra-platform',
      productName: 'Insyra Platform',
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid items-center lg:grid-cols-12">
          <div className="p-8 sm:p-10 lg:col-span-6">
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-700 ring-1 ring-indigo-100">
              Product Overview
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Built for connected B2B revenue teams
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Insyra connects public website engagement with internal CRM execution so sales and
              marketing teams work from the same account timeline.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/brochure"
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
              >
                Download Overview Brochure
              </Link>
              <Link
                to="/contact"
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Speak with Our Team
              </Link>
            </div>
          </div>

          <div className="border-t border-slate-200 bg-slate-50 lg:col-span-6 lg:border-t-0 lg:border-l">
            <img
              src={signalsFlowImg}
              alt="Insyra visitor intent streams combining into structured account records"
              className="aspect-video w-full object-cover lg:aspect-[16/11]"
            />
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-slate-950 p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              Transparent Signal Model
            </p>
            <h2 className="mt-1 text-lg font-bold">Account Intent Scoring Breakdown</h2>
          </div>
          <p className="text-xs text-slate-400">
            Repeat visits remain visible in timelines without inflating score
          </p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {INTENT_WEIGHTS.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-3"
            >
              <p className="text-xs text-slate-300">{item.label}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-emerald-400">{item.pts}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {PRODUCT_MODULES.map((mod) => (
          <div
            key={mod.name}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:border-indigo-200 hover:shadow-md"
          >
            <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
              {mod.tag}
            </span>
            <h2 className="mt-3 text-base font-semibold text-slate-900">{mod.name}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{mod.details}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
