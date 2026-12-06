// Outbox delivery from Convex to the n8n webhook.

import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { verifySignature } from "./lib/signing";
import { listTool, SECRETS, type Setup, setup } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Call = { url: string; init: RequestInit };

/** Replaces fetch with a fake n8n that answers with the given statuses in turn. */
function fakeN8n(...statuses: (number | Error)[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const next = statuses.length > 1 ? statuses.shift()! : statuses[0];
      if (next instanceof Error) throw next;
      return new Response(null, { status: next });
    }),
  );
  return calls;
}

async function requestDrill(s: Setup) {
  const toolId = await listTool(s.alice);
  return await s.bob.mutation(api.loans.request, { toolId, startDate: "2026-03-11", endDate: "2026-03-12" });
}

const outboxRows = (s: Setup) => s.t.run((ctx) => ctx.db.query("outbox").collect());

describe("delivering a notification", () => {
  test("posts a signed, minimal payload to n8n", async () => {
    const s = await setup();
    const calls = fakeN8n(202);
    const loanId = await requestDrill(s);
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(SECRETS.N8N_WEBHOOK_URL);
    const headers = init.headers as Record<string, string>;
    const body = init.body as string;
    const verdict = await verifySignature({
      secret: SECRETS.N8N_WEBHOOK_SECRET,
      timestamp: headers["x-lendloop-timestamp"],
      signature: headers["x-lendloop-signature"],
      body,
    });
    expect(verdict).toEqual({ ok: true });
    expect(headers["x-lendloop-event-id"]).toBe(`loan:${loanId}:request.created`);

    // Only what the email needs: no descriptions, no user ids, and never the
    // borrower's email in a message to the lender.
    expect(JSON.parse(body)).toEqual({
      eventId: `loan:${loanId}:request.created`,
      event: "request.created",
      occurredAt: expect.any(String),
      loanId,
      recipient: { role: "lender", firstName: "Alice", email: "alice@example.com" },
      counterpart: { firstName: "Bob" },
      tool: { name: "Cordless drill" },
      loan: { startDate: "2026-03-11", endDate: "2026-03-12" },
      link: "https://lendloop.test/incoming",
    });
    expect(body).not.toContain("bob@example.com");

    const [row] = await outboxRows(s);
    expect(row).toMatchObject({ status: "delivered", attempts: 1 });
  });

  test("sends status changes to the borrower", async () => {
    const s = await setup();
    const calls = fakeN8n(202);
    const loanId = await requestDrill(s);
    await s.alice.mutation(api.loans.decline, { loanId });
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    const declined = calls.map((c) => JSON.parse(c.init.body as string)).find((p) => p.event === "request.declined");
    expect(declined.recipient).toEqual({ role: "borrower", firstName: "Bob", email: "bob@example.com" });
    expect(declined.link).toBe("https://lendloop.test/requests");
  });

  test("retries with backoff while n8n is down, then succeeds", async () => {
    const s = await setup();
    const calls = fakeN8n(new Error("connect ECONNREFUSED"), 503, 202);
    await requestDrill(s);
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(3);
    // Same event id on every attempt, so n8n can drop duplicates.
    const ids = new Set(calls.map((c) => (c.init.headers as Record<string, string>)["x-lendloop-event-id"]));
    expect(ids.size).toBe(1);
    const [row] = await outboxRows(s);
    expect(row).toMatchObject({ status: "delivered", attempts: 3 });
    expect(row).not.toHaveProperty("lastError");
  });

  test("gives up after the last retry and records why", async () => {
    const s = await setup();
    const calls = fakeN8n(500);
    await requestDrill(s);
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(6); // first try + 5 retries
    const [row] = await outboxRows(s);
    expect(row).toMatchObject({ status: "failed", attempts: 6, lastError: "n8n responded 500" });

    const [view] = await s.bob.query(api.loans.myRequests, {});
    expect(view.activity[0]).toMatchObject({ kind: "notification", status: "undeliverable" });
  });

  test("doesn't retry a request n8n refused as unauthenticated", async () => {
    const s = await setup();
    const calls = fakeN8n(401);
    await requestDrill(s);
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(1);
    const [row] = await outboxRows(s);
    expect(row).toMatchObject({ status: "failed", attempts: 1, lastError: "n8n responded 401" });
  });

  test("fails clearly when the webhook isn't configured", async () => {
    const s = await setup();
    vi.stubEnv("N8N_WEBHOOK_URL", "");
    const calls = fakeN8n(202);
    await requestDrill(s);
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(0);
    const [row] = await outboxRows(s);
    expect(row.status).toBe("failed");
    expect(row.lastError).toMatch(/N8N_WEBHOOK_URL/);
  });
});
