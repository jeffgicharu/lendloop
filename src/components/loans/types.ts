import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type LoanView = FunctionReturnType<typeof api.loans.myRequests>[number];
export type ActivityItem = LoanView["activity"][number];
export type Perspective = "borrower" | "lender";
