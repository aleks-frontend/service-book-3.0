import { expect, test, type Locator, type Page } from "@playwright/test";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr).

const SHORT = { width: 1280, height: 520 };

async function openNewService(page: Page) {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  for (let n = 1; n <= 10; n++) {
    const data = { name: `Skrol ${n}`, phone: "0604" };
    expect((await page.request.post("/api/customers", { data })).ok()).toBe(true);
  }
  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  return page.getByRole("dialog", { name: "Novi servis" });
}

/** Turns the wheel over the dialog's body, in its padding, which no list covers. */
async function wheelBody(page: Page, dialog: Locator, deltaY: number) {
  const box = (await dialog.locator("[data-dialog-body]").boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.wheel(0, deltaY);
}

/** An open list never reaches up over the dialog's header, title and close button. */
async function expectBelowHeader(page: Page, dialog: Locator) {
  const header = (await dialog.locator("[data-dialog-header]").boundingBox())!;
  await expect
    .poll(async () => (await page.getByRole("listbox").boundingBox())!.y)
    .toBeGreaterThanOrEqual(header.y + header.height);
  await expect(page.getByRole("listbox")).toBeInViewport({ ratio: 1 });
}

/** The "New device" dialog over a new service, with its owner picker. */
async function openNewDevice(page: Page) {
  const dialog = await openNewService(page);
  await dialog.getByRole("combobox", { name: "Mušterija *" }).click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("button", { name: "Novi uređaj" }).click();
  const device = page.getByRole("dialog", { name: "Novi uređaj" });
  return { device, owner: device.getByRole("combobox", { name: /Vlasnik/ }) };
}

test("a picker's list closes once its field is scrolled out of the dialog body", async ({
  page,
}) => {
  await page.setViewportSize(SHORT);
  const dialog = await openNewService(page);
  const customer = dialog.getByRole("combobox", { name: "Mušterija *" });
  await customer.click();
  await expect(page.getByRole("option")).toHaveCount(10);

  // The keyboard scrolls the list itself, which stays open.
  for (let n = 1; n < 10; n++) await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option").last()).toBeInViewport();

  // A nudge leaves the field in view: the list follows it, under the header.
  await wheelBody(page, dialog, 20);
  await expectBelowHeader(page, dialog);
  await expect(customer).toHaveAttribute("aria-expanded", "true");

  await wheelBody(page, dialog, 2000);
  await expect(customer).not.toBeInViewport();
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("a picker's list closes when its field is scrolled under the dialog footer", async ({
  page,
}) => {
  await page.setViewportSize(SHORT);
  const { device, owner } = await openNewDevice(page);

  await wheelBody(page, device, 2000);
  await owner.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await expectBelowHeader(page, device);

  await wheelBody(page, device, -2000);
  await expect(owner).not.toBeInViewport();
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("on a phone, a list opened upwards stops below the dialog header", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 520 });
  const { device, owner } = await openNewDevice(page);

  await wheelBody(page, device, 2000);
  await owner.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await expectBelowHeader(page, device);
});
