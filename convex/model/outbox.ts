import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { NotificationEvent } from "../lib/validators";

/**
 * Each event happens at most once per loan (a request is created once, approved
 * once, ...), so the event name and loan id together make a stable idempotency
 * key. n8n uses it to drop duplicate deliveries and to key its write-back.
 */
export function notificationEventId(event: NotificationEvent, loanId: Id<"loans">) {
  return `loan:${loanId}:${event}`;
}

/** Who should hear about an event. A cancellation goes to whoever didn't cancel. */
export function recipientFor(event: NotificationEvent, loan: Doc<"loans">): "lender" | "borrower" {
  switch (event) {
    case "request.created":
      return "lender";
    case "request.cancelled":
      return loan.closedBy === loan.borrowerId ? "lender" : "borrower";
    case "request.approved":
    case "request.declined":
    case "loan.returned":
      return "borrower";
  }
}

/**
 * Called inside the mutation that changes the loan, so the outbox row commits
 * (or rolls back) together with the state change. Delivery happens in an
 * action scheduled by the same transaction.
 */
export async function enqueueNotification(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  event: NotificationEvent,
) {
  const eventId = notificationEventId(event, loanId);
  const existing = await ctx.db
    .query("outbox")
    .withIndex("by_event_id", (q) => q.eq("eventId", eventId))
    .unique();
  if (existing) return existing._id;

  const outboxId = await ctx.db.insert("outbox", {
    eventId,
    event,
    loanId,
    status: "pending",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.notifications.deliver, { outboxId });
  return outboxId;
}
