#!/usr/bin/env node
// One-time local setup. Run after `npx convex dev` has configured a deployment
// and while it is running:
//
//   npm run setup
//
// It is safe to run again: existing secrets are kept, and the Clerk JWT
// template is only created if missing. Secret values are never printed and are
// passed to the Convex CLI on stdin, so they stay out of shell history and `ps`.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const n8nEnvPath = resolve(root, "n8n/.env");
const N8N_WEBHOOK_PATH = "lendloop/request-events";

function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const vars = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return vars;
}

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function step(message) {
  console.log(`• ${message}`);
}

// --- 1. Read what `npx convex dev` and the Clerk dashboard gave us ----------

const local = parseEnvFile(resolve(root, ".env.local"));
const publishableKey = local.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const clerkSecretKey = local.CLERK_SECRET_KEY;
const convexUrl = local.NEXT_PUBLIC_CONVEX_URL;
if (!publishableKey || !clerkSecretKey) {
  fail("Add NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY to .env.local (see .env.example).");
}
if (!convexUrl) fail("NEXT_PUBLIC_CONVEX_URL is missing from .env.local. Run `npx convex dev` first.");

// The publishable key is "pk_test_" + base64("<frontend-api-host>$").
const clerkHost = Buffer.from(publishableKey.split("_")[2] ?? "", "base64").toString("utf8").replace(/\$$/, "");
if (!clerkHost.includes(".")) fail("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY doesn't look like a Clerk publishable key.");
const issuer = `https://${clerkHost}`;

const isLocalConvex = /127\.0\.0\.1|localhost/.test(convexUrl);
const convexSiteUrl =
  local.NEXT_PUBLIC_CONVEX_SITE_URL ??
  (isLocalConvex ? convexUrl.replace(/:3210\b/, ":3211") : convexUrl.replace(".convex.cloud", ".convex.site"));

// --- 2. Clerk: a JWT template named "convex" ---------------------------------

const clerkApi = async (path, init = {}) => {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    ...init,
    headers: { authorization: `Bearer ${clerkSecretKey}`, "content-type": "application/json", ...init.headers },
  });
  if (!response.ok) fail(`Clerk API ${path} responded ${response.status}: ${await response.text()}`);
  return response.json();
};

const templates = await clerkApi("/jwt_templates");
if (templates.some((t) => t.name === "convex")) {
  step('Clerk JWT template "convex" already exists');
} else {
  // Only the claims LendLoop uses: a first name for display and a verified
  // email for notifications.
  await clerkApi("/jwt_templates", {
    method: "POST",
    body: JSON.stringify({
      name: "convex",
      lifetime: 60,
      allowed_clock_skew: 5,
      claims: {
        aud: "convex",
        name: "{{user.full_name}}",
        given_name: "{{user.first_name}}",
        email: "{{user.primary_email_address}}",
        email_verified: "{{user.email_verified}}",
      },
    }),
  });
  step('Created Clerk JWT template "convex"');
}

// --- 3. Shared secrets for the n8n integration -------------------------------

const secret = () => randomBytes(32).toString("hex");
const n8nEnv = parseEnvFile(n8nEnvPath);
const hadSecrets = Boolean(n8nEnv.N8N_WEBHOOK_SECRET && n8nEnv.AUTOMATION_API_SECRET);
const values = {
  ...parseEnvFile(resolve(root, "n8n/.env.example")),
  ...n8nEnv,
  N8N_WEBHOOK_SECRET: n8nEnv.N8N_WEBHOOK_SECRET || secret(),
  AUTOMATION_API_SECRET: n8nEnv.AUTOMATION_API_SECRET || secret(),
};
const template = existsSync(n8nEnvPath)
  ? readFileSync(n8nEnvPath, "utf8")
  : readFileSync(resolve(root, "n8n/.env.example"), "utf8");
const rendered = template.replace(/^([A-Z0-9_]+)=.*$/gm, (line, name) =>
  name in values ? `${name}=${values[name]}` : line,
);
writeFileSync(n8nEnvPath, rendered, { mode: 0o600 });
step(hadSecrets ? "Kept the existing secrets in n8n/.env" : "Wrote n8n/.env with fresh secrets");

// --- 4. Convex deployment environment ---------------------------------------

const convexEnv = {
  CLERK_JWT_ISSUER_DOMAIN: issuer,
  N8N_WEBHOOK_URL: isLocalConvex
    ? `http://localhost:5678/webhook/${N8N_WEBHOOK_PATH}`
    : local.N8N_PUBLIC_WEBHOOK_URL ?? "",
  N8N_WEBHOOK_SECRET: values.N8N_WEBHOOK_SECRET,
  AUTOMATION_API_SECRET: values.AUTOMATION_API_SECRET,
  APP_URL: local.APP_URL ?? "http://localhost:3000",
  APP_TIMEZONE: local.APP_TIMEZONE ?? "Africa/Nairobi",
};
for (const [name, value] of Object.entries(convexEnv)) {
  if (!value) {
    console.warn(`  ! Skipped ${name}: a cloud deployment needs N8N_PUBLIC_WEBHOOK_URL in .env.local (see README)`);
    continue;
  }
  const result = spawnSync("npx", ["convex", "env", "set", name], {
    cwd: root,
    input: value,
    encoding: "utf8",
    stdio: ["pipe", "ignore", "pipe"],
  });
  if (result.status !== 0) fail(`Couldn't set ${name} on Convex. Is \`npx convex dev\` running?\n${result.stderr}`);
}
step(`Set ${Object.keys(convexEnv).join(", ")} on the Convex deployment`);

console.log(`
Done. Clerk issuer: ${issuer}
Convex HTTP actions: ${convexSiteUrl}${
  isLocalConvex
    ? ""
    : `\n  ! n8n defaults to a local Convex backend. Put CONVEX_SITE_URL=${convexSiteUrl} in .env before docker compose up.`
}

Next: docker compose up -d   (n8n on http://localhost:5678, Mailpit on http://localhost:8025)
`);
