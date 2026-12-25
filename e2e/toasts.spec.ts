import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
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

/** Posts a photo to the open service's work log and reloads, so the drawer shows it. */
async function addPhoto(page: Page, serviceId: string) {
  const file = (name: string) =>
    new Blob([readFileSync(`apps/backend/test/fixtures/images/${name}`)], { type: "image/jpeg" });
  const body = new FormData();
  body.append("photos", file("photo.jpg"), "photo.jpg");
  body.append("thumbnails", file("thumbnail.jpg"), "photo.jpg");
  const posted = await page.request.post(`/api/services/${serviceId}/log`, { multipart: body });
  expect(posted.status()).toBe(201);
  await page.reload();
}

async function openLightbox(page: Page, drawer: Locator) {
  await drawer
    .getByRole("region", { name: "Detalji servisa" })
    .getByRole("button", { name: "Fotografija 1" })
    .click();
  const lightbox = page.getByRole("dialog", { name: "Pregled fotografija" });
  await expect(lightbox).toBeVisible();
  return lightbox;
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
  await addPhoto(page, serviceId);

  await drawer.getByRole("button", { name: "Kopiraj javni link" }).click();
  const lightbox = await openLightbox(page, drawer);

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

/** Fails if the toast saying `message` lies over any of the dialog's (or drawer's) buttons. */
async function expectButtonsClear(page: Page, dialog: Locator, message: string) {
  const toast = page.getByRole("status").filter({ hasText: message }).first().locator("..");
  // Once it has slid in: on its way it is off the screen, clear of everything.
  await toast.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  const buttons = dialog.getByRole("button");
  expect(await buttons.count()).toBeGreaterThan(0);
  const covered = await buttons.evaluateAll(
    (elements, toast) => {
      const over = toast!.getBoundingClientRect();
      const toaster = toast!.closest<HTMLElement>("[data-rht-toaster]")!;
      // Out of the way, to see what a press would reach without it: a button scrolled under a
      // header or a footer is not the toast's doing.
      const shown = toaster.style.display;
      toaster.style.display = "none";
      const found = elements.filter((button) => {
        const box = button.getBoundingClientRect();
        const left = Math.max(box.left, over.left);
        const right = Math.min(box.right, over.right);
        const top = Math.max(box.top, over.top);
        const bottom = Math.min(box.bottom, over.bottom);
        for (let x = left + 1; x < right; x += 4) {
          for (let y = top + 1; y < bottom; y += 4) {
            if (button.contains(document.elementFromPoint(x, y))) return true;
          }
        }
        return false;
      });
      toaster.style.display = shown;
      return found.map((button) => button.outerHTML);
    },
    await toast.elementHandle(),
  );
  expect(covered, "buttons under the toast").toEqual([]);
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

  test("tapping a toast leaves the dialog open with what was typed", async ({ page }) => {
    await openService(page, "Vera Verić");
    const dialog = await failToSave(page);

    await page.getByText(SAVE_FAILED).tap();
    await expect(dialog).toHaveAttribute("data-state", "open");
    await expect(dialog.getByLabel("Opis")).toHaveValue("Ne puni bateriju");
  });

  test("a toast leaves the buttons of a tall dialog and of the drawer clear", async ({ page }) => {
    const { drawer } = await openService(page, "Pera Perić");
    const dialog = await failToSave(page);
    await expectButtonsClear(page, dialog, SAVE_FAILED);

    // The drawer on its own, down to the bar at its foot.
    await dialog.getByRole("button", { name: "Otkaži" }).click();
    await expect(dialog).toBeHidden();
    await expect(drawer.getByRole("button", { name: "Dodaj stavku" })).toBeInViewport();
    await expectButtonsClear(page, drawer, SAVE_FAILED);
  });

  test("a toast leaves the photo lightbox's buttons clear", async ({ page }) => {
    const { drawer, serviceId } = await openService(page, "Mika Mikić");
    await addPhoto(page, serviceId);
    // Copying waits a moment, so that its toast arrives with the lightbox already open.
    await page.evaluate(() => {
      const write = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = (text) =>
        new Promise((done) => setTimeout(() => done(write(text)), 1000));
    });
    await drawer.getByRole("button", { name: "Kopiraj javni link" }).click();
    const lightbox = await openLightbox(page, drawer);

    await expect(page.getByText(LINK_COPIED)).toBeVisible();
    await expectButtonsClear(page, lightbox, LINK_COPIED);
  });
});

for (const [size, viewport] of [
  ["a small phone in landscape", { width: 568, height: 320 }],
  ["a phone in landscape", { width: 667, height: 375 }],
  ["a large phone in landscape", { width: 932, height: 430 }],
  ["a small laptop window", { width: 1024, height: 700 }],
  ["a tall tablet", { width: 768, height: 1024 }],
] as const) {
  test.describe(`on ${size}`, () => {
    test.use({ viewport, hasTouch: true });

    test("a toast leaves the buttons of dialogs, drawers and the lightbox clear", async ({
      page,
    }) => {
      const { drawer, serviceId } = await openService(page, `Ležeći ${viewport.width}`);
      await addPhoto(page, serviceId);

      const dialog = await failToSave(page);
      await expectButtonsClear(page, dialog, SAVE_FAILED);
      await dialog.getByRole("button", { name: "Otkaži" }).click();
      await expect(dialog).toBeHidden();
      await expectButtonsClear(page, drawer, SAVE_FAILED);
      // Gone before the next one.
      await expect(page.getByText(SAVE_FAILED)).toBeHidden({ timeout: 10_000 });

      await drawer.getByRole("button", { name: "Kopiraj javni link" }).click();
      await expect(page.getByText(LINK_COPIED)).toBeVisible();
      await expectButtonsClear(page, drawer, LINK_COPIED);
      // A drawer over the drawer, with its button back.
      await drawer.getByRole("button", { name: `Ležeći ${viewport.width}` }).click();
      const stacked = page.getByRole("dialog", { name: `Ležeći ${viewport.width}` });
      await expect(stacked.getByRole("button", { name: /^Nazad na/ })).toBeVisible();
      await expectButtonsClear(page, stacked, LINK_COPIED);
      await stacked.getByRole("button", { name: /^Nazad na/ }).click();
      await expect(stacked).toBeHidden();

      await drawer.getByRole("button", { name: "Kopiraj javni link" }).click();
      const lightbox = await openLightbox(page, drawer);
      await expectButtonsClear(page, lightbox, LINK_COPIED);
    });
  });
}
