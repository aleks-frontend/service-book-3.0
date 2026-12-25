import { expect, test, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { openService } from "./openService.js";
import { holdDeletes } from "./holdDeletes.js";
import { logIn } from "./logIn.js";
import { post } from "./post.js";

// The UI defaults to Serbian (sr).

/** Switches the services list from its default cards to the table, which is remembered. */
async function showTable(page: Page) {
  await page.getByRole("button", { name: "Prikaz tabele" }).click();
}

test("a staff member registers a service for a new customer and opens it via ?service=", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  await showTable(page);

  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const addDialog = page.getByRole("dialog", { name: "Novi servis" });
  await expect(addDialog).toBeVisible();
  // The date starts as today.
  await expect(addDialog.getByLabel("Datum")).toHaveValue(today());

  // A new customer, created inline from what was typed in the picker.
  await addDialog.getByLabel("Mušterija *").fill("Petar Petrović");
  await page.getByRole("option", { name: "Nova mušterija „Petar Petrović“" }).click();
  const customerDialog = page.getByRole("dialog", { name: "Nova mušterija" });
  await expect(customerDialog.getByLabel("Ime")).toHaveValue("Petar Petrović");
  await customerDialog.getByLabel("Telefon").fill("0601112233");
  await customerDialog.getByRole("button", { name: "Dodaj mušteriju" }).click();
  await expect(customerDialog).toBeHidden();
  await expect(addDialog.getByText("Petar Petrović", { exact: true })).toBeVisible();

  // A new device for them, created inline.
  await addDialog.getByRole("button", { name: "Novi uređaj" }).click();
  const deviceDialog = page.getByRole("dialog", { name: "Novi uređaj" });
  await deviceDialog.getByLabel("Proizvođač").fill("Apple");
  await deviceDialog.getByLabel("Model *").fill("iPhone 13");
  await deviceDialog.getByRole("button", { name: "Dodaj uređaj" }).click();
  await expect(deviceDialog).toBeHidden();
  await expect(addDialog.getByText("Apple iPhone 13")).toBeVisible();

  await addDialog.getByLabel("Opis").fill("Ne puni bateriju");
  let downloaded = false;
  page.on("download", () => (downloaded = true));
  await addDialog.getByRole("button", { name: "Dodaj servis" }).click();
  await expect(addDialog).toBeHidden();

  // It offers the intake receipt; "Not now" closes the prompt without downloading anything.
  const receiptPrompt = page.getByRole("dialog", { name: "Odštampati prijemnicu?" });
  await expect(receiptPrompt).toBeVisible();
  await receiptPrompt.getByRole("button", { name: "Ne sada" }).click();
  await expect(receiptPrompt).toBeHidden();

  // The new service is at the top of the list.
  const firstRow = page.getByRole("row").nth(1);
  await expect(firstRow).toContainText("Petar Petrović");
  await expect(firstRow).toContainText("Apple iPhone 13");
  await expect(firstRow).toContainText("Primljen");
  const number = (await firstRow.getByRole("cell").first().textContent())!;
  expect(number).toMatch(new RegExp(`^${today().slice(0, 4)}-\\d{4}$`));

  // Opening it puts it in the URL.
  await firstRow.click();
  await expect(page).toHaveURL(/\/services\?service=[0-9a-f-]{36}$/);
  const drawer = page.getByRole("dialog", { name: `Servis ${number}` });
  await expect(drawer).toBeVisible();
  const details = drawer.getByRole("region", { name: "Detalji servisa" });
  await expect(details).toContainText("Petar Petrović");
  await expect(details).toContainText("Apple iPhone 13");
  await expect(details).toContainText("Ne puni bateriju");

  // The details are changed in the edit modal, and the drawer shows the change.
  await drawer.getByRole("button", { name: "Izmena servisa" }).click();
  const editDialog = page.getByRole("dialog", { name: "Izmena servisa" });
  await expect(editDialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");
  await editDialog.getByLabel("Opis").fill("Ne puni bateriju, pukao ekran");
  await editDialog.getByRole("button", { name: "Sačuvaj izmene" }).click();
  await expect(editDialog).toBeHidden();
  await expect(details).toContainText("Ne puni bateriju, pukao ekran");
  // Editing offers no intake receipt.
  await expect(receiptPrompt).toBeHidden();
  expect(downloaded).toBe(false);

  // A reload keeps it open, and the back button closes it.
  await page.reload();
  await expect(drawer).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/services");
  await expect(drawer).toBeHidden();

  // A deep link opens it too; closing it then stays on the Services page.
  await page.goForward();
  await expect(drawer).toBeVisible();
  const deepLink = page.url();
  await page.goto(deepLink);
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL("/services");
});

test("the table/cards toggle switches the list view and is remembered", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");

  // A service to show, created through the API with the page's session.
  const customer = await (
    await page.request.post("/api/customers", {
      data: { name: "Jovana Jović", phone: "0612" },
    })
  ).json();
  const device = await (
    await page.request.post("/api/devices", {
      data: { model: "ThinkPad", ownerId: customer.id },
    })
  ).json();
  const created = await page.request.post("/api/services", {
    data: { customerId: customer.id, deviceIds: [device.id], date: today() },
  });
  expect(created.status()).toBe(201);
  await page.reload();

  const tableButton = page.getByRole("button", { name: "Prikaz tabele" });
  const cardsButton = page.getByRole("button", { name: "Prikaz kartica" });
  await expect(cardsButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table")).toBeHidden();
  await expect(page.getByRole("listitem").first()).toContainText("Jovana Jović");

  await tableButton.click();
  await expect(tableButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table")).toBeVisible();

  await page.reload();
  await expect(tableButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table")).toBeVisible();

  await cardsButton.click();
  await page.reload();
  await expect(cardsButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table")).toBeHidden();
});

test("a work line starts at the action's price, and the total follows quantity and price as they are typed", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  await showTable(page);

  const customer = await post(page, "/api/customers", { name: "Milan Milić", phone: "0634" });
  const device = await post(page, "/api/devices", { model: "Pixel 7", ownerId: customer.id });
  // More actions sorting before it than the picker shows at once, so typing has
  // to find it on the server.
  for (let n = 1; n <= 11; n++) {
    await post(page, "/api/actions", { name: `Antena ${n}`, price: 100 });
  }
  await post(page, "/api/actions", { name: "Zamena ekrana", price: 4500 });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });

  await page.goto(`/services?service=${service.id}`);
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  const total = drawer.getByTestId("service-total");
  await expect(total).toHaveText("0 RSD");

  // Picking the action fills in its price.
  await drawer.getByRole("button", { name: "Dodaj stavku" }).click();
  const addDialog = page.getByRole("dialog", { name: "Dodavanje stavke" });
  await addDialog.getByLabel("Usluga").fill("ekran");
  await page.getByRole("option", { name: /Zamena ekrana/ }).click();
  await expect(addDialog.getByLabel("Jedinična cena (RSD)")).toHaveValue("4500");
  await addDialog.getByLabel("Količina").fill("2");
  await addDialog.getByRole("button", { name: "Dodaj stavku" }).click();
  await expect(addDialog).toBeHidden();

  const line = drawer.getByTestId("service-line");
  await expect(line).toContainText("Zamena ekrana");
  await expect(total).toHaveText("9.000 RSD");

  // The total changes with every keystroke, before anything is saved.
  await line.getByLabel("Količina").fill("3");
  await expect(total).toHaveText("13.500 RSD");
  await line.getByLabel("Jedinična cena (RSD)").fill("4000");
  await expect(total).toHaveText("12.000 RSD");

  // Leaving the field saves the line; the list shows the new total.
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.url().includes("/lines/"),
  );
  await line.getByLabel("Jedinična cena (RSD)").press("Enter");
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(total).toHaveText("12.000 RSD");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row", { name: new RegExp(service.number) })).toContainText(
    "12.000 RSD",
  );
});

