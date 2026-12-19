import { describe, expect, it } from "vitest";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { createApp } from "../src/app.js";
import {
  DemoResetRefusedError,
  DemoSeedRefusedError,
  seedDemoData,
} from "../src/lib/demoSeed/seedDemoData.js";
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

async function seed() {
  const storage = new MemoryPhotoStorage();
  const session = await authenticatedAgent();
  await seedDemoData(prisma, storage);
  return { ...session, storage };
}

describe("demo seed", () => {
  it("fills an empty database with Delivered services numbered YYYY-NNNN in date order", async () => {
    const { agent } = await seed();

    const services = await allServices(agent);

    expect(services.length).toBeGreaterThanOrEqual(24);
    expect(services.every(({ status }) => status === "DELIVERED")).toBe(true);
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
    expect(lastByYear.size).toBeGreaterThan(1);
  });

  it("gives every service a working public link and a positive total", async () => {
    const { agent } = await seed();
    const services = await allServices(agent);

    expect(new Set(services.map(({ publicToken }) => publicToken)).size).toBe(services.length);
    for (const { total } of services) {
      expect(Number.isInteger(total) && total > 0).toBe(true);
    }
    const sample = services[0];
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
    expect(customers.total).toBeGreaterThanOrEqual(24);
    const emails: string[] = customers.items.flatMap(({ email }: { email: string | null }) =>
      email ? [email] : [],
    );
    expect(emails.length).toBeGreaterThan(0);
    expect(emails.every((email) => email.endsWith("@example.com"))).toBe(true);

    const devices = await get(agent, "/api/devices");
    expect(devices.total).toBeGreaterThanOrEqual(24);

    const settings = await get(agent, "/api/settings");
    for (const field of ["name", "address", "phone", "email", "taxId"]) {
      expect(settings[field]).toEqual(expect.any(String));
    }
    expect(settings.email.endsWith("example.com")).toBe(true);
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
    const snapshot = async () => {
      const { agent } = await seed();
      const services = await allServices(agent);
      const details = await Promise.all(
        services.map(({ id }) => get(agent, `/api/services/${id}`)),
      );
      return {
        services: details.map((detail) => ({
          number: detail.number,
          date: detail.date,
          status: detail.status,
          description: detail.description,
          customerReport: detail.customerReport,
          customer: detail.customer.name,
          devices: detail.devices.map((d: { model: string }) => d.model),
          lines: detail.lines.map((l: { label: string; quantity: number; unitPrice: number }) => [
            l.label,
            l.quantity,
            l.unitPrice,
          ]),
        })),
        actions: (await get(agent, "/api/actions")).items.map(
          ({ name, price }: { name: string; price: number }) => [name, price],
        ),
        settings: await get(agent, "/api/settings"),
      };
    };

    const first = await snapshot();
    await resetDatabase();
    const second = await snapshot();

    expect(second).toEqual(first);
  });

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

    it("re-seeds the same data as the first run", async () => {
      const capture = async (agent: TestAgent) => {
        const services = await allServices(agent);
        const details = await Promise.all(
          services.map(({ id }) => get(agent, `/api/services/${id}`)),
        );
        return {
          services: details.map(({ number, date, status, description, lines }) => ({
            number,
            date,
            status,
            description,
            lines: lines.map((l: { label: string; unitPrice: number }) => [l.label, l.unitPrice]),
          })),
          settings: await get(agent, "/api/settings"),
        };
      };
      const { agent, storage } = await seed();
      const first = await capture(agent);

      await seedDemoData(prisma, storage, { reset: true, env: allowed });

      expect(await capture(agent)).toEqual(first);
    });
  });
});
