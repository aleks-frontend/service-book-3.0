import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { DEMO_SHOP } from "../apps/backend/src/lib/demoSeed/demoData.js";
import { readDownload } from "./documents.js";
import { e2eEnv } from "./env.js";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr). The PDFs are made in the browser, so this is where the demo
// seed's acceptance criteria for them (#83, #84) are checked, on a database the seed filled.

test.describe.configure({ mode: "serial" });

const run = (command: string, env: Record<string, string> = {}) =>
  execSync(command, { env: { ...process.env, ...e2eEnv, ...env }, stdio: "pipe" });

test.beforeAll(() => {
  // Start from the empty database with the staff member, then fill it with the demo shop.
  run("npx tsx e2e/seed.ts");
  run("npx tsx apps/backend/src/scripts/seedDemo.ts", { ALLOW_DEMO_RESET: "true" });
});

// The demo data would skew the specs that follow, which expect their own data only.
test.afterAll(() => {
  run("npx tsx e2e/seed.ts");
});

test("the intake receipt and the service report of a seeded, delivered service carry the demo identity and the customer report", async ({
  page,
  baseURL,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");

  const get = async (path: string) => {
    const response = await page.request.get(path);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const { items } = await get("/api/services?limit=50");
  const listed = items.find(({ status }: { status: string }) => status === "DELIVERED");
  expect(listed).toBeDefined();
  const service = await get(`/api/services/${listed.id}`);
  expect(service.customerReport).toEqual(expect.any(String));

  const print = async (menuItem: string) => {
    await page.goto(`/services?service=${service.id}`);
    const download = page.waitForEvent("download");
    await page
      .getByRole("dialog", { name: `Servis ${service.number}` })
      .getByRole("button", { name: "Štampa" })
      .click();
    await page.getByRole("menuitem", { name: menuItem }).click();
    return readDownload(await download);
  };

  const identity = [
    DEMO_SHOP.name,
    DEMO_SHOP.address,
    `${DEMO_SHOP.phone} · ${DEMO_SHOP.email}`,
    `PIB ${DEMO_SHOP.taxId}`,
    service.customer.name,
  ];

  const receipt = await print("Prijemnica");
  for (const text of [...identity, `Prijemnica ${service.number}`, service.description]) {
    expect(receipt.text).toContain(text);
  }
  // The demo logo, the demo signature and the QR code of the public link.
  expect(receipt.imageCount).toBe(3);
  expect(receipt.qrCodes).toEqual([`${baseURL}/s/${service.publicToken}`]);

  const report = await print("Izveštaj o servisu");
  for (const text of [
    ...identity,
    `Izveštaj o servisu ${service.number}`,
    "Izveštaj za mušteriju",
    // The customer report, as the text items of the page come out of the PDF.
    service.customerReport.replace(/\s+/g, " "),
  ]) {
    expect(report.text).toContain(text);
  }
  expect(report.imageCount).toBe(3);
  expect(report.qrCodes).toEqual([`${baseURL}/s/${service.publicToken}`]);
});
