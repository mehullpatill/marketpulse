import { useState } from 'react';
import { Link } from 'react-router-dom';
import { trackPublicEvent, trackReturningSessionIfNeeded } from '../../services/trackingClient.js';

const BROCHURE_CONTENT = [
  'MarketPulse — B2B Sales & Marketing Intelligence Platform',
  '==========================================================',
  '',
  'Overview:',
  'MarketPulse connects company and contact management, lead pipelines,',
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
        brochureId: 'marketpulse-overview-v1',
        brochureTitle: 'MarketPulse Platform Overview',
      },
    });

    try {
      const blob = new Blob([BROCHURE_CONTENT], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'marketpulse-platform-overview.txt';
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
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Brochure</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
          MarketPulse Platform Overview
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Download our concise platform overview covering account management, visitor intent
          signals, campaign tracking, and role-based workflows.
        </p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6">
          <h2 className="text-sm font-semibold text-slate-900">What&apos;s inside</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>• Summary of CRM &amp; marketing modules</li>
            <li>• How visitor intent signals connect to account records</li>
            <li>• Role visibility across Sales, Marketing, and Admin teams</li>
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownload}
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              Download Brochure
            </button>
            <Link
              to="/contact"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Ask a Question
            </Link>
          </div>

          {downloaded && (
            <p
              role="status"
              className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800"
            >
              Your MarketPulse overview brochure download has started.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
