import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { signedHeaders } from "./lib/signing";
import { recipientFor } from "./model/outbox";

/** Delay before each retry, in ms. After the last one the event is marked failed. */
const RETRY_DELAYS_MS = [10_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Builds the webhook body for an outbox row. This is the whole of what n8n
 * learns about a loan event: who to tell (first name and email), the other
 * person's first name, the tool's name and the dates. No ids beyond the loan
 * id it needs for the write-back, no descriptions, and never the other
 * person's email.
 */
export const payloadFor = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get(outboxId);
    if (!row || row.status !== "pending") return null;
    const loan = await ctx.db.get(row.loanId);
    if (!loan) return { skip: "loan no longer exists" } as const;

    const recipientRole = recipientFor(row.event, loan);
    const [lender, borrower, tool] = await Promise.all([
      ctx.db.get(loan.lenderId),
      ctx.db.get(loan.borrowerId),
      ctx.db.get(loan.toolId),
    ]);
    const recipient = recipientRole === "lender" ? lender : borrower;
    const counterpart = recipientRole === "lender" ? borrower : lender;
    if (!recipient?.email) return { skip: "recipient has no verified email address" } as const;

    const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    return {
      payload: {
        eventId: row.eventId,
        event: row.event,
        occurredAt: new Date(row._creationTime).toISOString(),
        loanId: loan._id,
        recipient: { role: recipientRole, firstName: recipient.name, email: recipient.email },
        counterpart: { firstName: counterpart?.name ?? "A neighbour" },
        tool: { name: tool?.name ?? "a tool" },
        loan: { startDate: loan.startDate, endDate: loan.endDate },
        link: `${appUrl}/${recipientRole === "lender" ? "incoming" : "requests"}`,
      },
    } as const;
  },
});

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const prepared = await ctx.runQuery(internal.notifications.payloadFor, { outboxId });
    if (prepared === null) return; // already delivered or gone
    if ("skip" in prepared) {
      await ctx.runMutation(internal.notifications.recordAttempt, {
        outboxId,
        outcome: "failed",
        error: prepared.skip,
      });
      return;
    }

    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.notifications.recordAttempt, {
        outboxId,
        outcome: "failed",
        error: "N8N_WEBHOOK_URL or N8N_WEBHOOK_SECRET is not set on the Convex deployment",
      });
      return;
    }

    const body = JSON.stringify(prepared.payload);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let outcome: "delivered" | "retry" | "failed";
    let error: string | undefined;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lendloop-event-id": prepared.payload.eventId,
          ...(await signedHeaders(secret, body)),
        },
        body,
        signal: controller.signal,
      });
      if (response.ok) {
        outcome = "delivered";
      } else {
        // 404 is what n8n returns while a workflow is inactive or reloading,
        // so it is worth retrying along with timeouts, rate limits and 5xx.
        const retryable = [404, 408, 425, 429].includes(response.status) || response.status >= 500;
        outcome = retryable ? "retry" : "failed";
        error = `n8n responded ${response.status}`;
      }
    } catch (e) {
      outcome = "retry";
      error = e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(timer);
    }

    await ctx.runMutation(internal.notifications.recordAttempt, { outboxId, outcome, error });
  },
});

export const recordAttempt = internalMutation({
  args: {
    outboxId: v.id("outbox"),
    outcome: v.union(v.literal("delivered"), v.literal("retry"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { outboxId, outcome, error }) => {
    const row = await ctx.db.get(outboxId);
    if (!row || row.status !== "pending") return;
    const attempts = row.attempts + 1;

    if (outcome === "delivered") {
      await ctx.db.patch(outboxId, { status: "delivered", attempts, deliveredAt: Date.now(), lastError: undefined });
      return;
    }

    const delay = RETRY_DELAYS_MS[attempts - 1];
    if (outcome === "retry" && delay !== undefined) {
      await ctx.db.patch(outboxId, { attempts, lastError: error });
      await ctx.scheduler.runAfter(delay, internal.notifications.deliver, { outboxId });
      console.warn(`Notification ${row.eventId} attempt ${attempts} failed (${error}); retrying in ${delay / 1000}s`);
      return;
    }

    await ctx.db.patch(outboxId, { status: "failed", attempts, lastError: error });
    console.error(`Notification ${row.eventId} failed after ${attempts} attempt(s): ${error}`);
  },
});
