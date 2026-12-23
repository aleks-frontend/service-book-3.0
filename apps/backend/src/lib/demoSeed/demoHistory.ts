import type { Random } from "./random.js";

export type DemoStatus = "RECEIVED" | "IN_PROGRESS" | "COMPLETED" | "DELIVERED" | "CANCELLED";

/** Whether the work is done: Completed (ready for pickup) or Delivered. */
export function isFinished(status: DemoStatus) {
  return status === "COMPLETED" || status === "DELIVERED";
}

/** The history covers this many calendar months, the last one being the run date's. */
const MONTHS = 36;
/** Months (counted from the oldest) that stand out, or are quiet, or are almost empty. */
const STANDOUT = new Set([8, 20, 31]);
const QUIET = new Set([5, 17, 26]);
const NEAR_EMPTY = new Set([12]);

/**
 * The dates of about `total` services over three years, oldest first. Months carry
 * mild seasonality and noise, a few stand out and a few are quiet, so the earnings
 * chart does not read as a flat wall of bars. The last date is never after `todayUtc`.
 */
export function planServiceDates(random: Random, todayUtc: number, total: number): Date[] {
  const today = new Date(todayUtc);
  const months = Array.from({ length: MONTHS }, (_, k) => {
    const start = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (MONTHS - 1 - k), 1),
    );
    const daysInMonth = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const lastDay = k === MONTHS - 1 ? today.getUTCDate() : daysInMonth;
    const seasonal = 1 + 0.25 * Math.sin((2 * Math.PI * (start.getUTCMonth() + 2)) / 12);
    let weight = seasonal * (0.75 + 0.5 * random.next());
    if (STANDOUT.has(k)) weight *= 1.9;
    if (QUIET.has(k)) weight *= 0.45;
    if (NEAR_EMPTY.has(k)) weight *= 0.08;
    // The run date's month is only partly over.
    if (k === MONTHS - 1) weight *= Math.max(0.4, lastDay / daysInMonth);
    return { start, lastDay, weight };
  });

  const sum = months.reduce((acc, { weight }) => acc + weight, 0);
  const counts = months.map(({ weight }) => Math.round((weight / sum) * total));

  const dates: Date[] = [];
  months.forEach(({ start, lastDay }, k) => {
    const days = Array.from({ length: counts[k] }, () => random.int(1, lastDay)).sort(
      (a, b) => a - b,
    );
    for (const day of days) {
      dates.push(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), day)));
    }
  });
  return dates;
}

/**
 * The status of a service, given how many services came after it. The newest few
 * are still being worked on, so the active statuses stay within the latest weeks;
 * a few older ones were cancelled; everything else was delivered.
 */
export function statusFor(random: Random, newerCount: number): DemoStatus {
  if (newerCount < 3) return "RECEIVED";
  if (newerCount < 6) return "IN_PROGRESS";
  if (newerCount < 9) return "COMPLETED";
  if (newerCount < 14) {
    return random.pick<DemoStatus>([
      "RECEIVED",
      "IN_PROGRESS",
      "COMPLETED",
      "DELIVERED",
      "DELIVERED",
    ]);
  }
  return random.chance(0.035) ? "CANCELLED" : "DELIVERED";
}
