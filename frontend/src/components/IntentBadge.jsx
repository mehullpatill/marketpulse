const TIER_STYLES = {
  High: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Medium: 'bg-amber-50 text-amber-800 border-amber-200',
  Low: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function IntentBadge({ score = 0, tier = 'Low' }) {
  const style = TIER_STYLES[tier] || TIER_STYLES.Low;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}
    >
      <span>{score}/80</span>
      <span>{tier}</span>
    </span>
  );
}
