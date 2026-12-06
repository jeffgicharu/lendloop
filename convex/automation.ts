// Internal functions behind the signed HTTP endpoints that n8n calls
// (see http.ts). None of these are reachable from the browser.

import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { daysBetween, isIsoDate } from "./lib/dates";
import { vActivityKind, vActivityStatus, vParty } from "./lib/validators";
import { NOTIFICATION_EVENTS } from "./lib/validators";

const MAX_OVERDUE_BATCH = 200;

export function reminderKey(loanId: Id<"loans">, date: string) {
  return `overdue:${loanId}:${date}`;
}

/**
 * Loans that were due back before `today` and are still out, minus those that
 * already got a reminder today. Re-running the workflow on the same day
 * therefore doesn't email anyone twice; a failed reminder stays in the list so
 * the next run retries it.
 */
export const overdueLoans = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(MAX_OVERDUE_BATCH);

    const due = [];
    for (const loan of loans) {
      const key = reminderKey(loan._id, today);
      const previous = await ctx.db
        .query("loanActivity")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", key))
        .unique();
      if (previous?.status === "sent") continue;

      const [borrower, lender, tool] = await Promise.all([
        ctx.db.get(loan.borrowerId),
        ctx.db.get(loan.lenderId),
        ctx.db.get(loan.toolId),
      ]);
      if (!borrower?.email) {
        console.warn(`Overdue loan ${loan._id} skipped: borrower has no verified email`);
        continue;
      }
      due.push({
        loanId: loan._id,
        idempotencyKey: key,
        borrower: { firstName: borrower.name, email: borrower.email },
        lender: { firstName: lender?.name ?? "the owner" },
        tool: { name: tool?.name ?? "the tool" },
        dueDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, today),
      });
    }
    return due;
  },
});

export const activityArgs = {
  idempotencyKey: v.string(),
  loanId: v.string(),
  kind: vActivityKind,
  status: vActivityStatus,
  recipient: vParty,
  channel: v.string(),
  error: v.optional(v.string()),
};

/** The key must describe this loan and this kind of activity. */
function keyMatches(kind: "notification" | "overdue_reminder", key: string, loanId: string) {
  const [prefix, id, suffix] = key.split(":");
  if (id !== loanId || suffix === undefined) return false;
  if (kind === "notification") {
    return prefix === "loan" && (NOTIFICATION_EVENTS as readonly string[]).includes(suffix);
  }
  return prefix === "overdue" && isIsoDate(suffix);
}

/**
 * Idempotent write-back from n8n, keyed by `idempotencyKey`:
 * - first report for a key creates the activity record;
 * - a "sent" record is final, so later reports for that key change nothing;
 * - a "failed" record can be upgraded to "sent" by a successful retry, and
 *   repeated failures only bump its attempt count.
 * So a retried n8n run can never create a second record.
 */
export const recordActivity = internalMutation({
  args: activityArgs,
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const loan = loanId ? await ctx.db.get(loanId) : null;
    if (!loanId || !loan) return { result: "unknown_loan" as const };
    if (!keyMatches(args.kind, args.idempotencyKey, loanId)) return { result: "key_mismatch" as const };

    const error = args.error?.slice(0, 300);
    const existing = await ctx.db
      .query("loanActivity")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();

    if (!existing) {
      await ctx.db.insert("loanActivity", {
        loanId,
        idempotencyKey: args.idempotencyKey,
        kind: args.kind,
        status: args.status,
        recipient: args.recipient,
        channel: args.channel.slice(0, 40),
        attempts: 1,
        error: args.status === "failed" ? error : undefined,
        occurredAt: Date.now(),
      });
      return { result: "recorded" as const };
    }

    if (existing.status === "sent") return { result: "duplicate" as const };

    await ctx.db.patch(existing._id, {
      status: args.status,
      attempts: existing.attempts + 1,
      error: args.status === "failed" ? error : undefined,
      occurredAt: Date.now(),
    });
    return { result: "updated" as const };
  },
});
