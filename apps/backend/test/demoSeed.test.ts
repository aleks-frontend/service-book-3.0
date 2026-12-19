import { describe, expect, it } from "vitest";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { createApp } from "../src/app.js";
import { DemoSeedRefusedError, seedDemoData } from "../src/lib/demoSeed/seedDemoData.js";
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
});
