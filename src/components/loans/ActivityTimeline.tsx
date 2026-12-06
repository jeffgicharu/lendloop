"use client";

import { timeAgo } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import type { ActivityItem, Perspective } from "./types";

/**
 * What the automations did for this loan, as reported back by n8n: emails
 * sent, reminders sent, and anything that failed.
 */
export function ActivityTimeline({
  items,
  perspective,
  counterpartName,
}: {
  items: ActivityItem[];
  perspective: Perspective | "admin";
  counterpartName: string;
}) {
  const now = useNow();
  if (items.length === 0) return null;

  return (
    <div className="mt-4 rounded-xl bg-paper/70 px-4 py-3">
      <p className="label-mono mb-2 text-muted">Activity</p>
      <ul className="space-y-1.5">
        {items.map((item, i) => {
          const { text, tone } = describe(item, perspective, counterpartName);
          return (
            <li key={`${item.kind}-${item.at}-${i}`} className="flex items-start gap-2.5 text-sm">
              <span
                aria-hidden="true"
                className={`mt-[0.45rem] size-2 shrink-0 rounded-full ${
                  tone === "ok" ? "bg-forest" : tone === "bad" ? "bg-danger" : "bg-line-strong"
                }`}
              />
              <span className={tone === "bad" ? "text-danger" : "text-ink-soft"}>
                {text} <span className="text-muted">· {timeAgo(item.at, now)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function describe(
  item: ActivityItem,
  perspective: Perspective | "admin",
  counterpartName: string,
): { text: string; tone: "ok" | "bad" | "pending" } {
  if (item.status === "queued") return { text: "Sending an email", tone: "pending" };
  if (item.status === "undeliverable") return { text: "Notification couldn't reach the mailer", tone: "bad" };

  const recipient = "recipient" in item ? item.recipient : undefined;
  const who =
    perspective === "admin"
      ? recipient === "borrower"
        ? "the borrower"
        : "the owner"
      : recipient === perspective
        ? "you"
        : counterpartName;

  if (item.kind === "overdue_reminder") {
    return item.status === "sent"
      ? { text: `Overdue reminder sent to ${who}`, tone: "ok" }
      : { text: `Overdue reminder to ${who} failed, will retry tomorrow`, tone: "bad" };
  }
  if (item.status === "sent") {
    return { text: who === "you" ? "You were emailed" : `${capitalise(who)} was emailed`, tone: "ok" };
  }
  return { text: `Email to ${who} failed`, tone: "bad" };
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
