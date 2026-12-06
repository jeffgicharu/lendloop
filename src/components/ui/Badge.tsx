import type { ReactNode } from "react";

type Tone = "forest" | "amber" | "danger" | "slate" | "neutral" | "tag";

const tones: Record<Tone, string> = {
  forest: "bg-forest-soft text-forest",
  amber: "bg-amber-soft text-amber",
  danger: "bg-danger-soft text-danger",
  slate: "bg-slate-soft text-slate",
  neutral: "bg-paper-deep text-ink-soft",
  tag: "bg-tag-soft text-tag-ink",
};

/** Status pills always carry a word as well as a colour, so meaning never relies on colour alone. */
export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>
      {icon}
      {children}
    </span>
  );
}

export function TrustedBadge() {
  return (
    <Badge
      tone="tag"
      icon={
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-3.5" fill="currentColor">
          <path d="M10 1.5l2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L10 18.5l-2.2-1.6-2.7.1-.9-2.6-2.2-1.6.8-2.6-.8-2.6 2.2-1.6.9-2.6 2.7.1z" opacity=".25" />
          <path d="M8.6 13.2L5.8 10.4l1.1-1.1 1.7 1.7 4.4-4.4 1.1 1.1z" />
        </svg>
      }
    >
      Trusted Lender
    </Badge>
  );
}
