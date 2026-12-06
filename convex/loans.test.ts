import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { expectRefused, listTool, setup } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("requesting a tool", () => {
  test("validates the dates", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    const ask = (startDate: string, endDate: string) =>
      bob.mutation(api.loans.request, { toolId, startDate, endDate });

    await expectRefused(ask("2026-03-09", "2026-03-11"), "INVALID"); // starts yesterday
    await expectRefused(ask("2026-03-12", "2026-03-11"), "INVALID"); // ends before it starts
    await expectRefused(ask("2026-03-10", "2026-03-24"), "INVALID"); // 15 days
    await expectRefused(ask("2026-06-01", "2026-06-02"), "INVALID"); // too far ahead
    await expectRefused(ask("10/03/2026", "2026-03-11"), "INVALID");
    await expect(ask("2026-03-10", "2026-03-23")).resolves.toBeDefined(); // 14 days is fine
  });

  test("allows one open request per tool per borrower", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });
    await expectRefused(
      bob.mutation(api.loans.request, { toolId, startDate: "2026-03-20", endDate: "2026-03-21" }),
      "CONFLICT",
    );
  });

  test("refuses dates that clash with an approved loan, including an overdue one", async () => {
    const { t, alice, bob, carol } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-10", endDate: "2026-03-12" });
    await alice.mutation(api.loans.approve, { loanId });

    await expectRefused(
      carol.mutation(api.loans.request, { toolId, startDate: "2026-03-12", endDate: "2026-03-13" }),
      "CONFLICT",
    );
    await expect(
      carol.mutation(api.loans.request, { toolId, startDate: "2026-03-13", endDate: "2026-03-14" }),
    ).resolves.toBeDefined();

    // Two weeks later the loan is overdue: the tool is still out, so today is taken.
    vi.setSystemTime(new Date("2026-03-20T06:00:00Z"));
    await t.run(async (ctx) => {
      for (const loan of await ctx.db.query("loans").collect()) {
        if (loan.status === "pending") await ctx.db.delete(loan._id);
      }
    });
    await expectRefused(
      carol.mutation(api.loans.request, { toolId, startDate: "2026-03-20", endDate: "2026-03-21" }),
      "CONFLICT",
    );
  });
});

describe("deciding a request", () => {
  test("approving declines other requests for overlapping dates", async () => {
    const { alice, bob, carol } = await setup();
    const toolId = await listTool(alice);
    const bobs = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-13" });
    const carols = await carol.mutation(api.loans.request, { toolId, startDate: "2026-03-13", endDate: "2026-03-14" });

    await alice.mutation(api.loans.approve, { loanId: bobs });

    const [carolsView] = await carol.query(api.loans.myRequests, {});
    expect(carolsView).toMatchObject({ id: carols, status: "declined", closedReason: "dates_taken" });
    await expectRefused(alice.mutation(api.loans.approve, { loanId: carols }), "CONFLICT");
  });

  test("a decided request can't be decided again", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });
    await alice.mutation(api.loans.decline, { loanId });
    await expectRefused(alice.mutation(api.loans.approve, { loanId }), "CONFLICT");
  });
});

describe("the life of a loan", () => {
  test("approve, go overdue, return", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-10", endDate: "2026-03-11" });
    await alice.mutation(api.loans.approve, { loanId });

    let [tool] = await bob.query(api.tools.list, {});
    expect(tool.availability).toEqual({ state: "on_loan", until: "2026-03-11", overdue: false });

    vi.setSystemTime(new Date("2026-03-13T06:00:00Z"));
    [tool] = await bob.query(api.tools.list, {});
    expect(tool.availability).toEqual({ state: "on_loan", until: "2026-03-11", overdue: true });
    const [mine] = await bob.query(api.loans.myRequests, {});
    expect(mine.overdue).toBe(true);

    // The borrower can't back out of a loan that has started; the owner closes it.
    await expectRefused(bob.mutation(api.loans.cancel, { loanId }), "CONFLICT");
    await alice.mutation(api.loans.markReturned, { loanId });
    [tool] = await bob.query(api.tools.list, {});
    expect(tool.availability).toEqual({ state: "available" });
  });

  test("an owner can't remove a tool that is out on loan", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-10", endDate: "2026-03-11" });
    await alice.mutation(api.loans.approve, { loanId });
    await expectRefused(alice.mutation(api.tools.remove, { toolId }), "CONFLICT");
  });

  test("a borrower can cancel an approved loan before it starts", async () => {
    const { alice, bob } = await setup();
    const toolId = await listTool(alice);
    const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-15", endDate: "2026-03-16" });
    await alice.mutation(api.loans.approve, { loanId });
    await bob.mutation(api.loans.cancel, { loanId });
    const [incoming] = await alice.query(api.loans.incoming, {});
    expect(incoming.status).toBe("cancelled");
  });
});

test("every state change queues exactly one notification for the right person", async () => {
  const { t, alice, bob } = await setup();
  const toolId = await listTool(alice);
  const loanId = await bob.mutation(api.loans.request, { toolId, startDate: "2026-03-10", endDate: "2026-03-11" });
  await alice.mutation(api.loans.approve, { loanId });
  await alice.mutation(api.loans.markReturned, { loanId });

  const outbox = await t.run((ctx) => ctx.db.query("outbox").collect());
  expect(outbox.map((row) => row.eventId)).toEqual([
    `loan:${loanId}:request.created`,
    `loan:${loanId}:request.approved`,
    `loan:${loanId}:loan.returned`,
  ]);
  expect(outbox.every((row) => row.status === "pending" && row.attempts === 0)).toBe(true);
});
