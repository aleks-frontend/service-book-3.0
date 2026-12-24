import { expect, test, type Locator, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr).

const SHORT = { width: 1280, height: 520 };

async function post(page: Page, path: string, data: object) {
  const response = await page.request.post(path, { data });
  expect(response.ok()).toBe(true);
  return response.json();
}

/** A service open in its drawer, and enough actions to fill a picker's list. */
async function openAddLine(page: Page, name: string) {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  for (let n = 1; n <= 10; n++) {
    await post(page, "/api/actions", { name: `${name} ${n}`, price: 100 });
  }
  const customer = await post(page, "/api/customers", { name, phone: "0601" });
  const device = await post(page, "/api/devices", { model: name, ownerId: customer.id });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });
  await page.goto(`/services?service=${service.id}`);
  await page.getByRole("button", { name: "Dodaj stavku" }).click();
  return page.getByRole("dialog", { name: "Dodavanje stavke" });
}

/** The whole list is inside the window, and its last row can be scrolled to and clicked. */
async function expectListToFit(page: Page, lastRow: Locator) {
  const list = page.getByRole("listbox");
  // The list settles a frame after it opens, loads or the window changes.
  await expect(list).toBeInViewport({ ratio: 1 });
  await lastRow.scrollIntoViewIfNeeded();
  await expect(lastRow).toBeInViewport({ ratio: 1 });
  await lastRow.click({ trial: true });
}

test("a picker's list stays inside a short window when reopened and when it reloads", async ({
  page,
}) => {
  await page.setViewportSize(SHORT);
  const dialog = await openAddLine(page, "Ponovo");
  const picker = dialog.getByRole("combobox", { name: "Usluga" });
  const lastAction = page.getByRole("option").last();

  await picker.click();
  await expect(page.getByRole("option")).toHaveCount(10);
  await expectListToFit(page, lastAction);

  // Reopened, with the actions already cached and fetched again behind them.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  const refetched = page.waitForResponse((r) => r.url().includes("/api/actions?"));
  await picker.click();
  await refetched;
  await expectListToFit(page, lastAction);

  // A search reloads the list, and adds the "New action" row under the matches.
  await picker.fill("Ponovo");
  const createRow = page.getByRole("option", { name: "Nova usluga „Ponovo“" });
  await expect(createRow).toBeAttached();
  await expect(page.getByRole("option")).toHaveCount(11);
  await expectListToFit(page, createRow);
});

test("an open picker list is fitted again when the window is resized", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const dialog = await openAddLine(page, "Prozor");
  await dialog.getByRole("combobox", { name: "Usluga" }).click();
  await expect(page.getByRole("option")).toHaveCount(10);
  await expectListToFit(page, page.getByRole("option").last());

  await page.setViewportSize(SHORT);
  await expectListToFit(page, page.getByRole("option").last());

  await page.setViewportSize({ width: 375, height: 420 });
  await expectListToFit(page, page.getByRole("option").last());
});

test("on a phone, the owner list of a new device opened from a new service stays inside the window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await logIn(page);
  await expect(page).toHaveURL("/services");
  for (let n = 1; n <= 10; n++) {
    await post(page, "/api/customers", { name: `Vlasnik ${n}`, phone: "0602" });
  }
  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const serviceDialog = page.getByRole("dialog", { name: "Novi servis" });
  const customer = serviceDialog.getByRole("combobox", { name: "Mušterija *" });
  await customer.click();
  await page.getByRole("option").first().click();
  await serviceDialog.getByRole("button", { name: "Novi uređaj" }).click();
  const deviceDialog = page.getByRole("dialog", { name: "Novi uređaj" });
  const owner = deviceDialog.getByRole("combobox", { name: /Vlasnik/ });

  // The first open already has the customers cached.
  await owner.click();
  await expectListToFit(page, page.getByRole("option").last());

  await page.keyboard.press("Escape");
  await owner.click();
  await expectListToFit(page, page.getByRole("option").last());
});

test("the device list stays inside the window as picked devices wrap the field", async ({
  page,
}) => {
  await page.setViewportSize(SHORT);
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const customer = await post(page, "/api/customers", { name: "Zoran Zorić", phone: "0603" });
  for (let n = 1; n <= 10; n++) {
    await post(page, "/api/devices", {
      manufacturer: "Hewlett-Packard",
      model: `EliteBook 840 G${n}`,
      ownerId: customer.id,
    });
  }
  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const serviceDialog = page.getByRole("dialog", { name: "Novi servis" });
  await serviceDialog.getByRole("combobox", { name: "Mušterija *" }).fill("Zoran Zorić");
  await page.getByRole("option").filter({ hasText: "Zoran Zorić0603" }).click();
  await serviceDialog.getByRole("combobox", { name: /Uređaji/ }).click();
  await expect(page.getByRole("option").first()).toContainText("EliteBook");

  for (let picked = 1; picked <= 3; picked++) {
    await page.getByRole("option").first().click();
    await expectListToFit(page, page.getByRole("option").last());
  }
});
