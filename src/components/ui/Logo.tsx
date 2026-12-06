/** A hang tag looped onto a ring: the LendLoop mark. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="13" cy="13" r="9" fill="none" stroke="var(--color-ink)" strokeWidth="3" />
      <path d="M17 17.5l5.5-2.5 13 13a2 2 0 0 1 0 2.8l-5.7 5.7a2 2 0 0 1-2.8 0l-13-13z" fill="var(--color-tag)" />
      <circle cx="21.6" cy="21.6" r="1.9" fill="var(--color-paper)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark />
      <span className="font-display text-xl font-bold tracking-tight text-ink">LendLoop</span>
    </span>
  );
}
