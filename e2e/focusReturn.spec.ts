import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { logIn } from "./logIn.js";
import { openService } from "./openService.js";

// The UI defaults to Serbian (sr). Everything is driven from the keyboard.

/** Presses `key` on a control, as a keyboard user who has tabbed to it would. */
async function press(control: Locator, key = "Enter") {
  await control.focus();
  await control.press(key);
}

/**
 * Escape, once the dialog that just opened is listening for it: sooner than a frame after
 * it shows, the key can still reach the drawer under it.
 */
async function escape(page: Page, dialog: Locator) {
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  await page.keyboard.press("Escape");
}

/** Escapes the dialog and expects it gone, with focus back on `opener`. */
async function escapeTo(page: Page, dialog: Locator, opener: Locator) {
  await expect(dialog).toBeVisible();
  await escape(page, dialog);
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
}

async function post(page: Page, path: string, data: object) {
  return (await page.request.post(path, { data })).json();
}

test("a dialog opened from a list page gives focus back to its button", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");

  const add = page.getByRole("button", { name: "Dodaj", exact: true });
  await press(add);
  await escapeTo(page, page.getByRole("dialog", { name: "Novi servis" }), add);

  for (const [path, name] of [
    ["/customers", "Nova mušterija"],
    ["/devices", "Novi uređaj"],
    ["/actions", "Nova usluga"],
  ]) {
    await page.goto(path);
    const open = page.getByRole("button", { name });
    await press(open);
    await escapeTo(page, page.getByRole("dialog", { name }), open);
  }
});

test("a drawer's dialogs give focus back to their buttons, and the drawer to its card", async ({
  page,
}) => {
  const { drawer } = await openService(page, "Fokus Fokić");
  for (const [button, name] of [
    ["Izmena servisa", "Izmena servisa"],
    ["Obriši servis", "Obrisati servis?"],
    ["Dodaj stavku", "Dodavanje stavke"],
  ]) {
    const open = drawer.getByRole("button", { name: button });
    await press(open);
    await escapeTo(page, page.getByRole("dialog", { name }), open);
  }

  // A drawer over this one gives focus back to the link that opened it.
  const link = drawer.getByRole("button", { name: "Fokus Fokić" });
  await press(link);
  await escapeTo(page, page.getByRole("dialog", { name: "Fokus Fokić" }), link);

  await page.goto("/services");
  const card = page.getByRole("listitem").filter({ hasText: "Fokus Fokić" });
  await press(card);
  await escapeTo(page, page.getByRole("dialog", { name: /^Servis / }), card);
});

test("a dialog opened from a picker gives focus back to the field or link, saved or not", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const add = page.getByRole("button", { name: "Dodaj", exact: true });
  await press(add);
  const dialog = page.getByRole("dialog", { name: "Novi servis" });

  const link = dialog.getByRole("button", { name: "Nova mušterija" });
  const customerDialog = page.getByRole("dialog", { name: "Nova mušterija" });
  await press(link);
  await escapeTo(page, customerDialog, link);

  const field = dialog.getByRole("combobox", { name: "Mušterija" });
  await field.fill("Pikerko");
  await page.getByRole("option", { name: "Nova mušterija „Pikerko“" }).click();
  await escapeTo(page, customerDialog, field);

  await press(link);
  await customerDialog.getByLabel("Ime").fill("Sačuvani Sava");
  await customerDialog.getByLabel("Telefon").fill("0612");
  await press(customerDialog.getByRole("button", { name: "Dodaj mušteriju" }));
  await expect(customerDialog).toBeHidden();
  await expect(link).toBeFocused();

  // The New service dialog itself still returns to "Add".
  await escapeTo(page, dialog, add);
});

test("the dialog that follows a saved one gives focus back to where the first began", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const customer = await post(page, "/api/customers", { name: "Lanac Lazić", phone: "0613" });
  await post(page, "/api/devices", { model: "Pixel 8", ownerId: customer.id });

  const add = page.getByRole("button", { name: "Dodaj", exact: true });
  await press(add);
  const dialog = page.getByRole("dialog", { name: "Novi servis" });
  await dialog.getByRole("combobox", { name: "Mušterija" }).fill("Lanac");
  await page.getByRole("option", { name: /Lanac Lazić/ }).click();
  await dialog.getByRole("combobox", { name: "Uređaji" }).fill("Pixel");
  await page.getByRole("option", { name: /Pixel 8/ }).click();
  await press(dialog.getByRole("button", { name: "Dodaj servis" }));

  const offer = page.getByRole("dialog", { name: "Odštampati prijemnicu?" });
  await press(offer.getByRole("button", { name: "Ne sada" }));
  await expect(offer).toBeHidden();
  await expect(add).toBeFocused();
});

