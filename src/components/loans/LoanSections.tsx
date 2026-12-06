import type { ReactNode } from "react";
import { SectionHeading } from "@/components/ui/PageHeader";
import type { LoanView } from "./types";

export type Section = { title: string; loans: LoanView[]; empty?: string };

/** Renders non-empty groups of loans in order; `render` draws each card. */
export function LoanSections({ sections, render }: { sections: Section[]; render: (loan: LoanView) => ReactNode }) {
  return (
    <div className="space-y-12">
      {sections
        .filter((section) => section.loans.length > 0)
        .map((section) => (
          <section key={section.title} aria-label={section.title}>
            <SectionHeading count={section.loans.length}>{section.title}</SectionHeading>
            <ul className="grid gap-5 lg:grid-cols-2">{section.loans.map(render)}</ul>
          </section>
        ))}
    </div>
  );
}

export function LoansSkeleton() {
  return (
    <ul aria-hidden="true" className="grid gap-5 lg:grid-cols-2">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="h-56 animate-pulse rounded-2xl bg-paper-deep" />
      ))}
    </ul>
  );
}
