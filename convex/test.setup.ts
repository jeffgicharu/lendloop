/// <reference types="vite/client" />
// Shared fixtures for the Convex tests. The file name has two dots, so the
// Convex CLI doesn't deploy it.

import { convexTest } from "convex-test";
import { expect, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

export const modules = import.meta.glob([
  "./**/*.{js,ts}",
  "!./**/*.test.ts",
  "!./test.setup.ts",
  "!./**/*.d.ts",
]);

/** 09:00 in Nairobi on Tuesday 10 March 2026. */
export const NOW = new Date("2026-03-10T06:00:00Z");
export const TODAY = "2026-03-10";

export const SECRETS = {
  N8N_WEBHOOK_URL: "http://n8n.test/webhook/lendloop/request-events",
  N8N_WEBHOOK_SECRET: "test-webhook-secret",
  AUTOMATION_API_SECRET: "test-automation-secret",
};

const PEOPLE = {
  alice: { name: "Alice Wanjiru", givenName: "Alice", email: "alice@example.com" },
  bob: { name: "Bob Otieno", givenName: "Bob", email: "bob@example.com" },
  carol: { name: "Carol Njeri", givenName: "Carol", email: "carol@example.com" },
  dana: { name: "Dana Admin", givenName: "Dana", email: "dana@example.com" },
};
type Person = keyof typeof PEOPLE;

/**
 * A fresh in-memory backend with four signed-in people: alice, bob and carol
 * are ordinary users, dana is an admin. Time is frozen at NOW and scheduled
 * functions only run when a test asks for them.
 */
export async function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  for (const [key, value] of Object.entries(SECRETS)) vi.stubEnv(key, value);
  vi.stubEnv("APP_TIMEZONE", "Africa/Nairobi");
  vi.stubEnv("APP_URL", "https://lendloop.test");

  const t = convexTest(schema, modules);
  const as = (who: Person) =>
    t.withIdentity({
      subject: who,
      issuer: "https://clerk.test",
      tokenIdentifier: `https://clerk.test|${who}`,
      ...PEOPLE[who],
      emailVerified: true,
    });

  const users = { alice: as("alice"), bob: as("bob"), carol: as("carol"), dana: as("dana") };
  for (const user of Object.values(users)) await user.mutation(api.users.syncProfile, {});
  await t.mutation(internal.users.setRole, { email: PEOPLE.dana.email, role: "admin" });

  const userId = async (who: Person) =>
    (await t.run(async (ctx) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", PEOPLE[who].email))
        .unique(),
    ))!._id;

  return { t, ...users, userId };
}

export type Setup = Awaited<ReturnType<typeof setup>>;

export async function listTool(
  user: Setup["alice"],
  overrides: Partial<{ name: string; category: "garden" | "power_tools" | "camping" }> = {},
): Promise<Id<"tools">> {
  return await user.mutation(api.tools.create, {
    name: "Cordless drill",
    category: "power_tools",
    condition: "good",
    description: "18V with two batteries.",
    ...overrides,
  });
}

/** Asserts that a call was refused with the given application error code. */
export async function expectRefused(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ data: { code } });
}
