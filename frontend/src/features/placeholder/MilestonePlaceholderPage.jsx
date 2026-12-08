export function MilestonePlaceholderPage({ title }) {
  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
        Scheduled Milestone
      </span>
      <h1 className="mt-3 text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">
        This workspace module is intentionally deferred to a subsequent frontend milestone.
        Navigation visibility reflects your role permissions while backend authorization
        remains the source of truth.
      </p>
    </div>
  );
}
