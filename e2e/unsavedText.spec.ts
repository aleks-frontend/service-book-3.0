import { expect, test, type Locator, type Page } from "@playwright/test";
import { openService } from "./openService.js";

// The UI defaults to Serbian (sr).

/** A point on the backdrop: the page's corner, outside every dialog and drawer. */
const BACKDROP = { x: 5, y: 5 };

async function expectOpen(dialog: Locator) {
  // Not toBeVisible(), which a dialog still passes while it fades out.
  await expect(dialog).toHaveAttribute("data-state", "open");
}

async function clickOutside(page: Page) {
  await page.mouse.click(BACKDROP.x, BACKDROP.y);
}

/** Clicks outside and expects the dialog or drawer to still hold what was typed. */
async function expectKept(page: Page, dialog: Locator, field: Locator, value: string) {
  await clickOutside(page);
  await expectOpen(dialog);
  await expect(field).toHaveValue(value);
}

test("a click outside closes an untouched form, not one with typed text", async ({ page }) => {
  await openService(page, "Ana Anić");
  await page.goto("/customers");
  const open = page.getByRole("button", { name: "Nova mušterija" });
  const dialog = page.getByRole("dialog", { name: "Nova mušterija" });
  const name = dialog.getByLabel("Ime");

  await open.click();
  await clickOutside(page);
  await expect(dialog).toBeHidden();

  await open.click();
  await name.fill("Pera");
  await expectKept(page, dialog, name, "Pera");

  // Typed back to what it opened with.
  await name.fill("");
  await clickOutside(page);
  await expect(dialog).toBeHidden();

  // Escape, Cancel and the close button still close over typed text.
  for (const close of [
    () => page.keyboard.press("Escape"),
    () => dialog.getByRole("button", { name: "Otkaži" }).click(),
    () => dialog.getByRole("button", { name: "Zatvori" }).click(),
  ]) {
    await open.click();
    await name.fill("Pera");
    await close();
    await expect(dialog).toBeHidden();
  }
});

test("prefilled values don't count, and a changed one or a pick does", async ({ page }) => {
  const { drawer } = await openService(page, "Bane Banić");
  const open = drawer.getByRole("button", { name: "Izmena servisa" });
  const dialog = page.getByRole("dialog", { name: "Izmena servisa" });
  const date = dialog.getByLabel("Datum");

  // Prefilled, clicked into and left alone.
  await open.click();
  await dialog.getByLabel("Opis").click();
  await clickOutside(page);
  await expect(dialog).toBeHidden();

  await open.click();
  // Clicked first, as anyone would: filling a date alone sends no press or keystroke.
  await date.click();
  await date.fill("2020-01-02");
  await expectKept(page, dialog, date, "2020-01-02");
  await dialog.getByRole("button", { name: "Otkaži" }).click();

  // A removed device is a change, though nothing was typed.
  await open.click();
  await dialog.getByRole("button", { name: /^Remove / }).click();
  await clickOutside(page);
  await expectOpen(dialog);
});

test("typed text is kept in a dialog opened from a dialog, and in a confirmation-free drawer", async ({
  page,
}) => {
  const { drawer } = await openService(page, "Cane Canić");

  await drawer.getByRole("button", { name: "Izmena servisa" }).click();
  const dialog = page.getByRole("dialog", { name: "Izmena servisa" });
  await dialog.getByRole("button", { name: "Novi uređaj" }).click();
  const nested = page.getByRole("dialog", { name: "Novi uređaj" });
  const model = nested.getByLabel("Model");
  await model.fill("Nokia");
  await expectKept(page, nested, model, "Nokia");

  // The dialog under it is untouched, so it closes once the top one is gone.
  await nested.getByRole("button", { name: "Otkaži" }).click();
  await expect(nested).toBeHidden();
  await clickOutside(page);
  await expect(dialog).toBeHidden();

  // A confirmation over the drawer closes as before.
  await drawer.getByRole("button", { name: "Obriši servis" }).click();
  const confirm = page.getByRole("dialog", { name: "Obrisati servis?" });
  await expect(confirm).toBeVisible();
  await clickOutside(page);
  await expect(confirm).toBeHidden();
  await expectOpen(drawer);
});

test("the drawer keeps a typed work log note and customer report", async ({ page }) => {
  const { drawer, serviceId } = await openService(page, "Dule Dulić");
  const url = `/services?service=${serviceId}`;

  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
  const note = drawer.getByLabel("Beleška");
  await note.fill("Zamenjen ekran");
  await expectKept(page, drawer, note, "Zamenjen ekran");

  // Added, so nothing is unsaved.
  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(note).toHaveValue("");
  await clickOutside(page);
  await expect(drawer).toBeHidden();

  await page.goto(url);
  await drawer.getByRole("tab", { name: "Izveštaj za mušteriju" }).click();
  const report = drawer.getByRole("textbox", { name: "Izveštaj za mušteriju" });
  await report.fill("Ekran je zamenjen.");
  await expectKept(page, drawer, report, "Ekran je zamenjen.");

  // Saved, so nothing is unsaved.
  const save = drawer.getByRole("button", { name: "Sačuvaj izmene" });
  await save.click();
  await expect(page.getByText("Izveštaj za mušteriju je sačuvan")).toBeVisible();
  await expect(save).toBeDisabled();
  await clickOutside(page);
  await expect(drawer).toBeHidden();
});

test("a line's price, saved on leaving the field, doesn't hold the drawer open", async ({
  page,
}) => {
  const { drawer, serviceId } = await openService(page, "Ena Enić");
  const action = await (
    await page.request.post("/api/actions", { data: { name: "Lemljenje", price: 500 } })
  ).json();
  const added = await page.request.post(`/api/services/${serviceId}/lines`, {
    data: { type: "WORK", actionId: action.id, quantity: 1, unitPrice: 500 },
  });
  expect(added.status()).toBe(201);
  await page.reload();

  const price = drawer.getByLabel("Jedinična cena (RSD)");
  await price.fill("700");
  await price.press("Enter");
  await expect(drawer.getByTestId("service-total")).toContainText("700");
  await clickOutside(page);
  await expect(drawer).toBeHidden();
});

test("in Add a line, switching between work and sale counts as unsaved", async ({ page }) => {
  const { drawer } = await openService(page, "Gara Garić");
  const open = drawer.getByRole("button", { name: "Dodaj stavku" });
  const dialog = page.getByRole("dialog", { name: "Dodavanje stavke" });

  await open.click();
  await dialog.getByRole("button", { name: "Prodaja" }).click();
  await clickOutside(page);
  await expectOpen(dialog);

  // Switched back to what it opened with.
  await dialog.getByRole("button", { name: "Rad", exact: true }).click();
  await clickOutside(page);
  await expect(dialog).toBeHidden();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

  test("a tap outside closes an untouched form, not one with typed text", async ({ page }) => {
    await openService(page, "Fića Fićić");
    await page.goto("/customers");
    const open = page.getByRole("button", { name: "Nova mušterija" });
    const dialog = page.getByRole("dialog", { name: "Nova mušterija" });
    const tapOutside = () => page.touchscreen.tap(BACKDROP.x, BACKDROP.y);

    await open.tap();
    await tapOutside();
    await expect(dialog).toBeHidden();

    await open.tap();
    await dialog.getByLabel("Ime").fill("Pera");
    await tapOutside();
    await expectOpen(dialog);
    await expect(dialog.getByLabel("Ime")).toHaveValue("Pera");
  });
});
