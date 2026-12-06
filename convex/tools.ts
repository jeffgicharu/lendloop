import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type MutationCtx, query } from "./_generated/server";
import { userMutation, userQuery } from "./functions";
import type { Viewer } from "./lib/auth";
import { LIMITS } from "./lib/catalog";
import { todayIn } from "./lib/dates";
import { appError } from "./lib/errors";
import { cleanToolFields } from "./lib/input";
import { vCategory, vCondition } from "./lib/validators";
import { approvedLoansFor, availabilityFrom } from "./model/availability";
import { enqueueNotification } from "./model/outbox";

const toolFields = {
  name: v.string(),
  category: vCategory,
  condition: vCondition,
  description: v.string(),
};

/**
 * Public landing page. Returns only a tool's name and category, and only for
 * tools that are in the neighbourhood right now. Nothing about the owner.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const today = todayIn();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed_category", (q) => q.eq("removedAt", undefined))
      .order("desc")
      .take(60);
    const result: { id: Id<"tools">; name: string; category: Doc<"tools">["category"] }[] = [];
    for (const tool of tools) {
      const availability = availabilityFrom(await approvedLoansFor(ctx, tool._id), today);
      if (availability.state === "available") {
        result.push({ id: tool._id, name: tool.name, category: tool.category });
      }
    }
    return result;
  },
});

/** The signed-in board: every listing with its availability, optionally by category. */
export const list = userQuery({
  args: { category: v.optional(vCategory) },
  handler: async (ctx, { category }) => {
    const today = todayIn();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed_category", (q) =>
        category ? q.eq("removedAt", undefined).eq("category", category) : q.eq("removedAt", undefined),
      )
      .order("desc")
      .take(200);

    const owners = new Map<Id<"users">, Doc<"users"> | null>();
    return await Promise.all(
      tools.map(async (tool) => {
        if (!owners.has(tool.ownerId)) owners.set(tool.ownerId, await ctx.db.get(tool.ownerId));
        const owner = owners.get(tool.ownerId);
        const approved = await approvedLoansFor(ctx, tool._id);
        const myPending = await ctx.db
          .query("loans")
          .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
          .filter((q) => q.eq(q.field("borrowerId"), ctx.viewer._id))
          .first();
        return {
          id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          isMine: tool.ownerId === ctx.viewer._id,
          owner: { firstName: owner?.name ?? "A neighbour", trustedLender: owner?.trustedLender ?? false },
          availability: availabilityFrom(approved, today),
          // Dates already taken, so the request form can warn before submitting.
          // An overdue loan blocks the tool until it comes back, so it counts up to today.
          booked: approved.map((loan) => ({
            startDate: loan.startDate,
            endDate: loan.endDate < today ? today : loan.endDate,
          })),
          hasPendingRequest: myPending !== null,
        };
      }),
    );
  },
});

/** "My listings": the caller's own tools with what is waiting on them. */
export const mine = userQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayIn();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.viewer._id))
      .order("desc")
      .collect();
    return await Promise.all(
      tools
        .filter((tool) => tool.removedAt === undefined)
        .map(async (tool) => {
          const pending = await ctx.db
            .query("loans")
            .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
            .collect();
          return {
            id: tool._id,
            name: tool.name,
            category: tool.category,
            condition: tool.condition,
            description: tool.description,
            pendingRequests: pending.length,
            availability: availabilityFrom(await approvedLoansFor(ctx, tool._id), today),
          };
        }),
    );
  },
});

export const create = userMutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const fields = cleanToolFields(args);
    const existing = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.viewer._id))
      .filter((q) => q.eq(q.field("removedAt"), undefined))
      .collect();
    if (existing.length >= LIMITS.maxListings) {
      throw appError("LIMIT", `You can have up to ${LIMITS.maxListings} listings at a time.`);
    }
    return await ctx.db.insert("tools", {
      ownerId: ctx.viewer._id,
      category: args.category,
      condition: args.condition,
      ...fields,
    });
  },
});

async function loadActiveTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.removedAt !== undefined) throw appError("NOT_FOUND", "That listing no longer exists.");
  return tool;
}

/** Owners edit their own listings. Admins moderate by removing, not by editing. */
export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const tool = await loadActiveTool(ctx, toolId);
    if (tool.ownerId !== ctx.viewer._id) {
      throw appError("FORBIDDEN", "You can only edit your own listings.");
    }
    await ctx.db.patch(toolId, {
      category: args.category,
      condition: args.condition,
      ...cleanToolFields(args),
    });
  },
});

/**
 * Owners can remove their listings; admins can remove any listing. Open
 * requests are closed and the borrowers told. An owner can't remove a tool
 * that is out on loan; an admin can, and the loan stays open until returned.
 */
export const remove = userMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const tool = await loadActiveTool(ctx, toolId);
    const isOwner = tool.ownerId === ctx.viewer._id;
    const isAdmin = ctx.viewer.role === "admin";
    if (!isOwner && !isAdmin) {
      throw appError("FORBIDDEN", "You can only remove your own listings.");
    }

    const today = todayIn();
    const approved = await approvedLoansFor(ctx, toolId);
    const out = approved.find((loan) => loan.startDate <= today);
    if (out && !isAdmin) {
      throw appError("CONFLICT", "This tool is out on loan. Mark it returned before removing the listing.");
    }

    await closeOpenRequests(ctx, tool, ctx.viewer, today);
    await ctx.db.patch(toolId, { removedAt: Date.now(), removedBy: ctx.viewer._id });
  },
});

async function closeOpenRequests(ctx: MutationCtx, tool: Doc<"tools">, viewer: Viewer, today: string) {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
    .collect();
  for (const loan of pending) {
    await ctx.db.patch(loan._id, {
      status: "declined",
      decidedAt: Date.now(),
      closedBy: viewer._id,
      closedReason: "listing_removed",
    });
    await enqueueNotification(ctx, loan._id, "request.declined");
  }

  const upcoming = (await approvedLoansFor(ctx, tool._id)).filter((loan) => loan.startDate > today);
  for (const loan of upcoming) {
    await ctx.db.patch(loan._id, {
      status: "cancelled",
      closedBy: viewer._id,
      closedReason: "listing_removed",
    });
    await enqueueNotification(ctx, loan._id, "request.cancelled");
  }
}
