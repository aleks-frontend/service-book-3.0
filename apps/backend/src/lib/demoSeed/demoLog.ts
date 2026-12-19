import type { DemoStatus } from "./demoHistory.js";
import type { Random } from "./random.js";
import { STAFF_NOTES } from "./demoData.js";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export type PlannedLogEntry =
  | { type: "STATUS_CHANGE"; fromStatus: DemoStatus; toStatus: DemoStatus; createdAt: Date }
  | { type: "NOTE"; text: string; createdAt: Date };

/** The statuses a service passed through after Received, ending at `status`. */
function chainTo(status: DemoStatus, random: Random): DemoStatus[] {
  switch (status) {
    case "RECEIVED":
      return [];
    case "IN_PROGRESS":
      return ["IN_PROGRESS"];
    case "COMPLETED":
      return ["IN_PROGRESS", "COMPLETED"];
    case "DELIVERED":
      return ["IN_PROGRESS", "COMPLETED", "DELIVERED"];
    case "CANCELLED":
      // Some were cancelled before any work began.
      return random.chance(0.4) ? ["CANCELLED"] : ["IN_PROGRESS", "CANCELLED"];
  }
}

/**
 * The log a real service would have: a status-change entry for each step from
 * Received to its current status, and now and then a staff note. Entries run in
 * order, none before the service's date or after `now` (a service dated today
 * is squeezed into the minutes before `now`).
 */
export function planLog(
  random: Random,
  { date, status, now }: { date: Date; status: DemoStatus; now: Date },
): PlannedLogEntry[] {
  const steps = chainTo(status, random);

  // Moments in time: the service's arrival, then each status change.
  const arrival = date.getTime() + (8 * 60 + random.int(0, 8 * 60)) * MINUTE_MS;
  const moments = [arrival];
  for (const [i] of steps.entries()) {
    const days = i === 0 ? 0.3 + 2.7 * random.next() : 0.5 + 4 * random.next();
    moments.push(moments[i] + Math.round(days * DAY_MS));
  }

  // Keep everything within [date, now], at least ten minutes apart.
  const gap = 10 * MINUTE_MS;
  const ceiling = Math.max(now.getTime(), date.getTime() + moments.length * gap);
  const times = moments.map((moment, i) => {
    const latest = ceiling - (moments.length - 1 - i) * gap;
    return Math.max(date.getTime() + i * gap, Math.min(moment, latest));
  });

  const entries: PlannedLogEntry[] = [];
  const note = (after: number, nextTime: number) => {
    const at = times[after] + 5 * MINUTE_MS;
    if (at + 2 * MINUTE_MS < nextTime) {
      entries.push({ type: "NOTE", text: random.pick(STAFF_NOTES), createdAt: new Date(at) });
    }
  };

  let from: DemoStatus = "RECEIVED";
  for (const [i, to] of steps.entries()) {
    // A note while the service waited in the status before this change.
    if (random.chance(0.35)) note(i, times[i + 1]);
    entries.push({
      type: "STATUS_CHANGE",
      fromStatus: from,
      toStatus: to,
      createdAt: new Date(times[i + 1]),
    });
    from = to;
  }
  // And now and then one after the latest change, if the service is still open.
  if ((status === "IN_PROGRESS" || status === "COMPLETED") && random.chance(0.5)) {
    note(steps.length, Math.min(times[steps.length] + DAY_MS, now.getTime()));
  }
  if (status === "RECEIVED" && random.chance(0.3)) note(0, now.getTime());
  return entries.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}
