import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  vActivityKind,
  vActivityStatus,
  vCategory,
  vCondition,
  vLoanStatus,
  vNotificationEvent,
  vParty,
  vRole,
} from "./lib/validators";

export default defineSchema({
  // One row per Clerk user, created the first time they sign in.
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role: vRole,
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: vCategory,
    condition: vCondition,
    description: v.string(),
    // Listings are soft-deleted so loan history keeps its tool name.
    removedAt: v.optional(v.number()),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_owner", ["ownerId"])
    .index("by_removed_category", ["removedAt", "category"]),

  // A borrow request. Once approved it is a loan; returned closes it.
  loans: defineTable({
    toolId: v.id("tools"),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD, inclusive
    endDate: v.string(), // YYYY-MM-DD, inclusive: the tool is due back this day
    note: v.optional(v.string()),
    status: vLoanStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    closedBy: v.optional(v.id("users")),
    closedReason: v.optional(v.string()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_status_end", ["status", "endDate"]),

  // Transactional outbox for Convex -> n8n notifications. A mutation writes
  // the row in the same transaction as the state change; an action delivers
  // it and retries with backoff.
  outbox: defineTable({
    eventId: v.string(),
    event: vNotificationEvent,
    loanId: v.id("loans"),
    status: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    lastError: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_event_id", ["eventId"])
    .index("by_loan", ["loanId"]),

  // What n8n reports back: notification and reminder outcomes per loan.
  loanActivity: defineTable({
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    kind: vActivityKind,
    status: vActivityStatus,
    recipient: vParty,
    channel: v.string(),
    attempts: v.number(),
    error: v.optional(v.string()),
    occurredAt: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),
});
