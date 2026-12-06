import { categoryLabel, conditionLabel } from "@convex/lib/catalog";
import type { ReactNode } from "react";

type Props = {
  name: string;
  category: string;
  condition: string;
  description: string;
  meta?: ReactNode;
  status: ReactNode;
  actions?: ReactNode;
  index?: number;
};

/**
 * A tool drawn as a hang tag: chamfered top, punched hole, category stamped in
 * mono, and a perforated line above the status and actions.
 */
export function ToolTag({ name, category, condition, description, meta, status, actions, index = 0 }: Props) {
  return (
    <li
      className="group animate-rise drop-shadow-[0_10px_14px_rgb(29_26_21/0.10)] transition-[translate,filter] duration-200 hover:-translate-y-0.5 hover:drop-shadow-[0_16px_20px_rgb(29_26_21/0.16)] motion-reduce:hover:translate-y-0"
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
    >
      <div className="tag-shape h-full bg-line p-px">
        <article className="tag-shape relative flex h-full flex-col bg-card px-5 pt-9 pb-5">
          <span aria-hidden="true" className="tag-hole !top-3.5 !left-1/2 -translate-x-1/2" />
          <p className="label-mono text-tag-ink">{categoryLabel(category)}</p>
          <h3 className="mt-1.5 text-[1.35rem] leading-tight font-semibold">{name}</h3>
          <p className="mt-1 text-sm text-muted">
            {conditionLabel(condition)} condition
          </p>
          {meta && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">{meta}</div>}
          {description && <p className="mt-3 line-clamp-3 text-[0.95rem] text-ink-soft">{description}</p>}

          <div className="mt-auto pt-5">
            <div aria-hidden="true" className="mb-4 border-t-2 border-dotted border-line" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>{status}</div>
              {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
            </div>
          </div>
        </article>
      </div>
    </li>
  );
}
