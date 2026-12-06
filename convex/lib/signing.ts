// HMAC-SHA256 request signing shared by both directions of the n8n
// integration (Convex -> n8n webhooks, n8n -> Convex HTTP actions).
//
//   X-LendLoop-Timestamp: <unix seconds>
//   X-LendLoop-Signature: v1=<hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)>
//
// Signing the timestamp with the body means a captured request can't be
// replayed outside the tolerance window, and a body can't be moved onto a
// different timestamp. GET requests sign an empty body.
//
// Uses Web Crypto so it runs in the default Convex runtime (no Node APIs).

export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const SIGNATURE_VERSION = "v1";
export const MAX_CLOCK_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

async function hmacKey(secret: string, usage: "sign" | "verify") {
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const bytes = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export async function computeSignature(secret: string, timestamp: string, body: string): Promise<string> {
  const key = await hmacKey(secret, "sign");
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return `${SIGNATURE_VERSION}=${toHex(mac)}`;
}

export async function signedHeaders(secret: string, body: string, nowMs: number = Date.now()) {
  const timestamp = Math.floor(nowMs / 1000).toString();
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: await computeSignature(secret, timestamp, body),
  };
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export async function verifySignature(args: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowMs?: number;
}): Promise<VerifyResult> {
  const { secret, timestamp, signature, body } = args;
  if (!timestamp || !signature) return { ok: false, reason: "missing signature headers" };
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "malformed timestamp" };

  const nowSeconds = Math.floor((args.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "timestamp outside tolerance" };
  }

  const [version, hex] = signature.split("=", 2);
  const mac = version === SIGNATURE_VERSION && hex ? fromHex(hex) : null;
  if (!mac) return { ok: false, reason: "malformed signature" };

  // subtle.verify compares in constant time.
  const key = await hmacKey(secret, "verify");
  const valid = await crypto.subtle.verify("HMAC", key, mac, encoder.encode(`${timestamp}.${body}`));
  return valid ? { ok: true } : { ok: false, reason: "signature mismatch" };
}
