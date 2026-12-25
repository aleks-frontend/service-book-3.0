import { expect, test } from "@playwright/test";
import { logIn } from "./logIn.js";

test.use({ viewport: { width: 375, height: 740 } });

test("language and theme can be changed from the mobile menu with the keyboard alone", async ({
  page,
}) => {
  await logIn(page);
  const trigger = page.getByRole("button", { name: "Meni", exact: true });
  await expect(trigger).toBeVisible();
  await trigger.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitemradio", { name: "Srpski" })).toBeChecked();

  // End reaches the last control; the theme sits just above Log out.
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Odjavi se" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  const theme = menu.getByRole("menuitemcheckbox", { name: "Tamna tema" });
  await expect(theme).toBeFocused();
  await expect(theme).not.toBeChecked();
  await page.keyboard.press("Enter");

  // The menu stays open, so the next setting is one key away.
  await expect(theme).toBeChecked();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  // A menu moves focus a tick after the key, so each step waits for it to land before the
  // next key: one pressed sooner starts from where focus was, and can overshoot.
  await page.keyboard.press("Home");
  await expect(menu.getByRole("menuitem", { name: "Servisi" })).toBeFocused();
  for (const name of ["Mušterije", "Uređaji", "Usluge", "Statistika", "Podešavanja"]) {
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name })).toBeFocused();
  }
  for (const name of ["Srpski", "Magyar"]) {
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitemradio", { name })).toBeFocused();
  }
  await page.keyboard.press("Space");
  await expect(menu.getByRole("menuitemradio", { name: "Magyar" })).toBeChecked();
  await expect(menu.getByRole("menuitem", { name: "Szervizek" })).toBeVisible();
});

test("the mobile menu closes when the window widens to show the navigation bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await logIn(page);
  const trigger = page.getByRole("button", { name: "Meni", exact: true });
  await trigger.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(menu).toBeHidden();
  await expect(trigger).toBeHidden();

  // It does not come back on its own when the window narrows again.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(trigger).toBeVisible();
  await expect(menu).toBeHidden();
});
