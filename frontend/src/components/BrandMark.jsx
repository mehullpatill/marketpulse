/**
 * Minimal geometric prism mark representing Insyra's unified signal-to-CRM workflow.
 */
export function BrandMark({ className = 'h-7 w-7', dark = false }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-lg shadow-sm ${
        dark
          ? 'bg-indigo-500/20 ring-1 ring-indigo-400/40'
          : 'bg-gradient-to-br from-indigo-600 to-slate-900'
      } ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-4 w-4"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
          stroke="#A5B4FC"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="2" fill="#34D399" />
      </svg>
    </span>
  );
}
