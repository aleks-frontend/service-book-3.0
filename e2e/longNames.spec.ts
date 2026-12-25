import { expect, test, type Locator, type Page } from "@playwright/test";
import { logIn } from "./logIn.js";

// The UI defaults to Serbian (sr).

async function post(page: Page, path: string, data: object) {
  const response = await page.request.post(path, { data });
  expect(response.ok()).toBe(true);
  return response.json();
}

/** Every line of the dialog's text is drawn inside the dialog, so none of it is cut off. */
async function expectTextInside(dialog: Locator) {
  await expect(dialog).toBeVisible();
  const spill = await dialog.evaluate((box) => {
    const { left, right } = box.getBoundingClientRect();
    const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let worst = 0;
    while (texts.nextNode()) {
      // Text for screen readers only is not drawn.
      if (texts.currentNode.parentElement?.closest(".sr-only")) continue;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const line of Array.from(range.getClientRects())) {
        worst = Math.max(worst, line.right - right, left - line.left);
      }
    }
    return Math.round(worst);
  });
  expect(spill, "pixels of text outside the dialog").toBe(0);
}

async function expectWrappedThenDelete(page: Page, title: string, name: string) {
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toContainText(name);
  await expectTextInside(dialog);
  await dialog.getByRole("button", { name: "Obriši", exact: true }).click();
  await expect(dialog).toBeHidden();
}

for (const [size, viewport] of [
  ["a desktop", { width: 1440, height: 900 }],
  ["a phone", { width: 375, height: 740 }],
] as const) {
  test(`on ${size}, a long name without spaces wraps inside a delete confirmation`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await logIn(page);
    await expect(page).toHaveURL("/services");
    const stem = `Dugo${viewport.width}`;
    const long = `${stem}${"imebezrazmaka".repeat(8)}`;
    await post(page, "/api/customers", { name: `${long}A`, phone: "0601" });
    await post(page, "/api/customers", { name: `${long}B`, phone: "0601" });
    await post(page, "/api/actions", { name: long, price: 100 });

    await page.goto("/customers");
    await page.getByLabel("Pretraga mušterija").fill(stem);
    // The search is debounced; wait for it to run.
    await expect(page.getByRole("status")).toHaveText("");
    await expect(page.getByRole("row")).toHaveCount(3);
    await page
      .getByRole("row", { name: `${long}A` })
      .getByRole("button", { name: "Obriši" })
      .click();
    await expectWrappedThenDelete(page, "Obrisati mušteriju?", `${long}A`);
    await expect(page.getByRole("row")).toHaveCount(2);

    await page.getByRole("checkbox", { name: "Izaberi sve na ovoj strani" }).check();
    await page.getByRole("button", { name: "Obriši izabrano" }).click();
    await expectWrappedThenDelete(page, "Obrisati izabrane mušterije (1)?", `${long}B`);

    await page.goto("/actions");
    await page.getByLabel("Pretraga usluga").fill(stem);
    await expect(page.getByRole("status")).toHaveText("");
    await expect(page.getByRole("row")).toHaveCount(2);
    await page.getByRole("row", { name: long }).getByRole("button", { name: "Obriši" }).click();
    await expectWrappedThenDelete(page, "Obrisati uslugu?", long);
  });
}
