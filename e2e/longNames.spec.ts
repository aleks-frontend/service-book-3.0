import { expect, test, type Locator, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { logIn } from "./logIn.js";
import { post } from "./post.js";

// The UI defaults to Serbian (sr).

/** Every line of the dialog's text is drawn inside the dialog, so none of it is cut off. */
async function expectTextInside(dialog: Locator) {
  await expect(dialog).toBeVisible();
  const spill = await dialog.evaluate((box) => {
    const { left, right } = box.getBoundingClientRect();
    const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const spilled = new Set<string>();
    while (texts.nextNode()) {
      const parent = texts.currentNode.parentElement!;
      // Text for screen readers only is not drawn, and a line cut short with "…" is meant to be.
      if (parent.closest(".sr-only") || getComputedStyle(parent).textOverflow === "ellipsis") {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const line of Array.from(range.getClientRects())) {
        if (Math.round(Math.max(line.right - right, left - line.left)) > 0) {
          spilled.add(parent.outerHTML.slice(0, 160));
        }
      }
    }
    return [...spilled];
  });
  expect(spill, "text outside the dialog").toEqual([]);
}

async function expectWrappedThenDelete(page: Page, title: string, name: string) {
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toContainText(name);
  await expectTextInside(dialog);
  await dialog.getByRole("button", { name: "Obriši", exact: true }).click();
  await expect(dialog).toBeHidden();
}

const SIZES = [
  ["a desktop", { width: 1440, height: 900 }],
  ["a phone", { width: 375, height: 740 }],
] as const;

for (const [size, viewport] of SIZES) {
  test(`on ${size}, a long name without spaces wraps inside a drawer`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await logIn(page);
    await expect(page).toHaveURL("/services");
    const long = `Fioka${viewport.width}${"imebezrazmaka".repeat(8)}`;
    const customer = await post(page, "/api/customers", { name: long, phone: "0601" });
    const device = await post(page, "/api/devices", { model: long, ownerId: customer.id });
    const action = await post(page, "/api/actions", { name: `${long}U`, price: 100 });
    const service = await post(page, "/api/services", {
      customerId: customer.id,
      deviceIds: [device.id],
      date: today(),
    });
    await post(page, `/api/services/${service.id}/lines`, {
      type: "WORK",
      actionId: action.id,
      quantity: 1,
      unitPrice: 100,
    });

    for (const url of [
      `/customers?customer=${customer.id}`,
      `/devices?device=${device.id}`,
      `/services?service=${service.id}`,
    ]) {
      await page.goto(url);
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText(long);
      await expectTextInside(drawer);
    }
  });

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
