// The HTTP endpoints n8n calls: signature checks and idempotent write-backs.

import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { computeSignature } from "./lib/signing";
import { listTool, NOW, SECRETS, type Setup, setup } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function signed(body: string, { secret = SECRETS.AUTOMATION_API_SECRET, at = NOW.getTime() } = {}) {
  const timestamp = Math.floor(at / 1000).toString();
  return {
    "x-lendloop-timestamp": timestamp,
    "x-lendloop-signature": await computeSignature(secret, timestamp, body),
  };
}

async function postActivity(t: Setup["t"], payload: object, headers?: Record<string, string>) {
  const body = JSON.stringify(payload);
  return await t.fetch("/automation/activity", {
    method: "POST",
    headers: { "content-type": "application/json", ...(headers ?? (await signed(body))) },
    body,
  });
}

/** Bob borrowed Alice's drill from 2 to 6 March; today is the 10th. */
async function overdueLoan(s: Setup): Promise<Id<"loans">> {
  const toolId = await listTool(s.alice);
  const lenderId = await s.userId("alice");
  const borrowerId = await s.userId("bob");
  return await s.t.run((ctx) =>
    ctx.db.insert("loans", {
      toolId,
      lenderId,
      borrowerId,
      startDate: "2026-03-02",
      endDate: "2026-03-06",
      status: "approved",
    }),
  );
}

describe("GET /automation/overdue-loans", () => {
  test("rejects unsigned, mis-signed and stale requests", async () => {
    const { t } = await setup();
    const fetchWith = (headers: Record<string, string>) =>
      t.fetch("/automation/overdue-loans", { method: "GET", headers });

    expect((await fetchWith({})).status).toBe(401);
    expect((await fetchWith(await signed("", { secret: "wrong-secret" }))).status).toBe(401);
    // Signed with the webhook key instead of the automation key: keys are per direction.
    expect((await fetchWith(await signed("", { secret: SECRETS.N8N_WEBHOOK_SECRET }))).status).toBe(401);
    expect((await fetchWith(await signed("", { at: NOW.getTime() - 6 * 60_000 }))).status).toBe(401);
    expect((await fetchWith(await signed(""))).status).toBe(200);
  });

  test("returns only the fields a reminder needs", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);

    const response = await s.t.fetch("/automation/overdue-loans", { method: "GET", headers: await signed("") });
    expect(await response.json()).toEqual({
      asOf: "2026-03-10",
      count: 1,
      loans: [
        {
          loanId,
          idempotencyKey: `overdue:${loanId}:2026-03-10`,
          borrower: { firstName: "Bob", email: "bob@example.com" },
          lender: { firstName: "Alice" },
          tool: { name: "Cordless drill" },
          dueDate: "2026-03-06",
          daysOverdue: 4,
        },
      ],
    });
  });

  test("leaves out loans already reminded today, but keeps failed ones for a retry", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const key = `overdue:${loanId}:2026-03-10`;
    const report = (status: "sent" | "failed") =>
      postActivity(s.t, { idempotencyKey: key, loanId, kind: "overdue_reminder", status, recipient: "borrower", channel: "email" });
    const overdueCount = async () =>
      (await (await s.t.fetch("/automation/overdue-loans", { method: "GET", headers: await signed("") })).json()).count;

    await report("failed");
    expect(await overdueCount()).toBe(1);
    await report("sent");
    expect(await overdueCount()).toBe(0);
  });
});

describe("POST /automation/activity", () => {
  test("rejects a body that was changed after signing", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const original = JSON.stringify({ idempotencyKey: `overdue:${loanId}:2026-03-10`, loanId, kind: "overdue_reminder", status: "sent", recipient: "borrower", channel: "email" });
    const tampered = original.replace('"sent"', '"failed"');

    const response = await s.t.fetch("/automation/activity", {
      method: "POST",
      headers: await signed(original),
      body: tampered,
    });
    expect(response.status).toBe(401);
    expect(await s.t.run((ctx) => ctx.db.query("loanActivity").collect())).toHaveLength(0);
  });

  test("is idempotent: retries never create a second record", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const payload = { idempotencyKey: `overdue:${loanId}:2026-03-10`, loanId, kind: "overdue_reminder", status: "sent", recipient: "borrower", channel: "email" };

    const first = await postActivity(s.t, payload);
    const retry = await postActivity(s.t, payload);
    expect(await first.json()).toEqual({ result: "recorded" });
    expect(await retry.json()).toEqual({ result: "duplicate" });

    // A late "failed" report for the same key can't overwrite the success.
    const late = await postActivity(s.t, { ...payload, status: "failed", error: "timeout" });
    expect(await late.json()).toEqual({ result: "duplicate" });

    const records = await s.t.run((ctx) => ctx.db.query("loanActivity").collect());
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ status: "sent", attempts: 1 });
  });

  test("a failure followed by a successful retry ends as one 'sent' record", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    const payload = { idempotencyKey: `overdue:${loanId}:2026-03-10`, loanId, kind: "overdue_reminder", recipient: "borrower", channel: "email" };

    await postActivity(s.t, { ...payload, status: "failed", error: "SMTP timeout" });
    const retry = await postActivity(s.t, { ...payload, status: "sent" });
    expect(await retry.json()).toEqual({ result: "updated" });

    const records = await s.t.run((ctx) => ctx.db.query("loanActivity").collect());
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ status: "sent", attempts: 2 });
    expect(records[0]).not.toHaveProperty("error");
  });

  test("validates the body and the key", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);

    expect((await postActivity(s.t, { hello: "world" })).status).toBe(400);
    // A key for one loan can't be used to write activity onto another.
    const otherLoan = await overdueLoan(s);
    const mismatch = await postActivity(s.t, {
      idempotencyKey: `overdue:${otherLoan}:2026-03-10`,
      loanId,
      kind: "overdue_reminder",
      status: "sent",
      recipient: "borrower",
      channel: "email",
    });
    expect(mismatch.status).toBe(422);
    const unknown = await postActivity(s.t, {
      idempotencyKey: "overdue:nope:2026-03-10",
      loanId: "nope",
      kind: "overdue_reminder",
      status: "sent",
      recipient: "borrower",
      channel: "email",
    });
    expect(unknown.status).toBe(404);
  });

  test("shows up as activity on the loan for both people", async () => {
    const s = await setup();
    const loanId = await overdueLoan(s);
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    await postActivity(
      s.t,
      { idempotencyKey: `overdue:${loanId}:2026-03-10`, loanId, kind: "overdue_reminder", status: "sent", recipient: "borrower", channel: "email" },
      await signed(
        JSON.stringify({ idempotencyKey: `overdue:${loanId}:2026-03-10`, loanId, kind: "overdue_reminder", status: "sent", recipient: "borrower", channel: "email" }),
        { at: NOW.getTime() + 60_000 },
      ),
    );

    const [borrowerView] = await s.bob.query(api.loans.myRequests, {});
    const [lenderView] = await s.alice.query(api.loans.incoming, {});
    for (const view of [borrowerView, lenderView]) {
      expect(view.activity).toEqual([
        { kind: "overdue_reminder", status: "sent", recipient: "borrower", at: NOW.getTime() + 60_000 },
      ]);
    }
  });
});
