"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { useProfile } from "@/components/app/AppShell";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormError } from "@/components/ui/Field";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { formatRange } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import { LoanCard } from "./LoanCard";
import { LoanSections, LoansSkeleton } from "./LoanSections";
import type { LoanView } from "./types";

export function IncomingRequests() {
  const { ready } = useProfile();
  const loans = useQuery(api.loans.incoming, ready ? {} : "skip");
  const [declining, setDeclining] = useState<LoanView | null>(null);

  return (
    <>
      <PageHeader
        title="Incoming requests"
        intro="Neighbours asking to borrow your tools. Approving one declines any other requests for the same dates."
      />

      {loans === undefined ? (
        <LoansSkeleton />
      ) : loans.length === 0 ? (
        <EmptyState
          title="No requests yet"
          action={
            <Link href="/listings" className={buttonClasses("secondary")}>
              Go to my listings
            </Link>
          }
        >
          When someone asks to borrow one of your tools, it shows up here and you get an email.
        </EmptyState>
      ) : (
        <LoanSections
          sections={[
            { title: "Needs your answer", loans: loans.filter((l) => l.status === "pending") },
            {
              title: "Out on loan",
              loans: loans
                .filter((l) => l.status === "approved" && l.started)
                .sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.endDate.localeCompare(b.endDate)),
            },
            { title: "Coming up", loans: loans.filter((l) => l.status === "approved" && !l.started) },
            { title: "History", loans: loans.filter((l) => ["declined", "cancelled", "returned"].includes(l.status)) },
          ]}
          render={(loan) => (
            <LoanCard
              key={loan.id}
              loan={loan}
              perspective="lender"
              actions={<LenderActions loan={loan} onDecline={() => setDeclining(loan)} />}
            />
          )}
        />
      )}

      <DeclineDialog loan={declining} onClose={() => setDeclining(null)} />
    </>
  );
}

function LenderActions({ loan, onDecline }: { loan: LoanView; onDecline: () => void }) {
  const approve = useAction(useMutation(api.loans.approve));
  const markReturned = useAction(useMutation(api.loans.markReturned));
  const toast = useToast();

  if (loan.status === "pending") {
    return (
      <div className="w-full space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            pending={approve.pending}
            onClick={async () => {
              if (await approve.run({ loanId: loan.id })) toast(`Approved. ${loan.counterpart.firstName} will get an email.`);
            }}
          >
            Approve
          </Button>
          <Button variant="secondary" size="sm" onClick={onDecline}>
            Decline
          </Button>
        </div>
        <FormError message={approve.error} />
      </div>
    );
  }

  if (loan.status === "approved" && loan.started) {
    return (
      <div className="w-full space-y-3">
        <Button
          size="sm"
          pending={markReturned.pending}
          onClick={async () => {
            if (await markReturned.run({ loanId: loan.id })) toast(`${loan.tool.name} marked as returned.`);
          }}
        >
          Mark as returned
        </Button>
        <FormError message={markReturned.error} />
      </div>
    );
  }

  return null;
}

function DeclineDialog({ loan, onClose }: { loan: LoanView | null; onClose: () => void }) {
  const decline = useMutation(api.loans.decline);
  const action = useAction(decline);
  const toast = useToast();
  return (
    <ConfirmDialog
      open={loan !== null}
      title="Decline this request?"
      body={
        loan && (
          <p>
            {loan.counterpart.firstName} will get an email saying the {loan.tool.name} isn&rsquo;t available for{" "}
            {formatRange(loan.startDate, loan.endDate)}.
          </p>
        )
      }
      confirmLabel="Decline request"
      pending={action.pending}
      error={action.error}
      onClose={() => {
        action.setError(null);
        onClose();
      }}
      onConfirm={async () => {
        if (loan && (await action.run({ loanId: loan.id }))) {
          toast("Request declined.");
          onClose();
        }
      }}
    />
  );
}
