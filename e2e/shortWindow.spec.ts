import { expect, test, type Locator, type Page } from "@playwright/test";
import { openService } from "./openService.js";

// The UI defaults to Serbian (sr). A small phone in landscape, or a zoomed-in browser.
test.use({ viewport: { width: 568, height: 320 } });

/** Logs in, creates a service and lands on the list of services. */
async function openServiceList(page: Page, customerName: string) {
  const { drawer } = await openService(page, customerName);
  await page.goto("/services");
  await expect(drawer).toBeHidden();
}

/** Scrolls the page so the element sits mid-window, where a list has the least room. */
async function scrollToMiddle(element: Locator) {
  await element.evaluate((el) => el.scrollIntoView({ block: "center" }));
}

/** The whole list is in the window; the wheel and the keyboard both reach its last option. */
async function expectEveryOptionReachable(page: Page, list: Locator, options: Locator) {
  await expect(list).toBeInViewport({ ratio: 1 });
  const first = options.first();
  const last = options.last();

  await list.hover();
  await expect(async () => {
    await page.mouse.wheel(0, 500);
    await expect(last).toBeInViewport({ ratio: 1, timeout: 200 });
  }).toPass({ timeout: 5_000 });
  await expect(async () => {
    await page.mouse.wheel(0, -500);
    await expect(first).toBeInViewport({ ratio: 1, timeout: 200 });
  }).toPass({ timeout: 5_000 });

  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
}

test("the status filter fits a very short window, also when reopened or resized", async ({
  page,
}) => {
  await openServiceList(page, "Kratak Kratić");
  const filter = page.getByRole("combobox", { name: "Filtriraj po statusu" });
  await scrollToMiddle(filter);
  const list = page.getByRole("listbox");
  const options = list.getByRole("option");

  await filter.click();
  await expectEveryOptionReachable(page, list, options);
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();

  await filter.click();
  await expectEveryOptionReachable(page, list, options);

  // A select closes when the window is resized; opened again it is measured again.
  await page.setViewportSize({ width: 568, height: 260 });
  await expect(list).toBeHidden();
  await scrollToMiddle(filter);
  await filter.click();
  await expectEveryOptionReachable(page, list, options);
});

test("a card's status menu fits a very short window", async ({ page }) => {
  await openServiceList(page, "Nizak Nizić");
  const badge = page
    .getByRole("listitem")
    .filter({ hasText: "Nizak Nizić" })
    .getByRole("button", { name: /Promeni status/ });
  await scrollToMiddle(badge);

  await badge.click();
  const menu = page.getByRole("menu");
  await expectEveryOptionReachable(page, menu, menu.getByRole("menuitemradio"));
});

test("the header menu fits a very short phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 320 });
  await openServiceList(page, "Uzak Uzić");

  await page.getByRole("button", { name: "Meni", exact: true }).click();
  const menu = page.getByRole("menu");
  const items = menu.locator('[role^="menuitem"]');
  await expectEveryOptionReachable(page, menu, items);

  // A menu stays open through a resize and follows the new height.
  await page.setViewportSize({ width: 375, height: 260 });
  await expectEveryOptionReachable(page, menu, items);
});
