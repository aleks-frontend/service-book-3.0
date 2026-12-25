import { expect, test, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr).

async function post(page: Page, path: string, data: object) {
  const response = await page.request.post(path, { data });
  expect(response.ok()).toBe(true);
  return response.json();
}

test("Tab leaves a picker without picking the highlighted option or creating one", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  await post(page, "/api/customers", { name: "Tabita Tabić", phone: "0604" });
  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novi servis" });
  const customer = dialog.getByRole("combobox", { name: "Mušterija *" });
  const date = dialog.getByLabel("Datum *");

  await customer.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Tab");
  // The devices field and its button are disabled until a customer is chosen.
  await expect(date).toBeFocused();
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Novi uređaj" })).toBeDisabled();

  // Clicking another field while the list is open lands there too.
  await customer.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await date.click();
  await expect(date).toBeFocused();

  // With "New customer" the only row.
  await customer.fill("Nepostojeća");
  await expect(page.getByRole("option")).toHaveText(["Nova mušterija „Nepostojeća“"]);
  await page.keyboard.press("Tab");
  await expect(date).toBeFocused();
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Nova mušterija" })).toBeHidden();
});

test("Tab leaves a picker whose list is long enough to scroll", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  for (let n = 1; n <= 10; n++) {
    await post(page, "/api/actions", { name: `Tabulator ${n}`, price: 100 });
  }
  const customer = await post(page, "/api/customers", { name: "Tihomir Tabić", phone: "0605" });
  const device = await post(page, "/api/devices", { model: "Tablet", ownerId: customer.id });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });
  await page.goto(`/services?service=${service.id}`);
  await page.getByRole("button", { name: "Dodaj stavku" }).click();
  const dialog = page.getByRole("dialog", { name: "Dodavanje stavke" });
  const action = dialog.getByRole("combobox", { name: "Usluga" });

  await action.click();
  await expect(page.getByRole("option")).toHaveCount(10);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(action).not.toBeFocused();
  // Focus is on a control of the dialog, not lost to the page or back in the picker.
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await expect(dialog.getByText("Tabulator")).toHaveCount(0);
});
