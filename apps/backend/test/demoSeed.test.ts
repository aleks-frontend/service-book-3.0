import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { THUMBNAIL_MAX_BYTES, THUMBNAIL_MAX_EDGE } from "@servicebook/schemas";
import { createApp } from "../src/app.js";
import {
  DemoResetRefusedError,
  DemoSeedRefusedError,
  seedDemoData,
} from "../src/lib/demoSeed/seedDemoData.js";
import { SCENARIOS } from "../src/lib/demoSeed/demoData.js";
import { PHOTO_NOTES } from "../src/lib/demoSeed/demoPhotos.js";
import { isFinished, type DemoStatus } from "../src/lib/demoSeed/demoHistory.js";
import { imageInfo } from "../src/lib/photoUploads.js";
import { prisma } from "../src/lib/prisma.js";
import { authenticatedAgent } from "./helpers.js";
import { MemoryPhotoStorage } from "./memoryPhotoStorage.js";
import { resetDatabase } from "./resetDatabase.js";

type ListedService = {
  id: string;
  number: string;
  publicToken: string;
  date: string;
  status: string;
  total: number;
  customer: { name: string; phone: string };
  devices: { manufacturer: string | null; model: string }[];
};

async function get(agent: TestAgent, path: string) {
  const response = await agent.get(path);
  expect(response.status).toBe(200);
  return response.body;
}

async function allServices(agent: TestAgent) {
  const items: ListedService[] = [];
  let cursor: string | undefined;
  do {
    const page = await get(agent, `/api/services?limit=50${cursor ? `&cursor=${cursor}` : ""}`);
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return items;
}

const DAY_MS = 24 * 60 * 60 * 1000;

type StableDetail = {
  number: string;
  date: string;
  status: string;
  description: string;
  customerReport: string | null;
  customer: { name: string };
  devices: { model: string }[];
  lines: { label: string; quantity: number; unitPrice: number }[];
};

type DetailedService = {
  devices: { model: string }[];
  lines: {
    type: "WORK" | "SALE";
    actionId: string | null;
    deviceId: string | null;
    quantity: number;
    unitPrice: number;
  }[];
};

/** The detail of every service, fetched a few at a time (each request opens its own socket). */
async function detailsOf<T = DetailedService>(agent: TestAgent, services: { id: string }[]) {
  const details: T[] = [];
  for (let i = 0; i < services.length; i += 8) {
    const chunk = services.slice(i, i + 8);
    details.push(...(await Promise.all(chunk.map(({ id }) => get(agent, `/api/services/${id}`)))));
  }
  return details;
}

async function allDetails(agent: TestAgent) {
  return detailsOf(agent, await allServices(agent));
}

async function allPages<T>(agent: TestAgent, path: string) {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const body = await get(agent, `${path}?page=${page}&pageSize=50`);
    items.push(...(body.items as T[]));
    if (items.length >= body.total) return items;
  }
}

