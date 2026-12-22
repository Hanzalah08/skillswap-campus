export function BrandMark({ className = 'size-10' }: { className?: string }) {
  return (
    <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        className={className}
      >
        <rect width="40" height="40" rx="12" fill="var(--accent-primary)" />
        <path d="M0 24 40 10v18a12 12 0 0 1-12 12H12A12 12 0 0 1 0 28Z" fill="black" opacity=".14" />
        <g fill="none" stroke="var(--accent-foreground)" strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18a6 6 0 0 1 6-6h15m-5-5 5 5-5 5" />
          <path d="M31 22a6 6 0 0 1-6 6H10m5 5-5-5 5-5" />
        </g>
      </svg>
  );
}
