import { expect, test, type Page } from "@playwright/test";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr). The services are dated in 2019, away from
// the other tests' services, which share the database.

/** Services in March and July 2019 through the API with the page's session, plus a cancelled one. */
async function servicesIn2019(page: Page) {
  const post = async (path: string, data: object) =>
    (await page.request.post(path, { data })).json();
  const customer = await post("/api/customers", { name: "Statistika", phone: "0661" });
  const device = await post("/api/devices", { model: "Pixel 4", ownerId: customer.id });
  const action = await post("/api/actions", { name: "Zamena baterije", price: 5000 });
  const cable = await post("/api/devices", { model: "Kabl" });

  const service = async (date: string) =>
    post("/api/services", { customerId: customer.id, deviceIds: [device.id], date });
  const march = await service("2019-03-10");
  await post(`/api/services/${march.id}/lines`, { type: "WORK", actionId: action.id, quantity: 1 });
  const july = await service("2019-07-20");
  await post(`/api/services/${july.id}/lines`, {
    type: "SALE",
    deviceId: cable.id,
    quantity: 2,
    unitPrice: 1500,
  });
  const cancelled = await service("2019-05-05");
  await post(`/api/services/${cancelled.id}/lines`, {
    type: "WORK",
    actionId: action.id,
    quantity: 3,
  });
  await page.request.put(`/api/services/${cancelled.id}/status`, {
    data: { status: "CANCELLED" },
  });
}

test("changing the range updates the earnings chart and total", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  await servicesIn2019(page);

  await page.getByRole("navigation").getByRole("link", { name: "Statistika" }).click();
  await expect(page).toHaveURL("/statistics");
  await expect(page.getByRole("heading", { name: "Statistika" })).toBeVisible();

  const earnings = page.getByRole("region", { name: "Zarada" });
  const chart = earnings.getByRole("figure", { name: "Grafikon zarade" });

  await earnings.getByLabel("Od").fill("2019-01-01");
  await earnings.getByLabel("Do").fill("2019-12-31");
  // 1 × 5000 + 2 × 1500; the cancelled service earns nothing.
  await expect(earnings).toContainText("Ukupno: 8.000 RSD");
  await expect(chart).toContainText("jul 2019.");

  await earnings.getByLabel("Do").fill("2019-05-31");
  await expect(earnings).toContainText("Ukupno: 5.000 RSD");
  await expect(chart).toContainText("maj 2019.");
  await expect(chart).not.toContainText("jul 2019.");

  await earnings.getByRole("combobox", { name: "Grupiši po" }).click();
  await page.getByRole("option", { name: "Godina" }).click();
  await expect(chart).toContainText("2019");
  await expect(chart).not.toContainText("maj 2019.");
  await expect(earnings).toContainText("Ukupno: 5.000 RSD");

  // Every status shows its count; other tests' services count too.
  const counts = await (await page.request.get("/api/statistics/status-counts")).json();
  expect(counts.CANCELLED).toBeGreaterThan(0);
  const statuses = page.getByRole("region", { name: "Servisi po statusu" });
  for (const [label, status] of [
    ["Primljen", "RECEIVED"],
    ["Otkazan", "CANCELLED"],
  ]) {
    await expect(
      statuses.locator("div").filter({ hasText: label }).getByRole("definition"),
    ).toHaveText(String(counts[status]));
  }
});

/** WCAG contrast of the element's text against the first opaque background behind it. */
const contrast = (element: Element) => {
  const luminance = (color: string) => {
    const [r, g, b] = color
      .match(/[\d.]+/g)!
      .slice(0, 3)
      .map((part) => {
        const channel = Number(part) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  let behind: Element = element;
  while (getComputedStyle(behind).backgroundColor === "rgba(0, 0, 0, 0)" && behind.parentElement) {
    behind = behind.parentElement;
  }
  const [dark, light] = [
    luminance(getComputedStyle(element).color),
    luminance(getComputedStyle(behind).backgroundColor),
  ].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
};

test("the earnings chart tooltip is readable in both themes", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  // A year of its own, so the totals the other test expects stay as they are.
  const post = async (path: string, data: object) =>
    (await page.request.post(path, { data })).json();
  const customer = await post("/api/customers", { name: "Oblačić", phone: "0662" });
  const cable = await post("/api/devices", { model: "Punjač" });
  const service = await post("/api/services", {
    customerId: customer.id,
    deviceIds: [cable.id],
    date: "2018-03-10",
  });
  await post(`/api/services/${service.id}/lines`, {
    type: "SALE",
    deviceId: cable.id,
    quantity: 1,
    unitPrice: 2000,
  });

  await page.goto("/statistics");
  const earnings = page.getByRole("region", { name: "Zarada" });
  const chart = earnings.getByRole("figure", { name: "Grafikon zarade" });
  await earnings.getByLabel("Od").fill("2018-03-01");
  await earnings.getByLabel("Do").fill("2018-03-31");
  await expect(earnings).toContainText("Ukupno: 2.000 RSD");

  const value = chart.getByText("Zarada : 2.000 RSD");
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.getByRole("button", { name: "Tamna tema" }).click();
    await chart.hover();
    await expect(value).toBeVisible();
    // 4.5:1 is the WCAG AA minimum for text of this size.
    expect(await value.evaluate(contrast), `${theme} theme`).toBeGreaterThanOrEqual(4.5);
  }
});
