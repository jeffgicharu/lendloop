// Every public query and mutation that touches user data is built from one of
// these wrappers, so the identity and role check cannot be forgotten. Handlers
// receive the verified caller as `ctx.viewer`.

import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { mutation, query } from "./_generated/server";
import { assertAdmin, requireViewer, upsertViewer } from "./lib/auth";

/** Signed-in users only. */
export const userQuery = customQuery(
  query,
  customCtx(async (ctx) => ({ viewer: await requireViewer(ctx) })),
);

/** Signed-in users only. Creates the user row on first use. */
export const userMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ viewer: await upsertViewer(ctx) })),
);

/** Admins only. */
export const adminQuery = customQuery(
  query,
  customCtx(async (ctx) => {
    const viewer = await requireViewer(ctx);
    assertAdmin(viewer);
    return { viewer };
  }),
);

/** Admins only. */
export const adminMutation = customMutation(
  mutation,
  customCtx(async (ctx) => {
    const viewer = await upsertViewer(ctx);
    assertAdmin(viewer);
    return { viewer };
  }),
);
