import type { PrismaClient } from "../../generated/prisma/client.js";
import { deletePhotoObjects, type PhotoStorage } from "../photoStorage.js";
import { newPublicToken, nextSequence } from "../serviceNumbers.js";
import {
  DEMO_ACTIONS,
  DEMO_SHOP,
  DEVICE_MODELS,
  FIRST_NAMES,
  HUNGARIAN_NAMES,
  LAST_NAMES,
  SCENARIOS,
  STREETS,
  type DeviceKind,
} from "./demoData.js";

/** Thrown when the database already holds data the seed would mix with. */
export class DemoSeedRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoSeedRefusedError";
  }
}

/** Thrown when a reset is asked for on a deployment that has not opted in to it. */
export class DemoResetRefusedError extends Error {
  constructor() {
    super(
      "Resetting wipes the shop's data, so it only works on a deployment that sets ALLOW_DEMO_RESET=true (QA and demo deployments only, never production).",
    );
    this.name = "DemoResetRefusedError";
  }
}

export type SeedDemoOptions = {
  /** The run date: history ends here. Defaults to now. */
  today?: Date;
  /**
   * Wipe the domain data first (see `resetDemoData`). Refused with
   * `DemoResetRefusedError` unless `env.ALLOW_DEMO_RESET` is "true".
   */
  reset?: boolean;
  /** Where the opt-in is read from. Defaults to `process.env`. */
  env?: Record<string, string | undefined>;
};

/**
 * Removes the domain data (customers, devices, actions, services with their
 * lines, log entries and photo rows, the service number counter, the Settings
 * row) and deletes the photos' objects from the storage. Keeps staff members,
 * sessions and accounts. No opt-in check here: `seedDemoData` makes it.
 */
async function resetDemoData(db: PrismaClient, photoStorage: PhotoStorage) {
  const photos = await db.photo.findMany({ select: { key: true, thumbnailKey: true } });
  await db.$transaction([
    db.service.deleteMany(), // takes its devices links, lines, log entries and photo rows along
    db.device.deleteMany(),
    db.customer.deleteMany(),
    db.action.deleteMany(),
    db.serviceNumberCounter.deleteMany(),
    db.settings.deleteMany(),
  ]);
  // After the commit, so a failed wipe never loses the bytes of photos that are still listed.
  await deletePhotoObjects(photoStorage, photos);
}

const CUSTOMER_COUNT = 32;
const SERVICE_COUNT = 48;
const HISTORY_DAYS = 440;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A small seeded pseudo-random generator (mulberry32): the same seed, the same run. */
function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)],
    chance: (p: number) => next() < p,
  };
}

/** Removes diacritics so a name can go into an email address. */
function asciiLower(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "dj")
    .toLowerCase();
}

/**
 * Fills an empty database with a small, fictional, deterministic computer-repair
 * shop: price list, customers, devices, Delivered services with work lines, and
 * the shop's Settings. Refuses (throws `DemoSeedRefusedError`) if the database
 * already holds a customer, device, service or action, and then changes nothing.
 * With `reset`, it wipes the domain data first, on a deployment that opted in.
 * The photo storage is for the photos of later slices.
 */
