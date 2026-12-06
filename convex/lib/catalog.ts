// Shared between the Convex functions and the Next.js UI. Keep this file free
// of server-only imports so the client bundle can use it.

export const CATEGORIES = [
  { value: "power_tools", label: "Power tools" },
  { value: "hand_tools", label: "Hand tools" },
  { value: "garden", label: "Garden" },
  { value: "kitchen", label: "Kitchen" },
  { value: "camping", label: "Camping" },
  { value: "cleaning", label: "Cleaning" },
  { value: "ladders", label: "Ladders & access" },
  { value: "automotive", label: "Car & bike" },
  { value: "other", label: "Other" },
] as const;

export const CONDITIONS = [
  { value: "like_new", label: "Like new" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "well_used", label: "Well used" },
] as const;

export type Category = (typeof CATEGORIES)[number]["value"];
export type Condition = (typeof CONDITIONS)[number]["value"];

export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
  "returned",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const LIMITS = {
  toolNameMin: 2,
  toolNameMax: 60,
  descriptionMax: 500,
  noteMax: 280,
  /** Longest loan a borrower can ask for, in days (inclusive of both ends). */
  maxLoanDays: 14,
  /** How far ahead a loan can start, in days. */
  maxAdvanceDays: 60,
  /** Open (pending) requests one borrower can have at a time. */
  maxOpenRequests: 10,
  /** Active listings one lender can have at a time. */
  maxListings: 50,
} as const;

export function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function conditionLabel(value: string): string {
  return CONDITIONS.find((c) => c.value === value)?.label ?? value;
}
