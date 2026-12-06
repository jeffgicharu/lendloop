import type { ReactNode } from "react";

export function PageHeader({ title, intro, action }: { title: string; intro?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-4xl font-bold sm:text-[2.75rem]">{title}</h1>
        {intro && <p className="mt-2 text-lg text-ink-soft">{intro}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="pegboard rounded-[1.75rem] border border-dashed border-line-strong px-6 py-14 text-center">
      <div className="mx-auto max-w-md rounded-2xl bg-card/90 px-6 py-6">
        <h2 className="text-xl font-semibold">{title}</h2>
        {children && <div className="mt-2 text-ink-soft">{children}</div>}
        {action && <div className="mt-5 flex justify-center">{action}</div>}
      </div>
    </div>
  );
}

export function SectionHeading({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <h2 className="mb-4 flex items-baseline gap-3 text-xl font-semibold">
      {children}
      {count !== undefined && <span className="label-mono text-muted">{count}</span>}
    </h2>
  );
}
