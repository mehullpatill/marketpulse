import { Link } from 'react-router-dom';
import heroPlatformImg from '../../assets/insyra-hero-platform.jpg';
import signalsFlowImg from '../../assets/insyra-signals-flow.jpg';
import workspaceVisualImg from '../../assets/insyra-workspace-visual.jpg';
import { usePublicPageTracking } from './usePublicPageTracking.js';

const CAPABILITIES = [
  {
    title: 'Account & Contact Directory',
    badge: 'Accounts',
    tone: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
    description:
      'Maintain structured B2B company profiles, domain matching, contact records, and lifecycle history in one shared workspace.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21"
      />
    ),
  },
  {
    title: 'Lead & Opportunity Pipeline',
    badge: 'Pipeline',
    tone: 'bg-sky-50 text-sky-700 ring-sky-100',
    description:
      'Track enquiries from initial capture through qualification, proposal, negotiation, and final conversion or closure.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z"
      />
    ),
  },
  {
    title: 'Visitor Intent Signals',
    badge: '0–80 Scoring',
    tone: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    description:
      'Capture product, pricing, brochure, and contact-form engagement and associate anonymous visits once a contact is identified.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
      />
    ),
  },
  {
    title: 'Campaign Attribution',
    badge: 'Marketing',
    tone: 'bg-violet-50 text-violet-700 ring-violet-100',
    description:
      'Organize targeted marketing campaigns with dynamic account audiences, historical membership logs, and enquiry tracking.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"
      />
    ),
  },
  {
    title: 'Tasks & Reminders',
    badge: 'Asia/Kolkata',
    tone: 'bg-amber-50 text-amber-800 ring-amber-100',
    description:
      'Coordinate follow-up work across sales teams with due-date reminders and real-time notification delivery.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
      />
    ),
  },
  {
    title: 'Role-Scoped Analytics',
    badge: 'RBAC',
    tone: 'bg-slate-100 text-slate-700 ring-slate-200',
    description:
      'Provide tailored visibility for Sales Representatives, Sales Managers, Marketing Managers, and Platform Admins.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"
      />
    ),
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Capture intent across public touchpoints',
    detail:
      'Every visit to your homepage, product overview, pricing page, or brochure records structured activity against a consistent visitor session.',
  },
  {
    step: '02',
    title: 'Identify accounts & compute raw intent score',
    detail:
      'Submitting the contact form resolves domains cleanly to Company and Contact records, backfilling prior anonymous activity into the account timeline.',
  },
  {
    step: '03',
    title: 'Route leads, tasks, and campaign attribution',
    detail:
      'Qualified enquiries link to active campaign audiences while teams receive real-time alerts and scheduled follow-up reminders.',
  },
];

export function HomePage() {
  usePublicPageTracking({
    eventType: 'homepage_visit',
    page: '/',
    metadata: { landingSection: 'hero' },
  });

  return (
    <div className="space-y-16 pb-16">
      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(79,70,229,0.28),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(16,185,129,0.12),_transparent_50%)]"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                B2B Sales &amp; Marketing Intelligence
              </div>

              <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-5xl sm:leading-[1.1]">
                Connect account engagement signals with your sales and marketing workflow.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Insyra brings company and contact management, visitor intent tracking, campaign
                attribution, follow-up tasks, and role-scoped analytics into one unified platform.
              </p>

              <div className="mt-8 flex flex-wrap gap-2.5">
                <Link
                  to="/product"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-white shadow-lg shadow-indigo-950/50 transition-all hover:bg-indigo-500"
                >
                  <span>Explore Product</span>
                  <span aria-hidden="true">&rarr;</span>
                </Link>
                <Link
                  to="/pricing"
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-white backdrop-blur-xs transition-colors hover:bg-white/10"
                >
                  View Pricing
                </Link>
                <Link
                  to="/contact"
                  className="rounded-xl border border-indigo-400/30 bg-indigo-950/60 px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-indigo-200 transition-colors hover:bg-indigo-900/60"
                >
                  Contact Sales
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap gap-2 border-t border-white/10 pt-6 text-xs font-medium text-slate-300">
                <span className="rounded-md bg-white/5 px-2.5 py-1 ring-1 ring-white/10">
                  0–80 Raw Intent Scoring
                </span>
                <span className="rounded-md bg-white/5 px-2.5 py-1 ring-1 ring-white/10">
                  Role-Scoped CRM Access
                </span>
                <span className="rounded-md bg-white/5 px-2.5 py-1 ring-1 ring-white/10">
                  Real-Time Socket.IO Alerts
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-white/15 bg-slate-900/70 shadow-2xl shadow-indigo-950/60">
                <img
                  src={heroPlatformImg}
                  alt="Insyra platform architecture connecting account engagement signals and CRM workflows"
                  className="aspect-video w-full object-cover"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-900/90 px-4 py-3 text-xs text-slate-300">
                  <span className="font-medium text-white">Unified Intent Signal Model</span>
                  <span className="tabular-nums text-indigo-300">
                    Home +5 · Product +10 · Pricing +20 · Brochure +15 · Enquiry +30
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="grid items-center lg:grid-cols-12">
            <div className="border-b border-slate-200 bg-slate-50 lg:col-span-6 lg:border-r lg:border-b-0">
              <img
                src={signalsFlowImg}
                alt="Insyra signal pipeline merging visitor visits into one unified account timeline"
                className="aspect-video w-full object-cover lg:aspect-[16/11]"
              />
            </div>

            <div className="p-6 sm:p-10 lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                How Insyra Works
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                From anonymous visit to coordinated follow-up
              </h2>
              <div className="mt-6 space-y-5">
                {WORKFLOW_STEPS.map((item) => (
                  <div key={item.step} className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-bold tabular-nums text-indigo-700 ring-1 ring-indigo-100">
                      {item.step}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Capabilities
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Core Platform Capabilities
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Built for aligned B2B revenue teams on one unified MERN and Socket.IO workspace.
          </p>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <div
              key={item.title}
              className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-3">
                <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${item.tone}`}>
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    {item.icon}
                  </svg>
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {item.badge}
                </span>
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900 group-hover:text-indigo-700">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-slate-950 text-white shadow-xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="p-8 sm:p-10 lg:col-span-8">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Get Started with Insyra
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                Align marketing attribution and sales execution in one place.
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Review our platform overview brochure, request pricing details from our team, or sign
                in to your approved Insyra CRM workspace.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  to="/brochure"
                  className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                >
                  Download Brochure
                </Link>
                <Link
                  to="/contact"
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-500"
                >
                  Speak with Our Team
                </Link>
              </div>
            </div>
            <div className="hidden h-full lg:col-span-4 lg:block">
              <img
                src={workspaceVisualImg}
                alt="Insyra collaborative revenue workspace visual"
                className="h-full max-h-72 w-full object-cover opacity-90"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
