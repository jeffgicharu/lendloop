import { ConvexError } from "convex/values";

export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "CONFLICT"
  | "LIMIT";

export type AppErrorData = { code: AppErrorCode; message: string };

/**
 * Errors thrown with ConvexError reach the client with their data intact, so
 * the UI can show `message` as is. Anything else is reported as a generic
 * server error, which keeps internals out of the browser.
 */
export function appError(code: AppErrorCode, message: string) {
  return new ConvexError<AppErrorData>({ code, message });
}
