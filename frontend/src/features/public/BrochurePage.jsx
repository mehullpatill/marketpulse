import { useState } from 'react';
import { Link } from 'react-router-dom';
import signalsFlowImg from '../../assets/insyra-signals-flow.jpg';
import { trackPublicEvent, trackReturningSessionIfNeeded } from '../../services/trackingClient.js';

const BROCHURE_CONTENT = [
  'Insyra — B2B Sales & Marketing Intelligence Platform',
  '=====================================================',
  '',
  'Overview:',
  'Insyra connects company and contact management, lead pipelines,',
  'public visitor intent tracking, campaign attribution, follow-up tasks,',
  'and role-scoped analytics in a single unified platform.',
  '',
  'Core Capabilities:',
  '- Account & Contact Directory with domain-based matching',
  '- Lead & Opportunity Pipeline with notes and campaign attribution',
  '- Public Visitor Intent Tracking & Enquiry Identification',
  '- Scheduled Task Reminders & Real-Time Notifications',
  '- Role-Scoped Dashboards for Sales, Marketing, and Admin teams',
  '',
  'Contact our team via /contact to discuss your deployment.',
].join('\n');

export function BrochurePage() {
  const [downloaded, setDownloaded] = useState(false);

  async function handleDownload() {
    trackReturningSessionIfNeeded({
      targetEventType: 'brochure_download',
      page: '/brochure',
    });
    await trackPublicEvent({
      eventType: 'brochure_download',
      page: '/brochure',
      metadata: {
        brochureId: 'insyra-overview-v1',
        brochureTitle: 'Insyra Platform Overview',
      },
    });

    try {
      const blob = new Blob([BROCHURE_CONTENT], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'insyra-platform-overview.txt';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch {
      // Fallback safely in non-DOM test environments
    }

    setDownloaded(true);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="border-b border-slate-200 bg-slate-50 lg:col-span-5 lg:border-r lg:border-b-0">
            <img
              src={signalsFlowImg}
              alt="Insyra platform overview architecture"
              className="aspect-video h-full w-full object-cover"
            />
          </div>

          <div className="p-8 sm:p-10 lg:col-span-7">
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-700 ring-1 ring-indigo-100">
              Brochure
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
              Insyra Platform Overview
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Download our concise platform overview covering account management, visitor intent
              signals, campaign tracking, and role-based workflows.
            </p>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/80 p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-900">
                What&apos;s inside
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>Summary of CRM &amp; marketing modules</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>How visitor intent signals connect to account records</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                  <span>Role visibility across Sales, Marketing, and Admin teams</span>
                </li>
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
                >
                  Download Brochure
                </button>
                <Link
                  to="/contact"
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Ask a Question
                </Link>
              </div>

              {downloaded && (
                <p
                  role="status"
                  className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800"
                >
                  Your Insyra overview brochure download has started.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
