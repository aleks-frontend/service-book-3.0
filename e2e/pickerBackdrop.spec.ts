import { expect, test, type Locator, type Page } from "@playwright/test";
import { openService } from "./openService.js";

// The UI defaults to Serbian (sr).

/** A point on the backdrop: the page's corner, outside every dialog. */
const BACKDROP = { x: 5, y: 5 };

async function expectOpen(dialog: Locator) {
  // Not toBeVisible(), which a dialog still passes while it fades out.
  await expect(dialog).toHaveAttribute("data-state", "open");
}

/** Opens the picker's list, presses the backdrop, and expects only the list to close. */
async function dismissList(page: Page, dialog: Locator, picker: Locator, press = "click") {
  await picker.fill("Zz");
  await expect(picker).toHaveAttribute("aria-expanded", "true");
  if (press === "tap") await page.touchscreen.tap(BACKDROP.x, BACKDROP.y);
  else await page.mouse.click(BACKDROP.x, BACKDROP.y);
  await expect(picker).toHaveAttribute("aria-expanded", "false");
  await expectOpen(dialog);
}

test("the backdrop closes a picker's list first, and the dialog only after that", async ({
  page,
}) => {
  const { drawer } = await openService(page, "Bora Borić");

  // "Add a line", over the drawer.
  await drawer.getByRole("button", { name: "Dodaj stavku" }).click();
  const lineDialog = page.getByRole("dialog", { name: "Dodavanje stavke" });
  await dismissList(page, lineDialog, lineDialog.getByRole("combobox", { name: "Usluga" }));
  await page.mouse.click(BACKDROP.x, BACKDROP.y);
  await expect(lineDialog).toBeHidden();
  await expect(drawer).toBeVisible();

  await page.goto("/services");
  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const serviceDialog = page.getByRole("dialog", { name: "Novi servis" });
  const customer = serviceDialog.getByRole("combobox", { name: "Mušterija" });
  await customer.fill("Bora Borić");
  await page.getByRole("option", { name: "Bora Borić" }).first().click();
  await serviceDialog.getByLabel("Opis").fill("Ne puni bateriju");
  await dismissList(page, serviceDialog, serviceDialog.getByRole("combobox", { name: "Uređaji" }));
  await expect(serviceDialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");

  // A dialog over that dialog: the top one's list closes, then the top one alone.
  await serviceDialog.getByRole("button", { name: "Novi uređaj" }).click();
  const deviceDialog = page.getByRole("dialog", { name: "Novi uređaj" });
  await dismissList(page, deviceDialog, deviceDialog.getByRole("combobox", { name: "Vlasnik" }));
  await page.mouse.click(BACKDROP.x, BACKDROP.y);
  await expect(deviceDialog).toBeHidden();
  await expectOpen(serviceDialog);
  await expect(serviceDialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");
});

test("the backdrop closes only a picker's list in a dialog over stacked drawers", async ({
  page,
}) => {
  const { drawer, serviceId } = await openService(page, "Dara Darić");
  const { customerId } = await (await page.request.get(`/api/services/${serviceId}`)).json();
  await page.goto(`/customers?customer=${customerId}&service=${serviceId}`);

  await drawer.getByRole("button", { name: "Izmena servisa" }).click();
  const dialog = page.getByRole("dialog", { name: "Izmena servisa" });
  await dismissList(page, dialog, dialog.getByRole("combobox", { name: "Uređaji" }));
  await page.mouse.click(BACKDROP.x, BACKDROP.y);
  await expect(dialog).toBeHidden();
  await expect(drawer).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

  test("tapping the backdrop closes a picker's list and keeps the dialog", async ({ page }) => {
    await openService(page, "Goca Gocić");
    await page.goto("/services");
    await page.getByRole("button", { name: "Dodaj", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Novi servis" });
    await dialog.getByLabel("Opis").fill("Ne puni bateriju");
    await dismissList(page, dialog, dialog.getByRole("combobox", { name: "Mušterija" }), "tap");
    await expect(dialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");

    // With nothing typed left, the next tap closes the dialog.
    await dialog.getByLabel("Opis").fill("");
    await page.touchscreen.tap(BACKDROP.x, BACKDROP.y);
    await expect(dialog).toBeHidden();
  });
});
