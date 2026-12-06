"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useProfile } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, PageHeader, SectionHeading } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/errors";
import { formatRange, timeAgo } from "@/lib/format";
import { useNow } from "@/lib/useNow";

type AdminLoan = FunctionReturnType<typeof api.loans.all>[number];
type Lender = FunctionReturnType<typeof api.users.lenders>[number];

/**
 * Admin tools. The page checks the role to decide what to show; the Convex
 * functions behind it check it again and refuse anyone else.
 */
export function AdminPanel() {
  const { me, ready } = useProfile();
  const isAdmin = ready && me?.role === "admin";
  const lenders = useQuery(api.users.lenders, isAdmin ? {} : "skip");
  const loans = useQuery(api.loans.all, isAdmin ? {} : "skip");

  if (!ready) return <TableSkeleton />;
  if (!isAdmin) {
    return (
      <EmptyState title="Admins only">
        This page is for LendLoop admins. If you need access, ask an existing admin.
      </EmptyState>
    );
  }

  return (
    <>
      <PageHeader
        title="Admin"
        intro="Every loan in the neighbourhood, and the lenders who've earned a Trusted Lender badge. Remove a listing from its card on the board."
      />
      <div className="space-y-14">
        <section aria-labelledby="lenders-heading">
          <div id="lenders-heading">
            <SectionHeading count={lenders?.length}>Neighbours</SectionHeading>
          </div>
          {lenders === undefined ? <TableSkeleton /> : <LendersTable lenders={lenders} />}
        </section>
        <section aria-labelledby="loans-heading">
          <div id="loans-heading">
            <SectionHeading count={loans?.length}>All loans</SectionHeading>
          </div>
          {loans === undefined ? (
            <TableSkeleton />
          ) : loans.length === 0 ? (
            <p className="text-muted">No loans yet.</p>
          ) : (
            <LoansTable loans={loans} />
          )}
        </section>
      </div>
    </>
  );
}

function LendersTable({ lenders }: { lenders: Lender[] }) {
  return (
    <TableFrame>
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead>
          <tr className="border-b border-line">
            <Th>Name</Th>
            <Th>Listings</Th>
            <Th>Loans completed</Th>
            <Th>Trusted Lender</Th>
          </tr>
        </thead>
        <tbody>
          {lenders.map((lender) => (
            <tr key={lender.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3 font-medium text-ink">
                {lender.name} {lender.role === "admin" && <Badge tone="slate">Admin</Badge>}
              </td>
              <td className="px-4 py-3 tabular-nums">{lender.listings}</td>
              <td className="px-4 py-3 tabular-nums">{lender.completedLoans}</td>
              <td className="px-4 py-2">
                <TrustedSwitch userId={lender.id} name={lender.name} trusted={lender.trustedLender} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}

function TrustedSwitch({ userId, name, trusted }: { userId: Id<"users">; name: string; trusted: boolean }) {
  const setTrusted = useMutation(api.users.setTrustedLender);
  const [pending, setPending] = useState(false);
  const toast = useToast();

  async function toggle() {
    setPending(true);
    try {
      await setTrusted({ userId, trusted: !trusted });
      toast(trusted ? `${name} is no longer a Trusted Lender.` : `${name} is now a Trusted Lender.`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={trusted}
      aria-label={`Trusted Lender: ${name}`}
      disabled={pending}
      onClick={toggle}
      className="group inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-full pr-2 disabled:cursor-wait disabled:opacity-60"
    >
      <span
        className={`relative h-6 w-11 rounded-full border transition-colors ${
          trusted ? "border-forest bg-forest" : "border-line-strong bg-paper-deep"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-[1.125rem] rounded-full bg-white shadow transition-transform duration-150 ${
            trusted ? "translate-x-5" : ""
          }`}
        />
      </span>
      <span className="text-sm font-medium text-ink-soft">{trusted ? "Trusted" : "Not yet"}</span>
    </button>
  );
}

const STATUS_LABEL: Record<AdminLoan["status"], string> = {
  pending: "Pending",
  approved: "On loan",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

function LoansTable({ loans }: { loans: AdminLoan[] }) {
  const now = useNow();
  return (
    <TableFrame>
      <table className="w-full min-w-[52rem] text-left text-sm">
        <thead>
          <tr className="border-b border-line">
            <Th>Tool</Th>
            <Th>Lender</Th>
            <Th>Borrower</Th>
            <Th>Dates</Th>
            <Th>Status</Th>
            <Th>Latest automation</Th>
          </tr>
        </thead>
        <tbody>
          {loans.map((loan) => {
            const latest = loan.activity[0];
            return (
              <tr key={loan.id} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-3 font-medium text-ink">{loan.toolName}</td>
                <td className="px-4 py-3">{loan.lenderName}</td>
                <td className="px-4 py-3">{loan.borrowerName}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatRange(loan.startDate, loan.endDate)}</td>
                <td className="px-4 py-3">
                  <Badge tone={loan.overdue ? "danger" : loan.status === "approved" ? "amber" : loan.status === "pending" ? "slate" : "neutral"}>
                    {loan.overdue ? "Overdue" : STATUS_LABEL[loan.status]}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-ink-soft">
                  {latest ? (
                    <span className={latest.status === "failed" || latest.status === "undeliverable" ? "text-danger" : undefined}>
                      {describeLatest(latest)} · <span className="text-muted">{timeAgo(latest.at, now)}</span>
                    </span>
                  ) : (
                    <span className="text-muted">None</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableFrame>
  );
}

function describeLatest(item: AdminLoan["activity"][number]) {
  if (item.status === "queued") return "Email queued";
  if (item.status === "undeliverable") return "Couldn't reach the mailer";
  const kind = item.kind === "overdue_reminder" ? "Reminder" : "Email";
  const to = "recipient" in item && item.recipient === "borrower" ? "borrower" : "owner";
  return item.status === "sent" ? `${kind} sent to ${to}` : `${kind} to ${to} failed`;
}

function TableFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card shadow-[var(--shadow-tag)]" tabIndex={0} role="region" aria-label="Scrollable table">
      {children}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th scope="col" className="label-mono px-4 py-3 font-medium text-muted">
      {children}
    </th>
  );
}

function TableSkeleton() {
  return <div aria-hidden="true" className="h-40 animate-pulse rounded-2xl bg-paper-deep" />;
}
