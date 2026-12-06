import { categoryLabel } from "@convex/lib/catalog";
import type { ReactNode } from "react";
import { TrustedBadge } from "@/components/ui/Badge";
import { daysInclusive, formatRange } from "@/lib/format";
import { ActivityTimeline } from "./ActivityTimeline";
import { LoanStatusBadge } from "./LoanStatusBadge";
import type { LoanView, Perspective } from "./types";

export function LoanCard({ loan, perspective, actions }: { loan: LoanView; perspective: Perspective; actions?: ReactNode }) {
  const other = loan.counterpart;
  const days = daysInclusive(loan.startDate, loan.endDate);

  return (
    <li
      className={`animate-rise rounded-2xl border bg-card p-5 shadow-[var(--shadow-tag)] sm:p-6 ${
        loan.overdue ? "border-danger/40" : "border-line"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {loan.tool.category && <p className="label-mono text-tag-ink">{categoryLabel(loan.tool.category)}</p>}
          <h3 className="mt-1 text-xl leading-tight font-semibold">{loan.tool.name}</h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-ink-soft">
            {perspective === "borrower" ? (
              <>
                From <span className="font-medium text-ink">{other.firstName}</span>
                {other.trustedLender && <TrustedBadge />}
              </>
            ) : loan.status === "pending" ? (
              <>
                <span className="font-medium text-ink">{other.firstName}</span> wants to borrow it
              </>
            ) : loan.status === "approved" || loan.status === "returned" ? (
              <>
                Lent to <span className="font-medium text-ink">{other.firstName}</span>
              </>
            ) : (
              <>
                Requested by <span className="font-medium text-ink">{other.firstName}</span>
              </>
            )}
          </p>
        </div>
        <LoanStatusBadge loan={loan} perspective={perspective} />
      </div>

      <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="label-mono pt-0.5 text-muted">Dates</dt>
        <dd className="text-ink">
          {formatRange(loan.startDate, loan.endDate)}{" "}
          <span className="text-muted">
            ({days} {days === 1 ? "day" : "days"})
          </span>
        </dd>
        {loan.note && (
          <>
            <dt className="label-mono pt-0.5 text-muted">Note</dt>
            <dd className="text-ink-soft">&ldquo;{loan.note}&rdquo;</dd>
          </>
        )}
        {other.email && (
          <>
            <dt className="label-mono pt-0.5 text-muted">Contact</dt>
            <dd>
              <a
                href={`mailto:${other.email}`}
                className="font-medium text-forest underline decoration-forest/40 underline-offset-4 hover:decoration-forest"
              >
                {other.email}
              </a>
              <span className="text-muted"> · shared while the loan is active</span>
            </dd>
          </>
        )}
      </dl>

      {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}

      <ActivityTimeline items={loan.activity} perspective={perspective} counterpartName={other.firstName} />
    </li>
  );
}
