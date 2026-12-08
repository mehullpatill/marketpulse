import { Link } from 'react-router-dom';
import { usePublicPageTracking } from './usePublicPageTracking.js';

const PRODUCT_MODULES = [
  {
    name: 'Accounts & Contacts',
    details:
      'Centralize company records, domain identifiers, ownership assignment, archive/restore lifecycle, and company-linked contacts.',
  },
  {
    name: 'Lead Pipeline & Notes',
    details:
      'Route enquiries to account owners or managers, progress leads across lifecycle stages, record estimated value, and keep timestamped follow-up notes.',
  },
  {
    name: 'Intent & Activity Timeline',
    details:
      'Record product, pricing, brochure, and enquiry interactions, with automatic backfill when an anonymous visitor submits an enquiry.',
  },
  {
    name: 'Campaign Management',
    details:
      'Define target audiences, preserve historical membership snapshots, attribute website enquiries, and monitor enquiry/conversion targets.',
  },
  {
    name: 'Tasks & Notifications',
    details:
      'Assign follow-up tasks with due-date reminder scheduling and real-time in-app notifications.',
  },
  {
    name: 'Role-Based Access Control',
    details:
      'Separate permissions for Admins, Sales Managers, Sales Representatives, and Marketing Managers enforced by the backend API.',
  },
];

export function ProductPage() {
  usePublicPageTracking({
    eventType: 'product_page_visit',
    page: '/product',
    metadata: {
      productId: 'marketpulse-platform',
      productName: 'MarketPulse Platform',
    },
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Product Overview
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
          Built for connected B2B revenue teams
        </h1>
        <p className="mt-3 max-w-3xl text-base text-slate-600">
          MarketPulse connects public website engagement with internal CRM execution so sales and
          marketing teams work from the same account timeline.
        </p>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {PRODUCT_MODULES.map((mod) => (
            <div key={mod.name} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-base font-semibold text-slate-900">{mod.name}</h2>
              <p className="mt-2 text-sm text-slate-600">{mod.details}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/brochure"
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Download Overview Brochure
          </Link>
          <Link
            to="/contact"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Speak with Our Team
          </Link>
        </div>
      </div>
    </div>
  );
}