test("an action or device missing from the pickers is created from the add-line dialog and picked", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");

  const customer = await post(page, "/api/customers", { name: "Nada Nadić", phone: "0645" });
  const device = await post(page, "/api/devices", { model: "Aspire 5", ownerId: customer.id });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });

  await page.goto(`/services?service=${service.id}`);
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  await drawer.getByRole("button", { name: "Dodaj stavku" }).click();
  const addDialog = page.getByRole("dialog", { name: "Dodavanje stavke" });

  // The search becomes the new action's name; only its price is left to type.
  await addDialog.getByLabel("Usluga").fill("Čišćenje tastature");
  await page.getByRole("option", { name: "Nova usluga „Čišćenje tastature“" }).click();
  const actionDialog = page.getByRole("dialog", { name: "Nova usluga" });
  await expect(actionDialog.getByLabel("Naziv")).toHaveValue("Čišćenje tastature");
  await page.keyboard.type("1200");
  await actionDialog.getByRole("button", { name: "Dodaj uslugu" }).click();
  await expect(actionDialog).toBeHidden();
  await expect(addDialog).toContainText("Čišćenje tastature");
  await expect(addDialog.getByLabel("Jedinična cena (RSD)")).toHaveValue("1200");

  // Sale: the search becomes the new device's model, selected in case it belongs elsewhere.
  await addDialog.getByRole("button", { name: "Prodaja" }).click();
  await addDialog.getByLabel("Prodati uređaj").fill("USB-C punjač");
  await page.getByRole("option", { name: "Novi uređaj „USB-C punjač“" }).click();
  const deviceDialog = page.getByRole("dialog", { name: "Novi uređaj" });
  const model = deviceDialog.getByLabel("Model *");
  await expect(model).toBeFocused();
  await expect(model).toHaveValue("USB-C punjač");
  expect(
    await model.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]),
  ).toEqual([0, "USB-C punjač".length]);
  await deviceDialog.getByRole("button", { name: "Dodaj uređaj" }).click();
  await expect(deviceDialog).toBeHidden();
  await expect(addDialog).toContainText("USB-C punjač");
  await addDialog.getByLabel("Jedinična cena (RSD)").fill("900");
  await addDialog.getByRole("button", { name: "Dodaj stavku" }).click();
  await expect(addDialog).toBeHidden();

  await expect(drawer.getByTestId("service-line")).toContainText("USB-C punjač");
  await expect(drawer.getByTestId("service-total")).toHaveText("900 RSD");
  // The action is in the price list for the next service.
  const { items: actions } = await (
    await page.request.get("/api/actions?search=Čišćenje tastature")
  ).json();
  expect(actions).toContainEqual(
    expect.objectContaining({ name: "Čišćenje tastature", price: 1200 }),
  );
});

