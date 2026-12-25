import { expect, type Page } from "@playwright/test";

/** Posts to the API as the logged-in staff member and returns what it answers. */
export async function post(page: Page, path: string, data: object) {
  const response = await page.request.post(path, { data });
  expect(response.ok()).toBe(true);
  return response.json();
}
