import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { deletePhotoObjects, type PhotoStorage } from "../photoStorage.js";
import { newPublicToken, nextSequence } from "../serviceNumbers.js";
import {
  DEMO_ACTIONS,
  DEMO_SHOP,
  DEVICE_MODELS,
  EXTRA_WORK,
  FIRST_NAMES,
  HUNGARIAN_NAMES,
  LAST_NAMES,
  SALE_DEVICES,
  SCENARIOS,
  STREETS,
  type DeviceKind,
} from "./demoData.js";
import { isFinished, planServiceDates, statusFor, type DemoStatus } from "./demoHistory.js";
import { planLog } from "./demoLog.js";
import { loadDemoPhoto, newPhotoKeys, PHOTO_NOTES } from "./demoPhotos.js";
import { demoShopImages } from "./demoShopImages.js";
import { createRandom } from "./random.js";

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
 * row) inside the caller's transaction, so a failed re-seed rolls the wipe back.
 * Keeps staff members, sessions and accounts. Returns the removed photos' keys:
 * their objects are the caller's to delete once the transaction has committed.
 */
async function wipeDomainData(tx: Prisma.TransactionClient) {
  const photos = await tx.photo.findMany({ select: { key: true, thumbnailKey: true } });
  await tx.service.deleteMany(); // takes its devices links, lines, log entries and photo rows along
  await tx.device.deleteMany();
  await tx.customer.deleteMany();
  await tx.action.deleteMany();
  await tx.serviceNumberCounter.deleteMany();
  await tx.settings.deleteMany();
  return photos;
}

const CUSTOMER_COUNT = 120;
const SERVICE_COUNT = 400;

/** The customers' names, phone numbers and the like are worked out from their index. */
const HUNGARIAN_EVERY = 8;
const isHungarian = (index: number) => index % HUNGARIAN_EVERY === HUNGARIAN_EVERY - 1;

function customerName(index: number) {
  if (isHungarian(index)) {
    return HUNGARIAN_NAMES[Math.floor(index / HUNGARIAN_EVERY) % HUNGARIAN_NAMES.length];
  }
  // Steps coprime to the list lengths, so first and last names mix without repeating early.
  const first = FIRST_NAMES[(index * 5 + 3) % FIRST_NAMES.length];
  const last = LAST_NAMES[(index * 7 + 1) % LAST_NAMES.length];
  return `${first} ${last}`;
}

/** The last four digits of the customer's phone number, different for each index. */
function phoneTail(index: number) {
  return String(index * 37 + 100)
    .padStart(4, "0")
    .slice(-4);
}

type LineData = {
  type: "WORK" | "SALE";
  actionId: string | null;
  deviceId: string | null;
  label: string;
  quantity: number;
  unitPrice: number;
};

/** Removes diacritics so a name can go into an email address. */
function asciiLower(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "dj")
    .toLowerCase();
}

/**
 * Fills an empty database with a fictional, deterministic computer-repair shop:
 * price list, customers, devices, about three years of services in every status,
 * and the shop's Settings. Refuses (throws `DemoSeedRefusedError`) if the database
 * already holds a customer, device, service or action, and then changes nothing.
 * With `reset`, it wipes the domain data first, on a deployment that opted in.
 * Photos of repair situations go onto intake notes (and a few staff notes) of
 * fitting services, written through `photoStorage`.
 */
