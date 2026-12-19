/** Our own mark: a level beam and a centre-of-pressure dot. No Nintendo imagery. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect x="2" y="17" width="28" height="7" rx="3.5" fill="currentColor" opacity="0.35" />
      <circle cx="16" cy="11" r="5" fill="currentColor" />
    </svg>
  );
}
