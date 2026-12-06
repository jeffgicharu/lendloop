"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { useProfile } from "@/components/app/AppShell";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { formatRange } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import { LoanCard } from "./LoanCard";
import { LoanSections, LoansSkeleton } from "./LoanSections";
import type { LoanView } from "./types";

export function MyRequests() {
  const { ready } = useProfile();
  const loans = useQuery(api.loans.myRequests, ready ? {} : "skip");
  const [cancelling, setCancelling] = useState<LoanView | null>(null);

  return (
    <>
      <PageHeader
        title="My requests"
        intro="Things you've asked to borrow. You'll get an email when the owner answers, and a reminder if a loan runs late."
      />

      {loans === undefined ? (
        <LoansSkeleton />
      ) : loans.length === 0 ? (
        <EmptyState
          title="You haven't asked for anything yet"
          action={
            <Link href="/tools" className={buttonClasses("primary")}>
              Browse the board
            </Link>
          }
        >
          Find a tool on the board and pick the dates you need.
        </EmptyState>
      ) : (
        <LoanSections
          sections={[
            {
              title: "With you now",
              loans: loans
                .filter((l) => l.status === "approved" && l.started)
                .sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.endDate.localeCompare(b.endDate)),
            },
            { title: "Coming up", loans: loans.filter((l) => l.status === "approved" && !l.started) },
            { title: "Waiting for a reply", loans: loans.filter((l) => l.status === "pending") },
            { title: "History", loans: loans.filter((l) => ["declined", "cancelled", "returned"].includes(l.status)) },
          ]}
          render={(loan) => (
            <LoanCard
              key={loan.id}
              loan={loan}
              perspective="borrower"
              actions={
                loan.status === "pending" || (loan.status === "approved" && !loan.started) ? (
                  <Button variant="secondary" size="sm" onClick={() => setCancelling(loan)}>
                    {loan.status === "pending" ? "Withdraw request" : "Cancel loan"}
                  </Button>
                ) : undefined
              }
            />
          )}
        />
      )}

      <CancelDialog loan={cancelling} onClose={() => setCancelling(null)} />
    </>
  );
}

function CancelDialog({ loan, onClose }: { loan: LoanView | null; onClose: () => void }) {
  const cancel = useMutation(api.loans.cancel);
  const action = useAction(cancel);
  const toast = useToast();
  return (
    <ConfirmDialog
      open={loan !== null}
      title={loan?.status === "approved" ? "Cancel this loan?" : "Withdraw this request?"}
      body={
        loan && (
          <p>
            {loan.counterpart.firstName} will be told you no longer need the {loan.tool.name} for{" "}
            {formatRange(loan.startDate, loan.endDate)}.
          </p>
        )
      }
      confirmLabel={loan?.status === "approved" ? "Cancel loan" : "Withdraw request"}
      pending={action.pending}
      error={action.error}
      onClose={() => {
        action.setError(null);
        onClose();
      }}
      onConfirm={async () => {
        if (loan && (await action.run({ loanId: loan.id }))) {
          toast(`${loan.counterpart.firstName} has been told.`);
          onClose();
        }
      }}
    />
  );
}