export async function seedDemoData(
  db: PrismaClient,
  photoStorage: PhotoStorage,
  { today = new Date(), reset = false, env = process.env }: SeedDemoOptions = {},
) {
  if (reset && env.ALLOW_DEMO_RESET !== "true") throw new DemoResetRefusedError();
  const random = createRandom(20240601);
  // The log has its own stream, so adding to it never shifts the services themselves.
  const logRandom = createRandom(20240602);
  // The photos have their own stream too, so they never shift the services or the log.
  const photoRandom = createRandom(20240603);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

  /** Objects written to the storage, to take back if the seed then fails. */
  const stored: { key: string; thumbnailKey: string }[] = [];
  /** What the photo notes need to know of each seeded service, oldest first. */
  const seeded: {
    id: string;
    date: Date;
    status: DemoStatus;
    scenarioId: string;
    lastLogAt: Date;
  }[] = [];

  /** Photos of the wiped data, whose objects go once the new data has committed. */
  let wiped: { key: string; thumbnailKey: string }[] = [];

  try {
    await db.$transaction(
      async (tx) => {
        // The wipe is part of this transaction: a seed that fails leaves the old data as it was.
        if (reset) wiped = await wipeDomainData(tx);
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

        // The log's author: an existing staff member, if there is one.
        const staff = await tx.user.findMany({ select: { id: true }, orderBy: { id: "asc" } });

        const shop = { ...DEMO_SHOP, ...demoShopImages() };
        await tx.settings.upsert({
          where: { id: 1 },
          create: { id: 1, ...shop },
          update: shop,
        });

        const actionRows = await Promise.all(
          DEMO_ACTIONS.map((action) => tx.action.create({ data: action })),
        );
        const actionByName = new Map(actionRows.map((row) => [row.name, row]));

        // Customers, each with one to three devices.
        const people = Array.from({ length: CUSTOMER_COUNT }, (_, index) => ({
          name: customerName(index),
          index,
        }));
        const owners: { id: string; kinds: Map<DeviceKind, string[]> }[] = [];
        for (const { name, index } of people) {
          const hasEmail = random.chance(0.7);
          const customer = await tx.customer.create({
            data: {
              name,
              phone: `06${random.int(0, 6)} 555 ${phoneTail(index)}`,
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
          const roll = random.next();
          const count = roll < 0.55 ? 1 : roll < 0.9 ? 2 : 3;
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
        const dates = planServiceDates(random, todayUtc, SERVICE_COUNT);
        for (const [index, date] of dates.entries()) {
          const status = statusFor(random, dates.length - 1 - index);
          // A scenario the customer has a device for.
          const owner = random.pick(owners);
          const fitting = SCENARIOS.filter((s) => s.kinds.some((kind) => owner.kinds.has(kind)));
          const scenario = random.pick(fitting.length > 0 ? fitting : SCENARIOS);
          const kind = scenario.kinds.find((k) => owner.kinds.has(k));
          const deviceIds: string[] = [];
          if (kind) {
            deviceIds.push(random.pick(owner.kinds.get(kind)!));
          } else {
            const spec = random.pick(DEVICE_MODELS[scenario.kinds[0]]);
            deviceIds.push((await tx.device.create({ data: { ...spec, ownerId: owner.id } })).id);
          }
          // Now and then the customer brings a second device of theirs.
          if (random.chance(0.12)) {
            const others = [...owner.kinds.values()].flat().filter((id) => !deviceIds.includes(id));
            if (others.length > 0) deviceIds.push(random.pick(others));
          }

          const year = date.getUTCFullYear();
          const finished = isFinished(status);
          const service = await tx.service.create({
            data: {
              year,
              sequence: await nextSequence(tx, year),
              publicToken: newPublicToken(),
              date,
              description: scenario.description,
              customerReport: finished ? scenario.report : null,
              status,
              customerId: owner.id,
              devices: { create: deviceIds.map((deviceId, position) => ({ deviceId, position })) },
            },
          });

          const work = scenario.work.map(({ action, quantity }, i) => ({
            action,
            quantity:
              quantity ??
              (i === 0 && deviceIds.length > 1
                ? deviceIds.length
                : action === "Proširenje RAM memorije" && random.chance(0.4)
                  ? 2
                  : 1),
          }));
          if (random.chance(0.15)) work.push({ action: random.pick(EXTRA_WORK), quantity: 1 });

          const lines: LineData[] = work.map(({ action, quantity }) => {
            const row = actionByName.get(action)!;
            // Now and then the price is negotiated away from the price list.
            const unitPrice = random.chance(0.15)
              ? Math.round((row.price * 0.9) / 100) * 100
              : row.price;
            return {
              type: "WORK",
              actionId: row.id,
              deviceId: null,
              label: row.name,
              quantity,
              unitPrice,
            };
          });
          if (finished && random.chance(0.1)) {
            // Each sale is of its own device, owned by nobody (a generic one the shop sold).
            const { manufacturer, model, price } = random.pick(SALE_DEVICES);
            const sold = await tx.device.create({ data: { manufacturer, model } });
            lines.push({
              type: "SALE",
              actionId: null,
              deviceId: sold.id,
              label: [manufacturer, model].filter(Boolean).join(" "),
              quantity: 1,
              unitPrice: price,
            });
          }
          // A service still being worked on, or cancelled, has only its first line so far.
          const kept = status === "RECEIVED" ? [] : finished ? lines : lines.slice(0, 1);
          await tx.serviceLine.createMany({
            data: kept.map((line, position) => ({ ...line, serviceId: service.id, position })),
          });

          const log = planLog(logRandom, { date, status, now: today });
          await tx.serviceLogEntry.createMany({
            data: log.map((entry) => ({
              ...entry,
              serviceId: service.id,
              authorId: staff.length > 0 ? logRandom.pick(staff).id : null,
            })),
          });
          seeded.push({
            id: service.id,
            date,
            status,
            scenarioId: scenario.id,
            lastLogAt: log.length > 0 ? log[log.length - 1].createdAt : date,
          });
        }

        // Photos: each planned note goes to a service whose fault the photos show.
        const used = new Set<string>();
        const loaded = new Map<string, ReturnType<typeof loadDemoPhoto>>();
        for (const plan of PHOTO_NOTES) {
          const candidates = seeded
            .filter(
              (svc) =>
                svc.scenarioId === plan.scenario &&
                !used.has(svc.id) &&
                (plan.kind === "intake" ||
                  (isFinished(svc.status) && svc.lastLogAt.getTime() + 60_000 <= today.getTime())),
            )
            .reverse(); // newest first
          if (candidates.length === 0) continue;
          const target = plan.recent
            ? photoRandom.pick(candidates.slice(0, 8))
            : photoRandom.pick(candidates);
          used.add(target.id);

          const files = plan.photos.map((name) => {
            if (!loaded.has(name)) loaded.set(name, loadDemoPhoto(name));
            return { file: loaded.get(name)!, ...newPhotoKeys(loaded.get(name)!) };
          });
          // The intake note is the service's first entry; a staff note follows its work.
          const createdAt =
            plan.kind === "intake"
              ? new Date(target.date.getTime() + 60_000)
              : new Date(target.lastLogAt.getTime() + 60_000);
          for (const { file, key, thumbnailKey } of files) {
            await photoStorage.put(key, file.bytes, file.type);
            stored.push({ key, thumbnailKey });
            await photoStorage.put(thumbnailKey, file.thumbnail, file.thumbnailType);
          }
          await tx.serviceLogEntry.create({
            data: {
              serviceId: target.id,
              type: "NOTE",
              text: plan.text,
              authorId: staff.length > 0 ? photoRandom.pick(staff).id : null,
              createdAt,
              photos: {
                create: files.map(({ file, id, key, thumbnailKey }, position) => ({
                  id,
                  position,
                  key,
                  thumbnailKey,
                  type: file.type,
                  width: file.width,
                  height: file.height,
                  size: file.bytes.length,
                })),
              },
            },
          });
        }
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
  } catch (error) {
    // Photos written before the failure have no rows; take their objects back.
    await deletePhotoObjects(photoStorage, stored);
    throw error;
  }
  // After the commit, so a failed seed never loses the bytes of photos that are still listed.
  await deletePhotoObjects(photoStorage, wiped);
}
