import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openService } from "./openService.js";

// The UI defaults to Serbian (sr).

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const SAVE_FAILED = "Čuvanje servisa nije uspelo. Pokušajte ponovo.";
const LINK_COPIED = "Javni link je kopiran";

/** Edits the open service's description, then fails to save it, which raises an error toast. */
async function failToSave(page: Page) {
  await page.route("**/api/services/*", (route) =>
    route.request().method() === "GET" ? route.fallback() : route.abort(),
  );
  await page.getByRole("button", { name: "Izmena servisa" }).click();
  const dialog = page.getByRole("dialog", { name: "Izmena servisa" });
  await dialog.getByLabel("Opis").fill("Ne puni bateriju");
  await dialog.getByRole("button", { name: "Sačuvaj izmene" }).click();
  await expect(page.getByText(SAVE_FAILED)).toBeVisible();
  return dialog;
}

test("clicking a toast leaves the dialog open with what was typed, and the drawer under it", async ({
  page,
}) => {
  const { drawer } = await openService(page, "Toma Tomić");
  const dialog = await failToSave(page);

  await page.getByText(SAVE_FAILED).click();
  // Not toBeVisible(), which a dialog still passes while it fades out.
  await expect(dialog).toHaveAttribute("data-state", "open");
  await expect(dialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");

  // A dialog over that dialog.
  await dialog.getByRole("button", { name: "Nova mušterija" }).click();
  const nested = page.getByRole("dialog", { name: "Nova mušterija" });
  await expect(nested).toBeVisible();
  await page.getByText(SAVE_FAILED).click();
  await expect(nested).toHaveAttribute("data-state", "open");

  await nested.getByRole("button", { name: "Otkaži" }).click();
  await dialog.getByRole("button", { name: "Otkaži" }).click();
  await expect(dialog).toBeHidden();

  // The drawer on its own.
  await drawer.getByRole("button", { name: "Kopiraj javni link" }).click();
  await page.getByText(LINK_COPIED).click();
  await expect(drawer).toHaveAttribute("data-state", "open");
});

test("clicking a toast leaves the photo lightbox and its drawer open", async ({ page }) => {
  const { drawer, serviceId } = await openService(page, "Lela Lelić");
  const file = (name: string) =>
    new Blob([readFileSync(`apps/backend/test/fixtures/images/${name}`)], { type: "image/jpeg" });
  const body = new FormData();
  body.append("photos", file("photo.jpg"), "photo.jpg");
  body.append("thumbnails", file("thumbnail.jpg"), "photo.jpg");
  const posted = await page.request.post(`/api/services/${serviceId}/log`, { multipart: body });
  expect(posted.status()).toBe(201);
  await page.reload();

  await drawer.getByRole("button", { name: "Kopiraj javni link" }).click();
  await drawer
    .getByRole("region", { name: "Detalji servisa" })
    .getByRole("button", { name: "Fotografija 1" })
    .click();
  const lightbox = page.getByRole("dialog", { name: "Pregled fotografija" });
  await expect(lightbox).toBeVisible();

  await page.getByText(LINK_COPIED).click();
  await expect(drawer).toHaveAttribute("data-state", "open");
  // Escape still closes the lightbox first, which shows it was still open.
  await expect(lightbox).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(lightbox).toBeHidden();
  await expect(drawer).toHaveAttribute("data-state", "open");
});

test("a toast raised while a dialog is open is announced to screen readers", async ({ page }) => {
  await openService(page, "Sima Simić");
  await failToSave(page);

  // By role, which leaves out anything under aria-hidden.
  await expect(page.getByRole("status").filter({ hasText: SAVE_FAILED })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

  test("tapping a toast leaves the dialog open with what was typed", async ({ page }) => {
    await openService(page, "Vera Verić");
    const dialog = await failToSave(page);

    await page.getByText(SAVE_FAILED).tap();
    await expect(dialog).toHaveAttribute("data-state", "open");
    await expect(dialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");
  });
});
