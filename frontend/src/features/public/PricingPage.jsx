import { Link } from 'react-router-dom';
import workspaceVisualImg from '../../assets/insyra-workspace-visual.jpg';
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
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid lg:grid-cols-12">
          <div className="p-8 sm:p-10 lg:col-span-7">
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-700 ring-1 ring-indigo-100">
              Pricing
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
              Contact Insyra for pricing information
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Insyra pricing information is provided directly by our team based on your enquiry.
              Reach out through our contact form to discuss your requirements or review the platform
              overview brochure.
            </p>

            <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50/80 p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-900">
                Platform Capabilities Included
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>Company, Contact, Lead, and Task management</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>Public visitor intent tracking and enquiry routing</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>Campaign attribution and dynamic account audiences</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>Role-based access control and real-time notifications</span>
                </li>
              </ul>
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/contact"
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
              >
                Contact Us
              </Link>
              <Link
                to="/brochure"
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                View Brochure
              </Link>
            </div>
          </div>

          <div className="relative flex flex-col justify-between bg-slate-950 p-8 text-white lg:col-span-5">
            <img
              src={workspaceVisualImg}
              alt="Insyra collaborative enterprise CRM workspace"
              className="aspect-[4/3] w-full rounded-2xl border border-white/10 object-cover lg:aspect-[3/4]"
            />
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xs">
              <h2 className="text-base font-semibold text-white">Get Pricing Details</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Share your questions through our enquiry form, or download the platform brochure for
                a concise overview.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
