import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { rangesOverlap } from "../lib/dates";

export type Availability =
  | { state: "available"; nextBookedFrom?: string }
  | { state: "on_loan"; until: string; overdue: boolean };

export async function approvedLoansFor(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
}

/**
 * A loan that has started and not been returned keeps the tool out, even past
 * its end date. Future approved loans are bookings, not absences.
 */
export function availabilityFrom(approved: Doc<"loans">[], today: string): Availability {
  const out = approved.find((loan) => loan.startDate <= today);
  if (out) {
    return { state: "on_loan", until: out.endDate, overdue: out.endDate < today };
  }
  const upcoming = approved
    .filter((loan) => loan.startDate > today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return upcoming ? { state: "available", nextBookedFrom: upcoming.startDate } : { state: "available" };
}

export async function toolAvailability(ctx: QueryCtx, toolId: Id<"tools">, today: string) {
  return availabilityFrom(await approvedLoansFor(ctx, toolId), today);
}

/**
 * Approved loans that clash with the given dates. An overdue loan is treated as
 * running until today, because the tool has not come back yet.
 */
export function clashingLoans(
  approved: Doc<"loans">[],
  range: { startDate: string; endDate: string },
  today: string,
  excludeId?: Id<"loans">,
) {
  return approved.filter((loan) => {
    if (loan._id === excludeId) return false;
    const effectiveEnd = loan.endDate < today ? today : loan.endDate;
    return rangesOverlap({ startDate: loan.startDate, endDate: effectiveEnd }, range);
  });
}
