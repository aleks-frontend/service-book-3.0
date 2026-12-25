import { expect, test } from "@playwright/test";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr). A phone: narrow, and touched rather than clicked.
test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

test("the multi-device list stays open after a tapped pick, a single picker's closes", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const post = async (path: string, data: object) =>
    (await page.request.post(path, { data })).json();
  const owner = await post("/api/customers", { name: "Višnja Višić", phone: "0618" });
  for (const model of ["Prvi", "Drugi"]) {
    await post("/api/devices", { model: `Uzastopni ${model}`, ownerId: owner.id });
  }

  await page.getByRole("button", { name: "Dodaj", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Novi servis" });
  const customer = dialog.getByRole("combobox", { name: "Mušterija *" });
  await customer.tap();
  await customer.fill("Višnja");
  await page.getByRole("option", { name: "Višnja Višić" }).first().tap();
  // One pick is all a single picker takes: its list closes and the keyboard goes away.
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(customer).not.toBeFocused();

  const devices = dialog.getByRole("combobox", { name: "Uređaji" });
  await devices.tap();
  await devices.fill("Uzastopni");
  await page.getByRole("option", { name: "Uzastopni Prvi" }).tap();
  await expect(devices).toBeFocused();
  await page.getByRole("option", { name: "Uzastopni Drugi" }).tap();
  await expect(devices).toBeFocused();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(dialog.getByText("Uzastopni Prvi", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Uzastopni Drugi", { exact: true })).toBeVisible();

  // Staying open does not trap it: a tap elsewhere closes the list and keeps the picks.
  await dialog.getByRole("heading", { name: "Novi servis" }).tap();
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(dialog.getByText("Uzastopni Drugi", { exact: true })).toBeVisible();

  // The create row hands over to its dialog, with no list left open behind it.
  await devices.tap();
  await devices.fill("Treći");
  await page.getByRole("option", { name: "Novi uređaj „Treći“" }).tap();
  await expect(page.getByRole("dialog", { name: "Novi uređaj" })).toBeVisible();
  await expect(page.getByRole("listbox")).toBeHidden();
});
