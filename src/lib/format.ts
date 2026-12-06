// Loan dates are calendar days ("YYYY-MM-DD"). Format them as such, without
// letting the browser's time zone shift them by a day.

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayWithWeekday = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function asUtcDate(isoDate: string) {
  return new Date(`${isoDate}T00:00:00Z`);
}

export function formatDay(isoDate: string, withWeekday = false) {
  return (withWeekday ? dayWithWeekday : dayFormat).format(asUtcDate(isoDate));
}

export function formatRange(startDate: string, endDate: string) {
  if (startDate === endDate) return formatDay(startDate, true);
  return `${formatDay(startDate, true)} – ${formatDay(endDate, true)}`;
}

export function daysInclusive(startDate: string, endDate: string) {
  return Math.round((asUtcDate(endDate).getTime() - asUtcDate(startDate).getTime()) / 86_400_000) + 1;
}

/** Today's date in the browser's own time zone, as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate: string, days: number) {
  return new Date(asUtcDate(isoDate).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });

/** "just now", "5 minutes ago", "yesterday", "2 days ago". */
export function timeAgo(timestamp: number, now = Date.now()) {
  const seconds = Math.round((timestamp - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return "just now";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  return relative.format(Math.round(seconds / 86_400), "day");
}
