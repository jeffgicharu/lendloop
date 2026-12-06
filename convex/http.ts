import { httpRouter } from "convex/server";
import { v } from "convex/values";
import { validate } from "convex-helpers/validators";
import { internal } from "./_generated/api";
import { type ActionCtx, httpAction } from "./_generated/server";
import { activityArgs } from "./automation";
import { todayIn } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "./lib/signing";

const MAX_BODY_BYTES = 16 * 1024;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/**
 * Wraps an HTTP action so it only runs for requests signed by n8n with
 * AUTOMATION_API_SECRET. The raw body is read once, verified, and handed on.
 * Failures get a deliberately vague 401 so callers learn nothing about why.
 */
function signedAction(handler: (ctx: ActionCtx, rawBody: string) => Promise<Response>) {
  return httpAction(async (ctx, request) => {
    const secret = process.env.AUTOMATION_API_SECRET;
    if (!secret) {
      console.error("AUTOMATION_API_SECRET is not set; refusing automation request");
      return json(503, { error: "automation endpoint not configured" });
    }

    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_BODY_BYTES) return json(413, { error: "payload too large" });
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return json(413, { error: "payload too large" });

    const verdict = await verifySignature({
      secret,
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
      body: rawBody,
    });
    if (!verdict.ok) {
      console.warn(`Rejected automation request to ${new URL(request.url).pathname}: ${verdict.reason}`);
      return json(401, { error: "invalid signature" });
    }
    return await handler(ctx, rawBody);
  });
}

const http = httpRouter();

/** n8n "Overdue reminders" workflow: which borrowers to remind today. */
http.route({
  path: "/automation/overdue-loans",
  method: "GET",
  handler: signedAction(async (ctx) => {
    const today = todayIn();
    const loans = await ctx.runQuery(internal.automation.overdueLoans, { today });
    return json(200, { asOf: today, count: loans.length, loans });
  }),
});

const vActivityBody = v.object(activityArgs);

/** n8n write-back: the outcome of a notification or reminder. Idempotent. */
http.route({
  path: "/automation/activity",
  method: "POST",
  handler: signedAction(async (ctx, rawBody) => {
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json(400, { error: "body must be JSON" });
    }
    if (!validate(vActivityBody, body)) {
      return json(400, { error: "body does not match the activity schema" });
    }
    const { result } = await ctx.runMutation(internal.automation.recordActivity, body);
    if (result === "unknown_loan") return json(404, { error: "unknown loan" });
    if (result === "key_mismatch") return json(422, { error: "idempotencyKey does not match loanId and kind" });
    return json(200, { result });
  }),
});

export default http;
