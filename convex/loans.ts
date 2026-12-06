import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { adminQuery, userMutation, userQuery } from "./functions";
import type { Viewer } from "./lib/auth";
import { LIMITS } from "./lib/catalog";
import { addDays, daysBetween, isIsoDate, todayIn } from "./lib/dates";
import { appError } from "./lib/errors";
import { cleanText } from "./lib/input";
import { approvedLoansFor, clashingLoans } from "./model/availability";
import { enqueueNotification } from "./model/outbox";

// ---------------------------------------------------------------------------
// Access rules. A loan involves exactly two people: the lender (who owns the
// tool) and the borrower. Each action below names which of them may take it.
// ---------------------------------------------------------------------------

async function loadLoan(ctx: QueryCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  if (!loan) throw appError("NOT_FOUND", "That request no longer exists.");
  return loan;
}

function assertLender(loan: Doc<"loans">, viewer: Viewer) {
  if (loan.lenderId !== viewer._id) {
    throw appError("FORBIDDEN", "Only the tool's owner can do that.");
  }
}

function assertBorrower(loan: Doc<"loans">, viewer: Viewer) {
  if (loan.borrowerId !== viewer._id) {
    throw appError("FORBIDDEN", "Only the person who asked can do that.");
  }
}

function assertStatus(loan: Doc<"loans">, ...allowed: Doc<"loans">["status"][]) {
  if (!allowed.includes(loan.status)) {
    throw appError("CONFLICT", `This request is already ${loan.status}.`);
  }
}

function validateDates(startDate: string, endDate: string, today: string) {
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
    throw appError("INVALID", "Pick a start and end date.");
  }
  if (startDate < today) throw appError("INVALID", "The start date can't be in the past.");
  if (endDate < startDate) throw appError("INVALID", "The end date must be on or after the start date.");
  if (startDate > addDays(today, LIMITS.maxAdvanceDays)) {
    throw appError("INVALID", `Requests can start at most ${LIMITS.maxAdvanceDays} days ahead.`);
  }
  if (daysBetween(startDate, endDate) + 1 > LIMITS.maxLoanDays) {
    throw appError("INVALID", `Loans can last at most ${LIMITS.maxLoanDays} days.`);
  }
}

// ---------------------------------------------------------------------------
// Borrower actions
// ---------------------------------------------------------------------------

export const request = userMutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.removedAt !== undefined) throw appError("NOT_FOUND", "That listing no longer exists.");
    if (tool.ownerId === ctx.viewer._id) throw appError("INVALID", "You can't borrow your own tool.");

    const today = todayIn();
    validateDates(args.startDate, args.endDate, today);
    const note = args.note ? cleanText(args.note, "Note", { max: LIMITS.noteMax }) : undefined;

    const myOpen = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.viewer._id))
      .filter((q) => q.eq(q.field("status"), "pending"))
      .collect();
    if (myOpen.some((loan) => loan.toolId === tool._id)) {
      throw appError("CONFLICT", "You already have an open request for this tool.");
    }
    if (myOpen.length >= LIMITS.maxOpenRequests) {
      throw appError("LIMIT", `You can have up to ${LIMITS.maxOpenRequests} open requests at a time.`);
    }

    const range = { startDate: args.startDate, endDate: args.endDate };
    if (clashingLoans(await approvedLoansFor(ctx, tool._id), range, today).length > 0) {
      throw appError("CONFLICT", "The tool is already booked for some of those dates.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: tool.ownerId,
      borrowerId: ctx.viewer._id,
      ...range,
      note,
      status: "pending",
    });
    await enqueueNotification(ctx, loanId, "request.created");
    return loanId;
  },
});

/** Borrowers can withdraw a request, or back out of an approved loan that hasn't started. */
export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await loadLoan(ctx, loanId);
    assertBorrower(loan, ctx.viewer);
    assertStatus(loan, "pending", "approved");
    if (loan.status === "approved" && loan.startDate <= todayIn()) {
      throw appError("CONFLICT", "This loan has started. Return the tool to the owner instead.");
    }
    await ctx.db.patch(loanId, { status: "cancelled", closedBy: ctx.viewer._id, closedReason: "borrower_cancelled" });
    await enqueueNotification(ctx, loanId, "request.cancelled");
  },
});

// ---------------------------------------------------------------------------
// Lender actions
// ---------------------------------------------------------------------------

export const approve = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await loadLoan(ctx, loanId);
    assertLender(loan, ctx.viewer);
    assertStatus(loan, "pending");

    const tool = await ctx.db.get(loan.toolId);
    if (!tool || tool.removedAt !== undefined) throw appError("NOT_FOUND", "That listing no longer exists.");

    const today = todayIn();
    if (loan.endDate < today) {
      throw appError("CONFLICT", "These dates have passed. Decline the request instead.");
    }
    if (clashingLoans(await approvedLoansFor(ctx, loan.toolId), loan, today, loanId).length > 0) {
      throw appError("CONFLICT", "You've already lent the tool out for some of these dates.");
    }

    await ctx.db.patch(loanId, { status: "approved", decidedAt: Date.now() });
    await enqueueNotification(ctx, loanId, "request.approved");

    // Other requests for the same dates can no longer be met: close them now so
    // those borrowers can look elsewhere instead of waiting.
    const competing = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "pending"))
      .collect();
    for (const other of competing) {
      if (other._id !== loanId && other.startDate <= loan.endDate && loan.startDate <= other.endDate) {
        await ctx.db.patch(other._id, {
          status: "declined",
          decidedAt: Date.now(),
          closedBy: ctx.viewer._id,
          closedReason: "dates_taken",
        });
        await enqueueNotification(ctx, other._id, "request.declined");
      }
    }
  },
});

