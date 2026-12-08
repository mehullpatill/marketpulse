import { Link } from 'react-router-dom';
import { usePublicPageTracking } from './usePublicPageTracking.js';

export function PricingPage() {
  usePublicPageTracking({
    eventType: 'pricing_page_visit',
    page: '/pricing',
    metadata: {
      pricingPlan: 'contact-for-pricing',
      billingCycle: 'enquiry',
    },
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Pricing</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
          Contact MarketPulse for pricing information
        </h1>
        <p className="mt-3 text-base text-slate-600">
          MarketPulse pricing information is provided directly by our team based on your enquiry.
          Reach out through our contact form to discuss your requirements or review the platform
          overview brochure.
        </p>

        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6">
            <h2 className="text-base font-semibold text-slate-900">Platform Capabilities</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>• Company, Contact, Lead, and Task management</li>
              <li>• Public visitor intent tracking and enquiry routing</li>
              <li>• Campaign attribution and dynamic account audiences</li>
              <li>• Role-based access control and real-time notifications</li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6">
            <h2 className="text-base font-semibold text-slate-900">Get Pricing Details</h2>
            <p className="mt-3 text-sm text-slate-600">
              Share your questions through our enquiry form, or download the platform brochure for a
              product overview.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                to="/contact"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Contact Us
              </Link>
              <Link
                to="/brochure"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                View Brochure
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
