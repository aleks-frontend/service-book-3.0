import { expect, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { logIn } from "./logIn.js";

/** Logs in and opens a fresh service in its drawer. */
export async function openService(page: Page, customerName: string) {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const post = async (path: string, data: object) =>
    (await page.request.post(path, { data })).json();
  const customer = await post("/api/customers", { name: customerName, phone: "0611" });
  const device = await post("/api/devices", { model: "iPhone 12", ownerId: customer.id });
  const service = await post("/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });

  await page.goto(`/services?service=${service.id}`);
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  await expect(drawer).toBeVisible();
  return { drawer, serviceId: service.id as string };
}
