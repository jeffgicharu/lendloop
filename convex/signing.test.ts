// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { computeSignature, signedHeaders, verifySignature } from "./lib/signing";

const secret = "s3cret";
const now = Date.UTC(2026, 2, 10, 6, 0, 0);
const ts = Math.floor(now / 1000).toString();

describe("request signing", () => {
  test("matches a plain HMAC-SHA256 of `${timestamp}.${body}`, as n8n computes it", async () => {
    const body = '{"hello":"wörld"}';
    const expected = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
    expect(await computeSignature(secret, ts, body)).toBe(`v1=${expected}`);
  });

  test("round-trips", async () => {
    const headers = await signedHeaders(secret, "{}", now);
    const result = await verifySignature({
      secret,
      timestamp: headers["x-lendloop-timestamp"],
      signature: headers["x-lendloop-signature"],
      body: "{}",
      nowMs: now,
    });
    expect(result).toEqual({ ok: true });
  });

  test.each([
    ["missing headers", { timestamp: null, signature: null }, "missing signature headers"],
    ["a malformed timestamp", { timestamp: "yesterday" }, "malformed timestamp"],
    ["an old timestamp", { timestamp: String(Number(ts) - 301) }, "timestamp outside tolerance"],
    ["a future timestamp", { timestamp: String(Number(ts) + 301) }, "timestamp outside tolerance"],
    ["an unknown version", { signature: "v2=abc" }, "malformed signature"],
    ["a truncated signature", { signature: "v1=abcd" }, "malformed signature"],
    ["the wrong key", { secret: "other" }, "signature mismatch"],
    ["a different body", { body: '{"x":2}' }, "signature mismatch"],
  ])("rejects %s", async (_label, overrides, reason) => {
    const signature = await computeSignature(secret, ts, '{"x":1}');
    const result = await verifySignature({
      secret,
      timestamp: ts,
      signature,
      body: '{"x":1}',
      nowMs: now,
      ...overrides,
    });
    expect(result).toEqual({ ok: false, reason });
  });

  test("rejects a signature computed for a different timestamp", async () => {
    const signature = await computeSignature(secret, String(Number(ts) - 10), "{}");
    expect(await verifySignature({ secret, timestamp: ts, signature, body: "{}", nowMs: now })).toEqual({
      ok: false,
      reason: "signature mismatch",
    });
  });
});
