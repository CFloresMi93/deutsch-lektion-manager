// Daily AI reset: Gemini's free quota and the per-user quotas restart at
// midnight in QUOTA_RESET_TIME_ZONE (specs/ia-control.md).
import { QUOTA_RESET_TIME_ZONE } from "./config";

const dateParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: QUOTA_RESET_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function wallClock(instant: Date) {
  const parts = Object.fromEntries(dateParts.formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    // Wall time read as if it were UTC, to measure the zone offset
    asUtcMs: Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ),
  };
}

const offsetMs = (instant: Date) => wallClock(instant).asUtcMs - Math.floor(instant.getTime() / 1000) * 1000;

/** The quota day of `now` in the reset time zone, as `YYYY-MM-DD`. */
export function quotaDay(now: Date): string {
  const { year, month, day } = wallClock(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The next midnight in the reset time zone after `now`, as a UTC instant. */
export function nextQuotaReset(now: Date): Date {
  const { year, month, day } = wallClock(now);
  const midnightAsUtc = Date.UTC(year, month - 1, day + 1);
  // Midnight is never inside a DST jump in this zone (they happen at 02:00),
  // so the offset at the first guess, corrected once, is exact.
  const guess = new Date(midnightAsUtc - offsetMs(new Date(midnightAsUtc)));
  return new Date(midnightAsUtc - offsetMs(guess));
}
