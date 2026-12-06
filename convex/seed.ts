// Demo data so a fresh deployment has a board worth looking at:
//   npx convex run seed:demo
// Internal, so only someone with the deployment's admin key can run it. The
// demo neighbours can't sign in; they exist to lend, borrow and be reminded.
// Running it again does nothing.

import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import type { Category, Condition } from "./lib/catalog";
import { addDays, todayIn } from "./lib/dates";

const NEIGHBOURS = [
  { key: "amina", name: "Amina", trustedLender: true },
  { key: "brian", name: "Brian", trustedLender: false },
  { key: "wanjiku", name: "Wanjiku", trustedLender: true },
  { key: "otieno", name: "Otieno", trustedLender: false },
] as const;
type Key = (typeof NEIGHBOURS)[number]["key"];

const TOOLS: { owner: Key; name: string; category: Category; condition: Condition; description: string }[] = [
  { owner: "amina", name: "Cordless drill", category: "power_tools", condition: "good", description: "18V with two batteries and a set of masonry bits." },
  { owner: "amina", name: "Extension ladder", category: "ladders", condition: "fair", description: "Extends to 5 m. Heavy, so bring a friend to carry it." },
  { owner: "brian", name: "Pressure washer", category: "cleaning", condition: "like_new", description: "Good for driveways and the car. Hose and patio attachment included." },
  { owner: "brian", name: "Two-person tent", category: "camping", condition: "good", description: "Pitches in ten minutes. Pegs and footprint in the bag." },
  { owner: "wanjiku", name: "Hedge trimmer", category: "garden", condition: "good", description: "Electric, 60 cm blade, 10 m cable." },
  { owner: "wanjiku", name: "Stand mixer", category: "kitchen", condition: "like_new", description: "With dough hook, whisk and paddle." },
  { owner: "wanjiku", name: "Wheelbarrow", category: "garden", condition: "well_used", description: "Solid tyre, never goes flat." },
  { owner: "otieno", name: "Jigsaw", category: "power_tools", condition: "good", description: "Variable speed. A few spare wood blades." },
  { owner: "otieno", name: "Camping stove", category: "camping", condition: "fair", description: "Single burner. Gas canister not included." },
  { owner: "otieno", name: "Socket set", category: "automotive", condition: "good", description: "Metric, 1/4 and 1/2 inch drives." },
];

export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", "demo|amina"))
      .unique();
    if (existing) return { created: false, message: "Demo data already exists." };

    const users = {} as Record<Key, Id<"users">>;
    for (const n of NEIGHBOURS) {
      users[n.key] = await ctx.db.insert("users", {
        tokenIdentifier: `demo|${n.key}`,
        name: n.name,
        email: `${n.key}@demo.lendloop.local`,
        role: "user",
        trustedLender: n.trustedLender,
      });
    }

    const tools: Record<string, Id<"tools">> = {};
    for (const tool of TOOLS) {
      const { owner, ...fields } = tool;
      tools[tool.name] = await ctx.db.insert("tools", { ownerId: users[owner], ...fields });
    }

    const today = todayIn();
    const loan = (tool: string, lender: Key, borrower: Key, start: number, end: number, status: "pending" | "approved") =>
      ctx.db.insert("loans", {
        toolId: tools[tool],
        lenderId: users[lender],
        borrowerId: users[borrower],
        startDate: addDays(today, start),
        endDate: addDays(today, end),
        status,
        ...(status === "approved" ? { decidedAt: Date.now() } : {}),
      });

    // Out on loan and due back in a few days.
    await loan("Pressure washer", "brian", "amina", -1, 3, "approved");
    // Was due back two days ago: the overdue-reminder workflow picks this up.
    await loan("Jigsaw", "otieno", "brian", -6, -2, "approved");
    // Waiting for Wanjiku to decide.
    await loan("Hedge trimmer", "wanjiku", "otieno", 2, 4, "pending");

    return { created: true, message: `Added ${NEIGHBOURS.length} neighbours, ${TOOLS.length} tools and 3 loans.` };
  },
});
