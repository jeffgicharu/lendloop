import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { adminMutation, adminQuery } from "./functions";
import { getViewer, upsertViewer } from "./lib/auth";
import { appError } from "./lib/errors";
import { vRole } from "./lib/validators";

/** Called by the app once a user is signed in, to create or refresh their row. */
export const syncProfile = mutation({
  args: {},
  handler: async (ctx) => {
    const viewer = await upsertViewer(ctx);
    return { name: viewer.name, role: viewer.role, trustedLender: viewer.trustedLender };
  },
});

/** The caller's own profile, or null until `syncProfile` has run. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    return { name: viewer.name, role: viewer.role, trustedLender: viewer.trustedLender };
  },
});

/** Admin view of people who lend, to grant or withdraw the Trusted Lender badge. */
export const lenders = adminQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").take(500);
    const rows = await Promise.all(
      users.map(async (user) => {
        const listings = await ctx.db
          .query("tools")
          .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
          .filter((q) => q.eq(q.field("removedAt"), undefined))
          .collect();
        const lent = await ctx.db
          .query("loans")
          .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
          .filter((q) => q.eq(q.field("status"), "returned"))
          .collect();
        return {
          id: user._id,
          name: user.name,
          role: user.role,
          trustedLender: user.trustedLender,
          listings: listings.length,
          completedLoans: lent.length,
        };
      }),
    );
    return rows.sort((a, b) => b.listings - a.listings || a.name.localeCompare(b.name));
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    const user = await ctx.db.get(userId);
    if (!user) throw appError("NOT_FOUND", "That user no longer exists.");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/**
 * Grants or removes the admin role. Internal, so it can only be run by someone
 * holding the deployment's admin key, e.g.:
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: vRole },
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
      .unique();
    if (!user) {
      throw new Error(`No user with email ${email}. They need to sign in to LendLoop once first.`);
    }
    await ctx.db.patch(user._id, { role });
    return { name: user.name, role };
  },
});