test("Escape closes a picker's open menu first, and the dialog only after that", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");

  const customer = await post(page, "/api/customers", { name: "Esad Esić", phone: "0646" });
  const device = await post(page, "/api/devices", { model: "Latitude 7490", ownerId: customer.id });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });

  await page.goto(`/services?service=${service.id}`);
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  await drawer.getByRole("button", { name: "Dodaj stavku" }).click();
  const addDialog = page.getByRole("dialog", { name: "Dodavanje stavke" });
  const picker = addDialog.getByRole("combobox", { name: "Usluga" });

  await picker.fill("Zamena");
  await expect(picker).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  // Not toBeVisible(), which a dialog still passes while it fades out.
  await expect(addDialog).toHaveAttribute("data-state", "open");
  await expect(picker).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Escape");
  await expect(addDialog).toBeHidden();
  await expect(drawer).toBeVisible();
});

test("a one-click status change from the list shows in the badge and in the Log tab", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  await showTable(page);

  const customer = await post(page, "/api/customers", { name: "Sara Sarić", phone: "0656" });
  const device = await post(page, "/api/devices", { model: "Galaxy Tab", ownerId: customer.id });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });
  await page.reload();

  let downloaded = false;
  page.on("download", () => (downloaded = true));
  const completion = page.getByRole("dialog", { name: `Servis ${service.number} je završen` });

  // Choosing a status in the row saves it without opening the service.
  const row = page.getByRole("row", { name: new RegExp(service.number) });
  await row.getByRole("button", { name: /Promeni status/ }).click();
  await page.getByRole("menuitemradio", { name: "U radu" }).click();
  await expect(row.getByRole("button", { name: /Promeni status/ })).toHaveText("U radu");
  await expect(page).toHaveURL("/services");
  // Only a change to Completed asks for the customer report.
  await expect(completion).toBeHidden();
  await page.reload();
  await expect(row.getByRole("button", { name: /Promeni status/ })).toHaveText("U radu");

  // The change is in the service's log, and a note joins it below.
  await row.click();
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  // The tabs follow the work: details, then the internal log, then the report.
  await expect(drawer.getByRole("tab")).toHaveText([
    "Detalji",
    "Dnevnik rada",
    "Izveštaj za mušteriju",
  ]);
  await expect(drawer.getByRole("tab", { name: "Detalji" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
  await expect(drawer.getByText("Interne beleške tokom rada. Mušterija ih ne vidi.")).toBeVisible();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Status promenjen");
  await expect(entries.first()).toContainText("Primljen");
  await expect(entries.first()).toContainText("U radu");

  await drawer.getByLabel("Beleška").fill("Naručen novi ekran");
  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(1)).toContainText("Naručen novi ekran");
  await expect(drawer.getByLabel("Beleška")).toHaveValue("");

  // Changing it in the drawer logs it too.
  await drawer.getByRole("button", { name: /Promeni status/ }).click();
  await page.getByRole("menuitemradio", { name: "Završen" }).click();

  // Completing it asks for the customer report; "Skip" downloads nothing.
  await completion.getByRole("button", { name: "Preskoči" }).click();
  await expect(completion).toBeHidden();
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(2)).toContainText("Završen");
  expect(downloaded).toBe(false);
});

