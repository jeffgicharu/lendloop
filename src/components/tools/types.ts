import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type BoardTool = FunctionReturnType<typeof api.tools.list>[number];
export type MyListing = FunctionReturnType<typeof api.tools.mine>[number];
export type Availability = BoardTool["availability"];
