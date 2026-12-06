import { ConvexError } from "convex/values";

/**
 * Convex functions throw ConvexError({ code, message }) for anything the user
 * can act on (validation, permissions, conflicts). Anything else is shown as a
 * generic failure rather than leaking internals.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: unknown } | string;
    if (typeof data === "string") return data;
    if (typeof data?.message === "string") return data.message;
  }
  return "Something went wrong. Please try again.";
}
