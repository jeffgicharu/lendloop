import { Badge } from "@/components/ui/Badge";
import { formatDay } from "@/lib/format";
import type { LoanView, Perspective } from "./types";

export function LoanStatusBadge({ loan, perspective }: { loan: LoanView; perspective: Perspective }) {
  switch (loan.status) {
    case "pending":
      return <Badge tone="slate">{perspective === "lender" ? "Needs your answer" : "Waiting for a reply"}</Badge>;
    case "approved":
      if (loan.overdue) return <Badge tone="danger">Overdue · was due {formatDay(loan.endDate)}</Badge>;
      if (loan.started) return <Badge tone="amber">On loan · due {formatDay(loan.endDate)}</Badge>;
      return <Badge tone="forest">Approved · starts {formatDay(loan.startDate)}</Badge>;
    case "declined":
      if (loan.closedReason === "dates_taken") return <Badge>Declined · dates taken</Badge>;
      if (loan.closedReason === "listing_removed") return <Badge>Listing removed</Badge>;
      return <Badge>Declined</Badge>;
    case "cancelled":
      return <Badge>{loan.closedReason === "listing_removed" ? "Cancelled · listing removed" : "Cancelled"}</Badge>;
    case "returned":
      return <Badge tone="forest">Returned</Badge>;
  }
}