test("completing a service from the status menu gives focus back, or to a neighbour", async ({
  page,
}) => {
  const { drawer } = await openService(page, "Gotov Gojić");
  const completion = page.getByRole("dialog", { name: /je završen$/ });
  const badge = drawer.getByRole("button", { name: /Promeni status/ });
  await press(badge);
  await press(page.getByRole("menuitemradio", { name: "Završen" }));
  await escapeTo(page, completion, badge);

  // Filtered to Received, the completed card is gone by the time the dialog closes.
  const customer = await post(page, "/api/customers", { name: "Sused Sukić", phone: "0614" });
  for (const model of ["Prvi", "Drugi"]) {
    const device = await post(page, "/api/devices", { model, ownerId: customer.id });
    await post(page, "/api/services", {
      customerId: customer.id,
      deviceIds: [device.id],
      date: today(),
    });
  }
  await page.goto("/services");
  await press(page.getByRole("combobox", { name: "Filtriraj po statusu" }));
  await press(page.getByRole("option", { name: "Primljen" }));
  await page.getByLabel("Pretraga servisa").fill("Sused");
  // Not by role: the page behind a modal is hidden from roles.
  const cards = page.locator("main li").filter({ hasText: "Sused Sukić" });
  await expect(cards).toHaveCount(2);

  await press(cards.first().getByRole("button", { name: /Promeni status/ }));
  await press(page.getByRole("menuitemradio", { name: "Završen" }));
  await expect(completion).toBeVisible();
  await expect(cards).toHaveCount(1);
  await escape(page, completion);
  await expect(completion).toBeHidden();
  await expect(cards.first()).toBeFocused();
});

test("after a delete, focus goes to a neighbour of what was deleted", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  for (const name of ["Brisko A", "Brisko B"]) {
    await post(page, "/api/customers", { name, phone: "0615" });
  }
  await page.goto("/customers");
  // The whole list may already show both, so the row count alone doesn't say the search has
  // run. Deleting before it has would leave it to start as the dialog closes, when the rows
  // it is refreshing can't take focus.
  const searched = page.waitForResponse((response) => response.url().includes("search=Brisko"));
  await page.getByLabel("Pretraga mušterija").fill("Brisko");
  await searched;
  await expect(page.locator("main [aria-busy]")).toHaveAttribute("aria-busy", "false");
  const first = page.getByRole("row", { name: /Brisko A/ });
  const second = page.getByRole("row", { name: /Brisko B/ });
  await expect(page.getByRole("row", { name: /Brisko/ })).toHaveCount(2);

  await press(first.getByRole("button", { name: "Obriši" }));
  const confirm = page.getByRole("dialog", { name: "Obrisati mušteriju?" });
  await press(confirm.getByRole("button", { name: "Obriši" }));
  await expect(confirm).toBeHidden();
  await expect(second).toBeFocused();
});

test("the photo viewer and its delete confirmation give focus back to the thumbnails", async ({
  page,
}) => {
  const { drawer, serviceId } = await openService(page, "Foto Fotić");
  for (const text of ["prva", "druga"]) {
    const body = new FormData();
    body.append("text", text);
    for (const [field, file] of [
      ["photos", "photo.jpg"],
      ["thumbnails", "thumbnail.jpg"],
    ]) {
      const bytes = readFileSync(`apps/backend/test/fixtures/images/${file}`);
      body.append(field, new Blob([bytes], { type: "image/jpeg" }), "photo.jpg");
    }
    await page.request.post(`/api/services/${serviceId}/log`, { multipart: body });
  }
  await page.reload();
  await press(drawer.getByRole("tab", { name: "Dnevnik rada" }));
  const entry = (text: string) => drawer.getByTestId("log-entry").filter({ hasText: text });
  const thumbnail = entry("prva").getByRole("button", { name: "Fotografija 1" });
  const other = entry("druga").getByRole("button", { name: "Fotografija 1" });
  const viewer = page.getByRole("dialog", { name: "Pregled fotografija" });
  const confirm = page.getByRole("dialog", { name: "Obrisati fotografiju?" });

  const cross = entry("prva").getByRole("button", { name: "Obriši fotografiju 1" });
  await press(cross);
  await escapeTo(page, confirm, cross);

  // Viewer, trash, cancel: back in the viewer, and closing that returns to the thumbnail.
  await press(thumbnail);
  await press(viewer.getByRole("button", { name: "Obriši fotografiju" }));
  await escape(page, confirm);
  await expect(confirm).toBeHidden();
  await escapeTo(page, viewer, thumbnail);

  await press(thumbnail);
  await press(viewer.getByRole("button", { name: "Obriši fotografiju" }));
  await press(confirm.getByRole("button", { name: "Obriši" }));
  await expect(confirm).toBeHidden();
  await expect(thumbnail).toBeHidden();
  // The deleted photo's neighbour, in the log's next entry.
  await expect(other).toBeFocused();
});
