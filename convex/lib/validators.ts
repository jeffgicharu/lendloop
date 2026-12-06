import { v } from "convex/values";
import { CATEGORIES, CONDITIONS, LOAN_STATUSES } from "./catalog";

export const vCategory = v.union(...CATEGORIES.map((c) => v.literal(c.value)));
export const vCondition = v.union(...CONDITIONS.map((c) => v.literal(c.value)));
export const vLoanStatus = v.union(...LOAN_STATUSES.map((s) => v.literal(s)));

export const vRole = v.union(v.literal("user"), v.literal("admin"));

/** Events Convex sends to the n8n request-notification workflow. */
export const NOTIFICATION_EVENTS = [
  "request.created",
  "request.approved",
  "request.declined",
  "request.cancelled",
  "loan.returned",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];
export const vNotificationEvent = v.union(
  ...NOTIFICATION_EVENTS.map((e) => v.literal(e)),
);

export const vActivityKind = v.union(
  v.literal("notification"),
  v.literal("overdue_reminder"),
);
export const vActivityStatus = v.union(v.literal("sent"), v.literal("failed"));
export const vParty = v.union(v.literal("lender"), v.literal("borrower"));
