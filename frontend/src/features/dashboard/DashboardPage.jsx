import { useAuth } from '../../hooks/useAuth.js';

export function DashboardPage() {
  const { user, socketStatus, socketError } = useAuth();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Welcome back, {user?.name}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          You are signed in to MarketPulse CRM with an active cookie-backed session.
        </p>
      </div>

      <section
        aria-label="Session overview"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Authenticated User
          </p>
          <p className="mt-2 text-lg font-semibold text-slate-900">{user?.name}</p>
          <p className="mt-0.5 text-sm text-slate-600">{user?.email}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Assigned Role
          </p>
          <p className="mt-2 text-lg font-semibold text-indigo-700">{user?.role}</p>
          <p className="mt-0.5 text-sm text-slate-600">Status: {user?.status}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2 lg:col-span-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Socket.IO Session
          </p>
          <p className="mt-2 text-lg font-semibold capitalize text-slate-900">
            {socketStatus}
          </p>
          <p className="mt-0.5 text-sm text-slate-600">
            {socketError || 'Using httpOnly session cookie authentication.'}
          </p>
        </div>
      </section>
    </div>
  );
}