export async function seedDemoData(
  db: PrismaClient,
  photoStorage: PhotoStorage,
  { today = new Date(), reset = false, env = process.env }: SeedDemoOptions = {},
) {
  void photoStorage;
  if (reset) {
    if (env.ALLOW_DEMO_RESET !== "true") throw new DemoResetRefusedError();
    await resetDemoData(db, photoStorage);
  }
  const random = createRandom(20240601);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

  await db.$transaction(
    async (tx) => {
      const [customers, devices, services, actions] = await Promise.all([
        tx.customer.count(),
        tx.device.count(),
        tx.service.count(),
        tx.action.count(),
      ]);
      const existing = [
        [customers, "customers"],
        [devices, "devices"],
        [services, "services"],
        [actions, "actions"],
      ].filter(([count]) => count !== 0);
      if (existing.length > 0) {
        throw new DemoSeedRefusedError(
          `The database is not empty (it has ${existing.map(([n, what]) => `${n} ${what}`).join(", ")}); the demo seed only fills an empty database.`,
        );
      }

      await tx.settings.upsert({
        where: { id: 1 },
        create: { id: 1, ...DEMO_SHOP },
        update: DEMO_SHOP,
      });

      const actionRows = await Promise.all(
        DEMO_ACTIONS.map((action) => tx.action.create({ data: action })),
      );
      const actionByName = new Map(actionRows.map((row) => [row.name, row]));

      // Customers, each with one to three devices.
      const people = Array.from({ length: CUSTOMER_COUNT }, (_, i) => {
        const hungarian = i % 8 === 7;
        const name = hungarian
          ? HUNGARIAN_NAMES[Math.floor(i / 8) % HUNGARIAN_NAMES.length]
          : `${FIRST_NAMES[(i * 5 + 3) % FIRST_NAMES.length]} ${LAST_NAMES[(i * 7 + 1) % LAST_NAMES.length]}`;
        return { name, index: i };
      });
      const owners: { id: string; kinds: Map<DeviceKind, string[]> }[] = [];
      for (const { name, index } of people) {
        const hasEmail = random.chance(0.7);
        const customer = await tx.customer.create({
          data: {
            name,
            phone: `06${random.int(0, 6)} 555 ${String(index * 37 + 100)
              .padStart(4, "0")
              .slice(-4)}`,
            email: hasEmail ? `${asciiLower(name).replace(/\s+/g, ".")}@example.com` : null,
            address: random.chance(0.5)
              ? `${random.pick(STREETS)} ${random.int(1, 120)}, Novi Sad`
              : null,
            facebook: random.chance(0.12)
              ? `facebook.com/${asciiLower(name).replace(/\s+/g, ".")}`
              : null,
          },
        });
        const kinds = new Map<DeviceKind, string[]>();
        const count = random.int(1, 3);
        for (let d = 0; d < count; d++) {
          const kind = random.pick<DeviceKind>([
            "laptop",
            "laptop",
            "laptop",
            "desktop",
            "monitor",
            "accessory",
          ]);
          const spec = random.pick(DEVICE_MODELS[kind]);
          const device = await tx.device.create({
            data: {
              ...spec,
              ownerId: customer.id,
              serialNumber: random.chance(0.6) ? `SN${random.int(100000, 999999)}` : null,
            },
          });
          kinds.set(kind, [...(kinds.get(kind) ?? []), device.id]);
        }
        owners.push({ id: customer.id, kinds });
      }

      // Oldest first, so service numbers rise with the date.
      const daysAgo = Array.from({ length: SERVICE_COUNT }, () => random.int(5, HISTORY_DAYS)).sort(
        (a, b) => b - a,
      );
      for (const days of daysAgo) {
        const date = new Date(todayUtc - days * DAY_MS);
        // A scenario the customer has a device for.
        const owner = random.pick(owners);
        const fitting = SCENARIOS.filter((s) => s.kinds.some((kind) => owner.kinds.has(kind)));
        const scenario = random.pick(fitting.length > 0 ? fitting : SCENARIOS);
        const kind = scenario.kinds.find((k) => owner.kinds.has(k));
        let deviceId: string;
        if (kind) {
          deviceId = random.pick(owner.kinds.get(kind)!);
        } else {
          const spec = random.pick(DEVICE_MODELS[scenario.kinds[0]]);
          deviceId = (await tx.device.create({ data: { ...spec, ownerId: owner.id } })).id;
        }

        const year = date.getUTCFullYear();
        const service = await tx.service.create({
          data: {
            year,
            sequence: await nextSequence(tx, year),
            publicToken: newPublicToken(),
            date,
            description: scenario.description,
            customerReport: scenario.report,
            status: "DELIVERED",
            customerId: owner.id,
            devices: { create: [{ deviceId, position: 0 }] },
          },
        });
        await tx.serviceLine.createMany({
          data: scenario.work.map(({ action, quantity = 1 }, position) => {
            const row = actionByName.get(action)!;
            // Now and then the price is negotiated away from the price list.
            const unitPrice = random.chance(0.15)
              ? Math.round((row.price * 0.9) / 100) * 100
              : row.price;
            return {
              serviceId: service.id,
              type: "WORK" as const,
              actionId: row.id,
              label: row.name,
              quantity,
              unitPrice,
              position,
            };
          }),
        });
      }
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
