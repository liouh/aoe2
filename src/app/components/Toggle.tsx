interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}

export function Toggle({ label, checked, onChange, className = "" }: ToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className={`inline-flex h-8 w-fit items-center gap-2 rounded-full border border-[color:var(--border-subtle)] bg-[color:var(--panel)]/90 px-3 py-1.5 text-xs font-medium backdrop-blur-sm transition hover:bg-[color:var(--panel-strong)] cursor-pointer select-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)] outline-none ${
        checked
          ? "text-[color:var(--foreground)]"
          : "text-[color:var(--muted)] hover:text-[color:var(--foreground)]"
      } ${className}`}
    >
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border transition-colors ${
          checked
            ? "border-[color:var(--accent)] bg-[color:var(--accent)] text-white"
            : "border-[color:var(--muted)]/50 bg-transparent"
        }`}
      >
        {checked && (
          <svg
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-2.5 w-2.5"
          >
            <path d="M2.5 6.2 5 8.7 9.5 3.5" />
          </svg>
        )}
      </span>
      {label}
    </button>
  );
}