export const decline = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await loadLoan(ctx, loanId);
    assertLender(loan, ctx.viewer);
    assertStatus(loan, "pending");
    await ctx.db.patch(loanId, {
      status: "declined",
      decidedAt: Date.now(),
      closedBy: ctx.viewer._id,
      closedReason: "lender_declined",
    });
    await enqueueNotification(ctx, loanId, "request.declined");
  },
});

/** The owner confirms the tool is back. Only they know it has actually arrived. */
export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await loadLoan(ctx, loanId);
    assertLender(loan, ctx.viewer);
    assertStatus(loan, "approved");
    if (loan.startDate > todayIn()) {
      throw appError("CONFLICT", "This loan hasn't started yet. The borrower can cancel it instead.");
    }
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await enqueueNotification(ctx, loanId, "loan.returned");
  },
});

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

async function activityFor(ctx: QueryCtx, loanId: Id<"loans">) {
  const [written, queued] = await Promise.all([
    ctx.db
      .query("loanActivity")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(5),
    ctx.db
      .query("outbox")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(5),
  ]);
  // Outbox rows n8n hasn't reported on yet show as "sending" (or "couldn't
  // reach the notifier"); once n8n writes back, its record replaces them.
  const reported = new Set(written.map((a) => a.idempotencyKey));
  const inFlight = queued
    .filter((o) => !reported.has(o.eventId) && o.status !== "delivered")
    .map((o) => ({
      kind: "notification" as const,
      status: o.status === "failed" ? ("undeliverable" as const) : ("queued" as const),
      at: o._creationTime,
    }));
  const done = written.map((a) => ({
    kind: a.kind,
    status: a.status,
    recipient: a.recipient,
    at: a.occurredAt,
  }));
  return [...inFlight, ...done].sort((a, b) => b.at - a.at).slice(0, 5);
}

/**
 * Shared shape for "My requests" and "Incoming requests". The other party's
 * email is shown only while a loan is approved, when the two need to arrange
 * a hand-over. Before and after that, a first name is enough.
 */
async function describeLoan(ctx: QueryCtx, loan: Doc<"loans">, viewer: Viewer, today: string) {
  const counterpartId = loan.lenderId === viewer._id ? loan.borrowerId : loan.lenderId;
  const [tool, counterpart, activity] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(counterpartId),
    activityFor(ctx, loan._id),
  ]);
  return {
    id: loan._id,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    note: loan.note,
    closedReason: loan.closedReason,
    overdue: loan.status === "approved" && loan.endDate < today,
    started: loan.startDate <= today,
    tool: { name: tool?.name ?? "Removed listing", category: tool?.category, removed: tool?.removedAt !== undefined },
    counterpart: {
      firstName: counterpart?.name ?? "A neighbour",
      trustedLender: counterpart?.trustedLender ?? false,
      email: loan.status === "approved" ? counterpart?.email : undefined,
    },
    activity,
  };
}

export const myRequests = userQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayIn();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.viewer._id))
      .order("desc")
      .take(100);
    return await Promise.all(loans.map((loan) => describeLoan(ctx, loan, ctx.viewer, today)));
  },
});

export const incoming = userQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayIn();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", ctx.viewer._id))
      .order("desc")
      .take(100);
    return await Promise.all(loans.map((loan) => describeLoan(ctx, loan, ctx.viewer, today)));
  },
});

/** Badge counts for the navigation: requests waiting on the caller, and overdue loans. */
export const pendingCounts = userQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayIn();
    const [incoming, borrowing] = await Promise.all([
      ctx.db
        .query("loans")
        .withIndex("by_lender", (q) => q.eq("lenderId", ctx.viewer._id))
        .filter((q) => q.or(q.eq(q.field("status"), "pending"), q.eq(q.field("status"), "approved")))
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.viewer._id))
        .filter((q) => q.eq(q.field("status"), "approved"))
        .collect(),
    ]);
    return {
      incomingPending: incoming.filter((loan) => loan.status === "pending").length,
      borrowingOverdue: borrowing.filter((loan) => loan.endDate < today).length,
    };
  },
});

/** Admin overview of every loan. Names only; admins don't need contact details. */
export const all = adminQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayIn();
    const loans = await ctx.db.query("loans").order("desc").take(200);
    const names = new Map<Id<"users">, string>();
    const nameOf = async (id: Id<"users">) => {
      if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.name ?? "Unknown");
      return names.get(id)!;
    };
    return await Promise.all(
      loans.map(async (loan) => ({
        id: loan._id,
        status: loan.status,
        startDate: loan.startDate,
        endDate: loan.endDate,
        overdue: loan.status === "approved" && loan.endDate < today,
        toolName: (await ctx.db.get(loan.toolId))?.name ?? "Removed listing",
        lenderName: await nameOf(loan.lenderId),
        borrowerName: await nameOf(loan.borrowerId),
        activity: await activityFor(ctx, loan._id),
      })),
    );
  },
});

