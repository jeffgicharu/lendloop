// Every rule here is enforced inside the Convex functions, so these tests call
// the functions directly, as a different user would, and expect a refusal.

import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { expectRefused, listTool, setup } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("signed-out visitors", () => {
  test("can't list, request or read anything private", async () => {
    const { t, alice } = await setup();
    const toolId = await listTool(alice);

    await expectRefused(
      t.mutation(api.tools.create, { name: "Saw", category: "hand_tools", condition: "good", description: "" }),
      "UNAUTHENTICATED",
    );
    await expectRefused(
      t.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" }),
      "UNAUTHENTICATED",
    );
    await expectRefused(t.query(api.tools.list, {}), "UNAUTHENTICATED");
    await expectRefused(t.query(api.loans.myRequests, {}), "UNAUTHENTICATED");
    await expectRefused(t.query(api.loans.incoming, {}), "UNAUTHENTICATED");
  });

  test("see only name and category on the public list", async () => {
    const { t, alice } = await setup();
    await listTool(alice, { name: "Hedge trimmer", category: "garden" });

    const publicTools = await t.query(api.tools.listPublic, {});
    expect(publicTools).toHaveLength(1);
    expect(Object.keys(publicTools[0]).sort()).toEqual(["category", "id", "name"]);
    expect(publicTools[0]).toMatchObject({ name: "Hedge trimmer", category: "garden" });
  });
});

describe("a user acting on someone else's listing", () => {
  test("can't edit it", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);

    await expectRefused(
      bob.mutation(api.tools.update, {
        toolId,
        name: "Mine now",
        category: "power_tools",
        condition: "good",
        description: "",
      }),
      "FORBIDDEN",
    );
  });

  test("can't remove it", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    await expectRefused(bob.mutation(api.tools.remove, { toolId }), "FORBIDDEN");
  });

  test("can't approve, decline or close loans on it", async () => {
    const { alice, bob, carol } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-10", endDate: "2026-03-12" });

    // Carol isn't involved at all; Bob is the borrower, not the owner.
    for (const user of [carol, bob]) {
      await expectRefused(user.mutation(api.loans.approve, { loanId }), "FORBIDDEN");
      await expectRefused(user.mutation(api.loans.decline, { loanId }), "FORBIDDEN");
    }

    await alice.mutation(api.loans.approve, { loanId });
    for (const user of [carol, bob]) {
      await expectRefused(user.mutation(api.loans.markReturned, { loanId }), "FORBIDDEN");
    }
  });
});

describe("a user acting on someone else's borrowing", () => {
  test("can't cancel another person's request", async () => {
    const { alice, bob, carol } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });

    await expectRefused(carol.mutation(api.loans.cancel, { loanId }), "FORBIDDEN");
    // The owner declines; they can't cancel on the borrower's behalf.
    await expectRefused(alice.mutation(api.loans.cancel, { loanId }), "FORBIDDEN");
  });

  test("doesn't see it in their own views", async () => {
    const { alice, bob, carol } = await setup();
    const toolId = await listTool(alice);
    await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });

    expect(await carol.query(api.loans.myRequests, {})).toEqual([]);
    expect(await carol.query(api.loans.incoming, {})).toEqual([]);
    expect(await bob.query(api.loans.myRequests, {})).toHaveLength(1);
    expect(await alice.query(api.loans.incoming, {})).toHaveLength(1);
  });

  test("never sees the other person's email until a loan is approved", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });

    const [pending] = await alice.query(api.loans.incoming, {});
    expect(pending.counterpart).toEqual({ firstName: "Bob", trustedLender: false, email: undefined });

    await alice.mutation(api.loans.approve, { loanId });
    const [approved] = await alice.query(api.loans.incoming, {});
    expect(approved.counterpart.email).toBe("bob@example.com");

    const board = await bob.query(api.tools.list, {});
    expect(JSON.stringify(board)).not.toContain("alice@example.com");
  });
});

describe("admin-only actions", () => {
  test("ordinary users can't see all loans, manage lenders or grant badges", async () => {
    const { alice, bob, userId } = await setup();
    const aliceId = await userId("alice");

    await expectRefused(bob.query(api.loans.all, {}), "FORBIDDEN");
    await expectRefused(bob.query(api.users.lenders, {}), "FORBIDDEN");
    await expectRefused(bob.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true }), "FORBIDDEN");
    // Not even for themselves.
    await expectRefused(
      alice.mutation(api.users.setTrustedLender, { userId: aliceId, trusted: true }),
      "FORBIDDEN",
    );
  });

  test("admins can remove any listing, see all loans and mark a Trusted Lender", async () => {
    const { alice, bob, dana, userId } = await setup();
    const toolId = await listTool(alice);
    await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });

    expect(await dana.query(api.loans.all, {})).toHaveLength(1);

    await dana.mutation(api.users.setTrustedLender, { userId: await userId("alice"), trusted: true });
    const [tool] = await bob.query(api.tools.list, {});
    expect(tool.owner).toEqual({ firstName: "Alice", trustedLender: true });

    await dana.mutation(api.tools.remove, { toolId });
    expect(await bob.query(api.tools.list, {})).toEqual([]);
    const [request] = await bob.query(api.loans.myRequests, {});
    expect(request).toMatchObject({ status: "declined", closedReason: "listing_removed" });
  });

  test("admins moderate but can't edit other people's listings or decide their loans", async () => {
    const { alice, bob, dana } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });

    await expectRefused(
      dana.mutation(api.tools.update, { toolId, name: "Edited", category: "garden", condition: "fair", description: "" }),
      "FORBIDDEN",
    );
    await expectRefused(dana.mutation(api.loans.approve, { loanId }), "FORBIDDEN");
  });
});

test("arguments can't be used to impersonate someone", async () => {
  const { alice, bob } = await setup();
  const toolId = await listTool(alice);

  // tools.create takes no owner argument: the owner is always the caller.
  await expect(
    bob.mutation(api.tools.create, {
      name: "Ladder",
      category: "ladders",
      condition: "good",
      description: "",
      // @ts-expect-error not an accepted argument
      ownerId: "anything",
    }),
  ).rejects.toThrow(/ownerId/);

  // Bob can't borrow his way into owning Alice's tool, and can't borrow his own.
  const bobsTool = await listTool(bob, { name: "Tent", category: "camping" });
  await expectRefused(
    bob.mutation(api.loans.request, { toolId: bobsTool, startDate: "2026-03-11", endDate: "2026-03-11" }),
    "INVALID",
  );
  const [aliceTool] = (await alice.query(api.tools.mine, {})).filter((t) => t.id === toolId);
  expect(aliceTool).toBeDefined();
});
