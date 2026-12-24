import { expect, test, type Locator, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr). A phone: narrow, and touched rather than clicked.
test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

/** Logs in and creates two services through the API, returning their numbers. */
async function openServicesWithTwo(page: Page) {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const post = async (path: string, data: object) =>
    (await page.request.post(path, { data })).json();
  const customer = await post("/api/customers", { name: "Dodir Dodirić", phone: "0601" });
  const device = await post("/api/devices", { model: "Pixel 9", ownerId: customer.id });
  const service = { customerId: customer.id, deviceIds: [device.id], date: today() };
  const numbers: string[] = [
    (await post("/api/services", service)).number,
    (await post("/api/services", service)).number,
  ];
  await page.reload();
  return numbers;
}

type Spot = { x: number; y: number };

/**
 * A point on an element's left edge, clear of the menus tested here. Read it before
 * the menu opens: while it is open, the page behind it can't be found by role.
 */
async function spotOn(target: Locator): Promise<Spot> {
  const box = (await target.boundingBox())!;
  return { x: box.x + 8, y: box.y + box.height / 2 };
}

/** The tap closed the menu and did nothing else; the next one works as usual. */
async function expectTapOnlyClosesMenu(page: Page, { x, y }: Spot, number: string) {
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();

  // A finger taps whatever is on top at that point, unlike `locator.tap()`,
  // which waits for the element to be tappable.
  await page.touchscreen.tap(x, y);
  await expect(menu).toBeHidden();
  // A tap's click arrives after `tap` returns, and nothing shows that none is coming.
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL("/services");

  await page.touchscreen.tap(x, y);
  await expect(page.getByRole("dialog", { name: `Servis ${number}` })).toBeVisible();
}

test("a tap outside a card's status menu only closes it", async ({ page }) => {
  const [first, second] = await openServicesWithTwo(page);
  const card = (number: string) => page.getByRole("listitem").filter({ hasText: number });

  // The menu opens below the second card's badge, so the card above stays clear of it.
  const badge = card(first).getByRole("button", { name: /Promeni status/ });
  await badge.scrollIntoViewIfNeeded();
  const spot = await spotOn(card(second).getByText(second));
  await badge.tap();
  await expectTapOnlyClosesMenu(page, spot, second);
});

test("a tap outside the header menu only closes it", async ({ page }) => {
  const [first] = await openServicesWithTwo(page);
  const card = page.getByRole("listitem").filter({ hasText: first });

  const spot = await spotOn(card.getByText(first));
  await page.getByRole("button", { name: "Meni", exact: true }).tap();
  await expectTapOnlyClosesMenu(page, spot, first);
});

test("a tap outside a status menu in the table only closes it", async ({ page }) => {
  const [first, second] = await openServicesWithTwo(page);
  await page.getByRole("button", { name: "Prikaz tabele" }).tap();
  const row = (number: string) => page.getByRole("row", { name: new RegExp(number) });

  const badge = row(first).getByRole("button", { name: /Promeni status/ });
  await badge.scrollIntoViewIfNeeded();
  // The table is wider than the phone: the devices column, next to the badge, is on screen.
  const spot = await spotOn(row(second).getByRole("cell", { name: "Pixel 9" }));
  await badge.tap();
  await expectTapOnlyClosesMenu(page, spot, second);
});

test("dragging outside a menu leaves the next tap working", async ({ page }) => {
  const [first] = await openServicesWithTwo(page);
  const card = page.getByRole("listitem").filter({ hasText: first });
  await page.getByRole("button", { name: "Meni", exact: true }).tap();
  await expect(page.getByRole("menu")).toBeVisible();

  // A finger that goes down outside and moves: a scroll, with no tap at its end.
  const touch = await page.context().newCDPSession(page);
  const at = (y: number) => [{ x: 20, y }];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(600) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(500) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("menu")).toBeHidden();

  await card.getByText(first).tap();
  await expect(page.getByRole("dialog", { name: `Servis ${first}` })).toBeVisible();
});