function countBy<T>(items: T[], key: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

async function seed() {
  const storage = new MemoryPhotoStorage();
  const session = await authenticatedAgent({ photoStorage: storage });
  await seedDemoData(prisma, storage);
  return { ...session, storage };
}

describe("demo seed", { timeout: 60_000 }, () => {
  it("fills an empty database with about 400 services in all five statuses, numbered YYYY-NNNN in date order", async () => {
    const { agent } = await seed();

    const services = await allServices(agent);

    expect(services.length).toBeGreaterThanOrEqual(380);
    expect(services.length).toBeLessThanOrEqual(420);
    const byStatus = countBy(services, ({ status }) => status);
    for (const status of ["RECEIVED", "IN_PROGRESS", "COMPLETED", "DELIVERED", "CANCELLED"]) {
      expect(byStatus.get(status) ?? 0).toBeGreaterThan(0);
    }
    for (const status of ["RECEIVED", "IN_PROGRESS", "COMPLETED"]) {
      expect(byStatus.get(status)).toBeGreaterThanOrEqual(3);
    }
    expect(byStatus.get("DELIVERED")!).toBeGreaterThan(services.length * 0.75);
    expect(byStatus.get("CANCELLED")!).toBeLessThan(services.length * 0.08);
    expect(services.every(({ number }) => /^\d{4}-\d{4}$/.test(number))).toBe(true);
    expect(new Set(services.map(({ number }) => number)).size).toBe(services.length);

    const oldestFirst = [...services].reverse();
    const lastByYear = new Map<string, number>();
    let previousDate = "";
    for (const { number, date } of oldestFirst) {
      const [year, sequence] = number.split("-");
      expect(Number(sequence)).toBe((lastByYear.get(year) ?? 0) + 1);
      lastByYear.set(year, Number(sequence));
      expect(date >= previousDate).toBe(true);
      previousDate = date;
    }
    expect(lastByYear.size).toBeGreaterThanOrEqual(3);
  });

  it("keeps the active statuses in the latest weeks, history reaching about three years back", async () => {
    const { agent } = await seed();
    const services = await allServices(agent);

    const now = Date.now();
    const daysAgo = (date: string) => (now - Date.parse(date)) / DAY_MS;
    for (const service of services) {
      if (["RECEIVED", "IN_PROGRESS", "COMPLETED"].includes(service.status)) {
        expect(daysAgo(service.date)).toBeLessThan(60);
      }
    }
    const oldest = Math.max(...services.map(({ date }) => daysAgo(date)));
    expect(oldest).toBeGreaterThan(365 * 2.7);
    expect(oldest).toBeLessThan(365 * 3.3);
    expect(Math.min(...services.map(({ date }) => daysAgo(date)))).toBeLessThan(10);
  });

  it("shows earnings over several years with visible variation, leaving out cancelled services", async () => {
    const { agent } = await seed();
    const services = await allServices(agent);
    const from = services[services.length - 1].date;
    const to = new Date().toISOString().slice(0, 10);

    const { earnings, buckets } = await get(
      agent,
      `/api/statistics/earnings?from=${from}&to=${to}&bucket=month`,
    );

    const earned = services
      .filter(({ status }) => status !== "CANCELLED")
      .reduce((sum, { total }) => sum + total, 0);
    expect(earnings).toBe(earned);
    const monthly: number[] = buckets.map(({ earnings }: { earnings: number }) => earnings);
    expect(monthly.filter((value) => value > 0).length).toBeGreaterThanOrEqual(30);
    const years = new Set(
      buckets
        .filter(({ earnings }: { earnings: number }) => earnings > 0)
        .map(({ period }: { period: string }) => period.slice(0, 4)),
    );
    expect(years.size).toBeGreaterThanOrEqual(3);
    const sorted = [...monthly].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    expect(sorted[sorted.length - 1]).toBeGreaterThan(median * 1.5);
    expect(sorted[0]).toBeLessThan(median * 0.5);
  });

  it("has services with several devices, sale lines, several work lines, quantities and price overrides", async () => {
    const { agent } = await seed();
    const details = await allDetails(agent);
    const actions = await allPages<{ id: string; price: number }>(agent, "/api/actions");
    const priceOf = new Map(actions.map(({ id, price }) => [id, price]));

    expect(details.some((d) => d.devices.length >= 2)).toBe(true);
    expect(details.some((d) => d.lines.some((l) => l.type === "SALE"))).toBe(true);
    expect(details.some((d) => d.lines.filter((l) => l.type === "WORK").length >= 3)).toBe(true);
    expect(details.some((d) => d.lines.some((l) => l.quantity > 1))).toBe(true);
    expect(
      details.some((d) =>
        d.lines.some((l) => l.type === "WORK" && l.unitPrice !== priceOf.get(l.actionId!)),
      ),
    ).toBe(true);

    for (const { lines } of details) {
      for (const line of lines) {
        if (line.type === "WORK") {
          expect(line.actionId).toEqual(expect.any(String));
          expect(line.deviceId).toBeNull();
        } else {
          expect(line.deviceId).toEqual(expect.any(String));
          expect(line.actionId).toBeNull();
        }
        expect(Number.isInteger(line.unitPrice) && line.unitPrice >= 0).toBe(true);
        expect(line.quantity).toBeGreaterThan(0);
      }
    }
  });

  it("sells each sale line's own ownerless device, never one device twice", async () => {
    const { agent } = await seed();
    const details = await allDetails(agent);

    const soldIds = details.flatMap((d) =>
      d.lines.filter((l) => l.type === "SALE").map((l) => l.deviceId!),
    );
    expect(soldIds.length).toBeGreaterThan(1);
    expect(new Set(soldIds).size).toBe(soldIds.length);
    const sold = await prisma.device.findMany({ where: { id: { in: soldIds } } });
    expect(sold.every(({ ownerId }) => ownerId === null)).toBe(true);
  });

  it("has repeat customers, customers with several devices, missing optional fields and generic devices", async () => {
    const { agent } = await seed();
    const services = await allServices(agent);
    const customers = await allPages<{
      email: string | null;
      address: string | null;
      facebook: string | null;
    }>(agent, "/api/customers");
    const devices = await allPages<{
      manufacturer: string | null;
      owner: { id: string } | null;
    }>(agent, "/api/devices");

    const perCustomer = countBy(services, ({ customer }) => customer.name);
    expect([...perCustomer.values()].some((n) => n > 1)).toBe(true);
    const perOwner = countBy(
      devices.filter(({ owner }) => owner),
      ({ owner }) => owner!.id,
    );
    expect([...perOwner.values()].some((n) => n > 1)).toBe(true);
    expect(customers.length).toBeGreaterThanOrEqual(110);
    expect(customers.length).toBeLessThanOrEqual(130);
    expect(devices.length).toBeGreaterThanOrEqual(150);
    // About 180 customer devices, plus one ownerless device per sale line (about 40).
    expect(devices.length).toBeLessThanOrEqual(230);
    for (const field of ["email", "address", "facebook"] as const) {
      expect(customers.some((c) => c[field] === null)).toBe(true);
      expect(customers.some((c) => c[field] !== null)).toBe(true);
    }
    expect(devices.some(({ owner }) => owner === null)).toBe(true);
    expect(devices.some(({ manufacturer }) => manufacturer === null)).toBe(true);
  });

  it("gives every service a working public link and a positive total", async () => {
    const { agent } = await seed();
    const services = await allServices(agent);

    expect(new Set(services.map(({ publicToken }) => publicToken)).size).toBe(services.length);
    for (const { total, status } of services) {
      expect(Number.isInteger(total) && total >= 0).toBe(true);
      if (status === "DELIVERED" || status === "COMPLETED") expect(total).toBeGreaterThan(0);
    }
    const sample = services.find(({ status }) => status === "DELIVERED")!;
    const response = await request(createApp()).get(`/api/public/services/${sample.publicToken}`);
    expect(response.status).toBe(200);
    expect(response.body.number).toBe(sample.number);
    expect(response.body.lines.length).toBeGreaterThan(0);
  });

  it("seeds a computer-shop price list, customers, devices and the shop's Settings", async () => {
    const { agent } = await seed();

    const actions = await get(agent, "/api/actions");
    const names: string[] = actions.items.map(({ name }: { name: string }) => name);
    expect(actions.total).toBeGreaterThanOrEqual(12);
    expect(names.some((name) => /dijagnostik/i.test(name))).toBe(true);
    expect(names.some((name) => /ssd/i.test(name))).toBe(true);

    const customers = await get(agent, "/api/customers");
    expect(customers.total).toBeGreaterThanOrEqual(110);
    const emails: string[] = customers.items.flatMap(({ email }: { email: string | null }) =>
      email ? [email] : [],
    );
    expect(emails.length).toBeGreaterThan(0);
    expect(emails.every((email) => email.endsWith("@example.com"))).toBe(true);

    const devices = await get(agent, "/api/devices");
    expect(devices.total).toBeGreaterThanOrEqual(150);

    const settings = await get(agent, "/api/settings");
    for (const field of ["name", "address", "phone", "email", "taxId"]) {
      expect(settings[field]).toEqual(expect.any(String));
    }
    expect(settings.email.endsWith("example.com")).toBe(true);
  });

  it("gives the shop an original PNG logo and signature that fit the Settings limits", async () => {
    const { agent } = await seed();

    const settings = await get(agent, "/api/settings");
    for (const field of ["logo", "signature"]) {
      expect(settings[field]).toMatch(/^data:image\/(png|jpeg);base64,/);
      // The same value must be accepted back by the Settings page's own save.
      expect(
        (await agent.put("/api/settings").send({ ...settings, [field]: settings[field] })).status,
      ).toBe(200);
    }
    const publicLogo = await request(createApp()).get("/api/public/logo");
    expect(publicLogo.body.logo).toBe(settings.logo);
  });

  describe("log history", () => {
    type Entry = {
      type: "NOTE" | "STATUS_CHANGE" | "LEGACY_REMARK";
      text: string | null;
      fromStatus: string | null;
      toStatus: string | null;
      author: { id: string; name: string } | null;
      createdAt: string;
    };
    type WithLog = { service: ListedService; log: Entry[] };

    async function logsOf(agent: TestAgent) {
      const services = await allServices(agent);
      const result: WithLog[] = [];
      for (let i = 0; i < services.length; i += 8) {
        const chunk = services.slice(i, i + 8);
        result.push(
          ...(await Promise.all(
            chunk.map(async (service) => ({
              service,
              log: (await get(agent, `/api/services/${service.id}/log`)) as Entry[],
            })),
          )),
        );
      }
      return result;
    }

    it("ends every service's status-change chain at its current status, starting from Received", async () => {
      const { agent } = await seed();

      const all = await logsOf(agent);

      for (const { service, log } of all) {
        const changes = log.filter(({ type }) => type === "STATUS_CHANGE");
        let status = "RECEIVED";
        for (const change of changes) {
          expect(change.fromStatus).toBe(status);
          expect(change.toStatus).not.toBe(status);
          expect(change.text).toBeNull();
          status = change.toStatus!;
        }
        expect(status).toBe(service.status);
        if (service.status === "DELIVERED") {
          expect(changes.map(({ toStatus }) => toStatus)).toEqual([
            "IN_PROGRESS",
            "COMPLETED",
            "DELIVERED",
          ]);
        }
        if (service.status === "RECEIVED") expect(changes).toHaveLength(0);
      }
      expect(all.some(({ service }) => service.status === "CANCELLED")).toBe(true);
    }, 60_000);

    it("never dates an entry before its service, and keeps the log in order", async () => {
      const { agent } = await seed();

      for (const { service, log } of await logsOf(agent)) {
        let previous = Date.parse(service.date);
        for (const { createdAt } of log) {
          const at = Date.parse(createdAt);
          expect(at).toBeGreaterThanOrEqual(previous);
          previous = at;
        }
        expect(previous).toBeLessThanOrEqual(Date.now());
      }
    }, 60_000);

    it("has staff notes on some services, and authors the entries with the staff member", async () => {
      const { agent, staffMember } = await seed();

      const entries = (await logsOf(agent)).flatMap(({ log }) => log);

      expect(entries.some(({ type, text }) => type === "NOTE" && text)).toBe(true);
      expect(entries.every(({ type }) => type !== "LEGACY_REMARK")).toBe(true);
      expect(entries.length).toBeGreaterThan(400);
      for (const { author } of entries) expect(author?.id).toBe(staffMember.id);
    }, 60_000);

    it("seeds with no staff member present, leaving the authors empty", async () => {
      await seedDemoData(prisma, new MemoryPhotoStorage());
      const { agent } = await authenticatedAgent();

      const entries = (await logsOf(agent)).flatMap(({ log }) => log);

      expect(entries.length).toBeGreaterThan(400);
      expect(entries.every(({ author }) => author === null)).toBe(true);
    }, 60_000);

    it("gives Completed and Delivered services a customer report, on the public page too", async () => {
      const { agent } = await seed();
      const services = await allServices(agent);
      const finished = services.filter(({ status }) => isFinished(status as DemoStatus));

      expect(finished.length).toBeGreaterThan(0);
      for (const service of finished.slice(0, 40)) {
        const detail = await get(agent, `/api/services/${service.id}`);
        expect(detail.customerReport).toEqual(expect.any(String));
        expect(detail.customerReport.length).toBeGreaterThan(10);
        const page = await request(createApp()).get(`/api/public/services/${service.publicToken}`);
        expect(page.body.customerReport).toBe(detail.customerReport);
      }
    }, 60_000);

    it("writes Serbian Latin texts with č ć đ š ž and ő ű somewhere in the data", async () => {
      const { agent } = await seed();
      const services = await allServices(agent);
      const details = await detailsOf<{ description: string; customerReport: string | null }>(
        agent,
        services,
      );
      const notes = (await logsOf(agent)).flatMap(({ log }) => log.map(({ text }) => text ?? ""));
      const corpus = [
        ...details.flatMap((d) => [d.description, d.customerReport ?? ""]),
        ...services.map(({ customer }) => customer.name),
        ...notes,
      ].join("\n");

      for (const letter of ["č", "ć", "đ", "š", "ž", "ő", "ű"]) {
        expect(corpus).toContain(letter);
      }
      expect(corpus).toContain("Ne pali se");
    }, 60_000);
  });

  describe("photos", () => {
    type Entry = {
      type: string;
      text: string | null;
      photos: { id: string; width: number; height: number }[];
    };

    /** What each committed demo photo shows, as the description of a service it fits. */
    const FITS: Record<string, RegExp> = {
      "laptop-dusty-heatsink": /Pregreva se/,
      "laptop-missing-key": /nedostaju tasteri/,
      "laptop-cracked-hinge": /šarka/,
      "monitor-damaged-corner": /Monitor/,
      "desktop-bulging-capacitors": /Ne pali se/,
      "laptop-dented-corner": /Razbijen ekran|šarka/,
    };
    const file = (name: string) =>
      readFileSync(new URL(`../prisma/demo-photos/${name}`, import.meta.url));

    async function withPhotos(agent: TestAgent) {
      const found: { service: ListedService; description: string; log: Entry[] }[] = [];
      const services = await allServices(agent);
      for (let i = 0; i < services.length; i += 8) {
        await Promise.all(
          services.slice(i, i + 8).map(async (service) => {
            const log = (await get(agent, `/api/services/${service.id}/log`)) as Entry[];
            if (!log.some(({ photos }) => photos.length > 0)) return;
            const { description } = await get(agent, `/api/services/${service.id}`);
            found.push({ service, description, log });
          }),
        );
      }
      return found;
    }

    const keyOf = (location: string) => location.replace("https://photos.test/", "");

    it("attaches the six demo photos to services whose fault they show, written through the storage", async () => {
      const { agent, storage } = await seed();

      const found = await withPhotos(agent);

      const seen = new Set<string>();
      for (const { description, log } of found) {
        for (const { id, width, height } of log.flatMap(({ photos }) => photos)) {
          const full = await agent.get(`/api/photos/${id}`).expect(302);
          const thumb = await agent.get(`/api/photos/${id}/thumb`).expect(302);
          const object = storage.objects.get(keyOf(full.headers.location))!;
          const thumbnail = storage.objects.get(keyOf(thumb.headers.location))!;

          const name = Object.keys(FITS).find((n) => object.bytes.equals(file(`${n}.jpg`)));
          expect(name, "a committed demo photo").toBeDefined();
          expect(description).toMatch(FITS[name!]);
          expect(thumbnail.bytes.equals(file(`${name}.thumb.jpg`))).toBe(true);
          expect(object.type).toBe("image/jpeg");
          expect(thumbnail.bytes.length).toBeLessThanOrEqual(THUMBNAIL_MAX_BYTES);
          expect(Math.max(width, height)).toBeLessThanOrEqual(2048);
          seen.add(name!);
        }
      }
      expect([...seen].sort()).toEqual(Object.keys(FITS).sort());
    }, 60_000);

    it("records each photo's real width, height, type and size", async () => {
      const { storage } = await seed();

      const photos = await prisma.photo.findMany();

      expect(photos.length).toBeGreaterThanOrEqual(12);
      for (const photo of photos) {
        const bytes = storage.objects.get(photo.key)!.bytes;
        expect(photo.size).toBe(bytes.length);
        expect(photo.type).toBe("image/jpeg");
        const name = Object.keys(FITS).find((n) => bytes.equals(file(`${n}.jpg`)))!;
        const expected = {
          "laptop-dusty-heatsink": [2048, 1536],
          "laptop-cracked-hinge": [1920, 1440],
          "desktop-bulging-capacitors": [1200, 1600],
        }[name] ?? [1440, 1920];
        expect([photo.width, photo.height]).toEqual(expected);
        // the thumbnail respects the app's limits
        const thumbnail = storage.objects.get(photo.thumbnailKey)!;
        expect(thumbnail.bytes.length).toBeLessThanOrEqual(THUMBNAIL_MAX_BYTES);
        const info = imageInfo(thumbnail.bytes)!;
        expect(Math.max(info.width, info.height)).toBeLessThanOrEqual(THUMBNAIL_MAX_EDGE);
      }
    }, 60_000);

    it("puts photos on intake notes (the first entry of a log) and on a few staff notes, some with several", async () => {
      const { agent } = await seed();

      const logs = (await withPhotos(agent)).map(({ log }) => log);

      const intake = logs.filter((log) => log[0].type === "NOTE" && log[0].photos.length > 0);
      const later = logs.flatMap((log) => log.slice(1)).filter(({ photos }) => photos.length > 0);
      expect(intake.length).toBeGreaterThanOrEqual(8);
      expect(later.length).toBeGreaterThanOrEqual(1);
      expect(later.every(({ type, text }) => type === "NOTE" && text)).toBe(true);
      expect(logs.flat().some(({ photos }) => photos.length >= 2)).toBe(true);
      expect(logs.flat().some(({ text, photos }) => text === null && photos.length > 0)).toBe(true);
    }, 60_000);

    it("shows a photo among the newest services", async () => {
      const { agent } = await seed();

      const found = await withPhotos(agent);

      const newest = (await allServices(agent)).slice(0, 40).map(({ id }) => id);
      expect(found.some(({ service }) => newest.includes(service.id))).toBe(true);
    }, 60_000);

    it("leaves the storage holding exactly the photos' objects, after seeding and after a reset", async () => {
      const { storage } = await seed();
      const keysOfRows = async () =>
        (await prisma.photo.findMany()).flatMap(({ key, thumbnailKey }) => [key, thumbnailKey]);
      expect([...storage.objects.keys()].sort()).toEqual((await keysOfRows()).sort());
      const before = new Set(storage.objects.keys());
      expect(before.size).toBeGreaterThan(0);

      await seedDemoData(prisma, storage, { reset: true, env: { ALLOW_DEMO_RESET: "true" } });

      expect([...storage.objects.keys()].sort()).toEqual((await keysOfRows()).sort());
      for (const key of storage.objects.keys()) expect(before.has(key)).toBe(false);
    }, 60_000);

    it("deletes the objects it stored if the seed fails afterwards", async () => {
      const storage = new MemoryPhotoStorage();
      storage.failPutsAfter = 5;

      await expect(seedDemoData(prisma, storage)).rejects.toThrow();

      expect(storage.objects.size).toBe(0);
      expect(await prisma.service.count()).toBe(0);
    }, 60_000);
  });

  it("keys every photo plan to a scenario by its id", () => {
    const ids = SCENARIOS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { scenario } of PHOTO_NOTES) expect(ids).toContain(scenario);
  });

  it("refuses a database that already has data and changes nothing", async () => {
    const { agent } = await authenticatedAgent();
    await agent.post("/api/customers").send({ name: "Marko", phone: "0641234567" }).expect(201);

    await expect(seedDemoData(prisma, new MemoryPhotoStorage())).rejects.toBeInstanceOf(
      DemoSeedRefusedError,
    );

    expect((await get(agent, "/api/customers")).total).toBe(1);
    expect((await get(agent, "/api/actions")).total).toBe(0);
    expect(await allServices(agent)).toHaveLength(0);
  });

  it("gives identical data on stable fields when seeded into two fresh databases", async () => {
    /** The widths of the photos on each log entry, for the services that have any (a few at a time). */
    const photoWidths = async (agent: TestAgent, services: ListedService[]) => {
      const result: [string, number[][]][] = [];
      for (let i = 0; i < services.length; i += 8) {
        const chunk = await Promise.all(
          services.slice(i, i + 8).map(async ({ number, id }) => {
            const log = (await get(agent, `/api/services/${id}/log`)) as {
              photos: { width: number }[];
            }[];
            return [number, log.map(({ photos }) => photos.map(({ width }) => width))] as [
              string,
              number[][],
            ];
          }),
        );
        result.push(...chunk.filter(([, log]) => log.some((widths) => widths.length > 0)));
      }
      return result;
    };

    const snapshot = async () => {
      const { agent } = await seed();
      const services = await allServices(agent);
      const details = await detailsOf<StableDetail>(agent, services);
      return {
        services: details.map((detail) => ({
          number: detail.number,
          date: detail.date,
          status: detail.status,
          description: detail.description,
          customerReport: detail.customerReport,
          customer: detail.customer.name,
          devices: detail.devices.map((d: { model: string }) => d.model),
          lines: detail.lines.map((l) => [l.label, l.quantity, l.unitPrice]),
        })),
        actions: (await get(agent, "/api/actions")).items.map(
          ({ name, price }: { name: string; price: number }) => [name, price],
        ),
        settings: await get(agent, "/api/settings"),
        photos: await photoWidths(agent, services),
      };
    };

    const first = await snapshot();
    await resetDatabase();
    const second = await snapshot();

    expect(second).toEqual(first);
  }, 60_000);

  describe("--reset", () => {
    const allowed = { ALLOW_DEMO_RESET: "true" };

    it("is refused without ALLOW_DEMO_RESET=true and changes nothing", async () => {
      const { agent, storage } = await seed();
      const before = (await allServices(agent)).length;
      storage.objects.set("demo-photo", { bytes: Buffer.from("x"), type: "image/jpeg" });

      for (const env of [{}, { ALLOW_DEMO_RESET: "1" }, { ALLOW_DEMO_RESET: "false" }]) {
        await expect(seedDemoData(prisma, storage, { reset: true, env })).rejects.toBeInstanceOf(
          DemoResetRefusedError,
        );
      }

      expect(await allServices(agent)).toHaveLength(before);
      expect(storage.objects.has("demo-photo")).toBe(true);
    });

    it("wipes and re-seeds when allowed, keeping staff members and their session", async () => {
      const { agent, storage } = await seed();
      await agent.post("/api/customers").send({ name: "Marko", phone: "0641234567" }).expect(201);

      await seedDemoData(prisma, storage, { reset: true, env: allowed });

      const customers = await get(agent, "/api/customers");
      expect(customers.items.some(({ name }: { name: string }) => name === "Marko")).toBe(false);
      expect((await allServices(agent)).length).toBeGreaterThanOrEqual(24);
      expect(await prisma.user.count()).toBe(1);
      expect(await prisma.session.count()).toBe(1);
    });

    it("works on an empty database too", async () => {
      const { agent } = await authenticatedAgent();

      await seedDemoData(prisma, new MemoryPhotoStorage(), { reset: true, env: allowed });

      expect((await allServices(agent)).length).toBeGreaterThanOrEqual(24);
    });

    it("deletes the demo photos from the storage", async () => {
      const { storage } = await seed();
      const service = await prisma.service.findFirstOrThrow();
      const logEntry = await prisma.serviceLogEntry.create({
        data: { serviceId: service.id, type: "NOTE", text: "Prijem" },
      });
      await prisma.photo.create({
        data: {
          id: "00000000-0000-4000-8000-000000000001",
          logEntryId: logEntry.id,
          position: 0,
          key: "full.jpg",
          thumbnailKey: "thumb.jpg",
          type: "image/jpeg",
          width: 1,
          height: 1,
          size: 1,
        },
      });
      storage.objects.set("full.jpg", { bytes: Buffer.from("a"), type: "image/jpeg" });
      storage.objects.set("thumb.jpg", { bytes: Buffer.from("b"), type: "image/jpeg" });

      await seedDemoData(prisma, storage, { reset: true, env: allowed });

      expect(storage.objects.has("full.jpg")).toBe(false);
      expect(storage.objects.has("thumb.jpg")).toBe(false);
    });

    it("keeps the old data and its photo objects if the re-seed fails", async () => {
      const { storage } = await seed();
      const services = await prisma.service.count();
      const before = [...storage.objects.keys()].sort();
      expect(before.length).toBeGreaterThan(0);
      storage.failPutsAfter = 5;

      await expect(seedDemoData(prisma, storage, { reset: true, env: allowed })).rejects.toThrow();

      expect(await prisma.service.count()).toBe(services);
      expect([...storage.objects.keys()].sort()).toEqual(before);
    });

    it("re-seeds the same data as the first run", async () => {
      const capture = async (agent: TestAgent) => ({
        services: (await allServices(agent)).map(
          ({ number, date, status, total, customer, devices }) => ({
            number,
            date,
            status,
            total,
            customer: customer.name,
            devices: devices.map(({ model }) => model),
          }),
        ),
        actions: (await get(agent, "/api/actions")).items.map(
          ({ name, price }: { name: string; price: number }) => [name, price],
        ),
        settings: await get(agent, "/api/settings"),
      });
      const { agent, storage } = await seed();
      const first = await capture(agent);

      await seedDemoData(prisma, storage, { reset: true, env: allowed });

      expect(await capture(agent)).toEqual(first);
    });
  }, 60_000);
});
