import type { UserIdentity } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { appError } from "./errors";

export type Viewer = Doc<"users">;

/**
 * Who is calling, according to the verified Clerk token. Nothing the client
 * sends as an argument is ever used to decide this.
 */
export async function getViewer(ctx: QueryCtx): Promise<Viewer | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireViewer(ctx: QueryCtx): Promise<Viewer> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw appError("UNAUTHENTICATED", "Sign in to continue.");
  const viewer = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
  if (!viewer) {
    throw appError("UNAUTHENTICATED", "Your profile isn't set up yet. Reload the page and try again.");
  }
  return viewer;
}

export function assertAdmin(viewer: Viewer): void {
  if (viewer.role !== "admin") {
    throw appError("FORBIDDEN", "Only admins can do that.");
  }
}

/**
 * We keep only what the app shows or needs to deliver notifications: a first
 * name and a verified email address.
 */
export function profileFromIdentity(identity: UserIdentity): { name: string; email?: string } {
  const firstName =
    identity.givenName?.trim() ||
    identity.name?.trim().split(/\s+/)[0] ||
    identity.nickname?.trim() ||
    identity.email?.split("@")[0] ||
    "Neighbour";
  const email =
    identity.email && identity.emailVerified !== false
      ? identity.email.trim().toLowerCase()
      : undefined;
  return { name: firstName.slice(0, 40), email };
}

/** Creates the caller's user row on first use and keeps name/email in step with Clerk. */
export async function upsertViewer(ctx: MutationCtx): Promise<Viewer> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw appError("UNAUTHENTICATED", "Sign in to continue.");
  const profile = profileFromIdentity(identity);
  const existing = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();

  if (existing) {
    if (existing.name !== profile.name || existing.email !== profile.email) {
      await ctx.db.patch(existing._id, profile);
      return { ...existing, ...profile };
    }
    return existing;
  }

  const id = await ctx.db.insert("users", {
    tokenIdentifier: identity.tokenIdentifier,
    ...profile,
    role: "user",
    trustedLender: false,
  });
  return (await ctx.db.get(id))!;
}