test("search, status filter and empty state narrow the services list", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  await showTable(page);

  const customer = await post(page, "/api/customers", {
    name: "Teodora Tešić",
    phone: "069 987 6543",
  });
  const device = await post(page, "/api/devices", { model: "Redmi Note 12", ownerId: customer.id });
  const on = (date: string) => ({ customerId: customer.id, deviceIds: [device.id], date });
  const received = await post(page, "/api/services", on("2026-02-01"));
  const inProgress = await post(page, "/api/services", on("2026-02-02"));
  await page.request.put(`/api/services/${inProgress.id}/status`, {
    data: { status: "IN_PROGRESS" },
  });
  await page.reload();

  // Typing the customer's phone finds both their services, and only theirs.
  await page.getByRole("searchbox", { name: "Pretraga servisa" }).fill("987 6543");
  const rows = page.getByRole("row").filter({ has: page.getByRole("cell") });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(inProgress.number);
  await expect(rows.nth(1)).toContainText(received.number);

  // Filtering to In progress keeps only those.
  await page.getByRole("combobox", { name: "Filtriraj po statusu" }).click();
  await page.getByRole("option", { name: "U radu" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(inProgress.number);
  await expect(rows.first().getByRole("button", { name: /Promeni status/ })).toHaveText("U radu");

  // Sorting oldest first puts the earliest service on top.
  await page.getByRole("combobox", { name: "Filtriraj po statusu" }).click();
  await page.getByRole("option", { name: "Svi statusi" }).click();
  await page.getByRole("searchbox", { name: "Pretraga servisa" }).fill("Teodora");
  await page.getByRole("combobox", { name: "Sortiranje" }).click();
  await page.getByRole("option", { name: "Najstariji prvo" }).click();
  await expect(rows.first()).toContainText(received.number);

  // Nothing matching shows the empty state.
  await page.getByRole("searchbox", { name: "Pretraga servisa" }).fill("nema-takvog-servisa");
  await expect(page.getByText("Nijedan servis ne odgovara pretrazi.")).toBeVisible();
  await expect(rows).toHaveCount(0);
});

test("on a short screen the New service modal keeps its title and save button in view while its fields scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await logIn(page);
  await expect(page).toHaveURL("/services");

  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const addDialog = page.getByRole("dialog", { name: "Novi servis" });
  const title = addDialog.getByRole("heading", { name: "Novi servis" });
  const create = addDialog.getByRole("button", { name: "Dodaj servis" });

  // The fields run past the bottom of the screen, yet the save button is in view.
  await expect(create).toBeInViewport({ ratio: 1 });

  // Scrolled to the bottom of its fields, the title and the save button are still in view.
  const lastControl = addDialog.getByRole("button", { name: "Fotografije", exact: true });
  await expect(lastControl).not.toBeInViewport();
  await addDialog.getByLabel("Datum").hover();
  await page.mouse.wheel(0, 2000);
  await expect(lastControl).toBeInViewport({ ratio: 1 });
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(create).toBeInViewport({ ratio: 1 });
});

test("removing a line keeps focus on its button, which ignores a second press", async ({
  page,
}) => {
  const { drawer, serviceId } = await openService(page, "Uklon Uklonić");
  const action = await (
    await page.request.post("/api/actions", { data: { name: "Uklanjanje", price: 500 } })
  ).json();
  const added = await page.request.post(`/api/services/${serviceId}/lines`, {
    data: { type: "WORK", actionId: action.id, quantity: 1, unitPrice: 500 },
  });
  expect(added.status()).toBe(201);
  await page.reload();
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "DELETE") sent++;
  });
  const release = await holdDeletes(page, "**/lines/*");

  const remove = drawer.getByRole("button", { name: "Ukloni stavku" });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await expect(remove).not.toHaveAttribute("disabled", /.*/);
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  release();
  await expect(drawer.getByTestId("service-line")).toHaveCount(0);
  expect(sent).toBe(1);
});
