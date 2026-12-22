import { RefreshCw } from 'lucide-react';

export function LoadError({ subject, retry }: { subject: string; retry: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-sm">
      <span>Could not load {subject}.</span>
      <button type="button" onClick={retry}
        className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-soft)] px-3 py-2 font-semibold text-[var(--brand-ink)] hover:underline">
        <RefreshCw size={15} aria-hidden="true" /> Try again
      </button>
    </div>
  );
}
