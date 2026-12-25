import type { Page } from "@playwright/test";

/** Holds every DELETE matching `url` back until the returned function is called. */
export async function holdDeletes(page: Page, url: string) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    if (route.request().method() === "DELETE") await held;
    await route.fallback();
  });
  return release;
}
