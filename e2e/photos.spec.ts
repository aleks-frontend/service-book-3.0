import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { today } from "./dates.js";
import { holdDeletes } from "./holdDeletes.js";
import { logIn } from "./logIn.js";
import { post } from "./post.js";

// The UI defaults to Serbian (sr).

const IMAGES = "apps/backend/test/fixtures/images";

/** A fixture as a file to pick; `setInputFiles` can't mix paths with buffers. */
function image(file: string, mimeType: string, name = file) {
  return { name, mimeType, buffer: readFileSync(`${IMAGES}/${file}`) };
}

/** A file that isn't an image, which a note can't carry. */
const PDF = { name: "racun.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };

/** A fixture file, as `image` builds one. */
type Fixture = ReturnType<typeof image>;

/**
 * Fires a clipboard or drag event of `type` at `target`, carrying a
 * `DataTransfer` built in the page: of `files`, or of `text` when dragging a
 * selection. Returns whether the event was taken over, i.e. kept from the
 * browser.
 */
async function fire(
  target: Locator,
  type: "paste" | "dragstart" | "dragenter" | "dragover" | "dragleave" | "drop" | "dragend",
  { files = [], text }: { files?: Fixture[]; text?: string },
) {
  return target.evaluate(
    (element, { type, files, text }) => {
      const data = new DataTransfer();
      for (const { name, mimeType, base64 } of files) {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        data.items.add(new File([bytes], name, { type: mimeType }));
      }
      if (text !== undefined) data.setData("text/plain", text);
      const init = { bubbles: true, cancelable: true };
      const event =
        type === "paste"
          ? new ClipboardEvent(type, { ...init, clipboardData: data })
          : new DragEvent(type, { ...init, dataTransfer: data });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    },
    {
      type,
      text,
      files: files.map(({ name, mimeType, buffer }) => ({
        name,
        mimeType,
        base64: buffer.toString("base64"),
      })),
    },
  );
}

/** Pastes files into `target` as Ctrl+V (⌘+V) would. Returns whether the paste was taken over. */
function paste(target: Locator, files: Fixture[]) {
  return fire(target, "paste", { files });
}

/** Fires a drag event of `type` at `target`, of `files` or of selected `text`. Returns whether it was taken over. */
function drag(
  target: Locator,
  type: "dragstart" | "dragenter" | "dragover" | "dragleave" | "drop" | "dragend",
  data: { files?: Fixture[]; text?: string },
) {
  return fire(target, type, data);
}

/** Drops `files` onto `target` as dragging them from a file manager would: entering, moving over, then dropping. */
async function drop(target: Locator, files: Fixture[]) {
  await drag(target, "dragenter", { files });
  await drag(target, "dragover", { files });
  return drag(target, "drop", { files });
}

/** A fresh service, opened in the drawer on its Log tab. */
async function openServiceLog(page: Page, customerName: string) {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const customer = await post(page, "/api/customers", { name: customerName, phone: "0611" });
  const device = await post(page, "/api/devices", { model: "iPhone 12", ownerId: customer.id });
  const service = await post(page, "/api/services", {
    customerId: customer.id,
    deviceIds: [device.id],
    date: today(),
  });

  await page.goto(`/services?service=${service.id}`);
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
  return { drawer, serviceId: service.id as string };
}

test("a staff member adds a note with photos from the drawer, shrunk before upload, and sees them", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Jelena Jović");
  const composer = drawer.getByTestId("note-composer");
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  // The note's text and its Photos button share one box; "Add note" is outside it.
  await expect(composer.getByLabel("Beleška")).toBeVisible();
  await expect(composer.getByRole("button", { name: "Fotografije", exact: true })).toBeEnabled();
  await expect(composer.getByRole("button", { name: "Dodaj belešku" })).toHaveCount(0);
  await expect(composer.getByLabel("Beleška")).toHaveAttribute(
    "placeholder",
    "Dodajte internu belešku ili fotografije…",
  );
  // No photo picked, no counter.
  const counter = composer.getByText(/^\d+\/10$/);
  await expect(counter).toHaveCount(0);
  // Clicking an empty part of the box, right of the Photos button, puts the cursor in the text.
  const box = (await composer.boundingBox())!;
  await composer.click({ position: { x: box.width - 8, y: box.height - 8 } });
  await expect(composer.getByLabel("Beleška")).toBeFocused();

  // A file the browser can't decode is named in a toast; the others are still picked.
  await drawer
    .getByLabel("Fotografije za belešku")
    .setInputFiles([
      image("large.jpg", "image/jpeg"),
      image("photo.webp", "image/webp"),
      { name: "IMG_0042.heic", mimeType: "image/heic", buffer: Buffer.from("not an image") },
    ]);
  await expect(
    page.getByText(
      "Nije moguće pročitati „IMG_0042.heic”. Sačuvajte je kao JPEG i pokušajte ponovo.",
    ),
  ).toBeVisible();
  await expect(picked).toHaveCount(2);
  await expect(counter).toHaveText("2/10");
  await expect(composer.getByText("2 od 10 fotografija")).toBeAttached();

  // A picked photo can be removed before posting.
  await drawer.getByRole("button", { name: "Ukloni: photo.webp" }).click();
  await expect(picked).toHaveCount(1);
  await expect(counter).toHaveText("1/10");
  await expect(picked.first()).toHaveAccessibleName("large.jpg");

  await drawer.getByLabel("Beleška").fill("Ogrebotine na poleđini");
  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();

  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Ogrebotine na poleđini");
  const thumbnail = entries.first().getByRole("img", { name: "Fotografija 1" });
  await expect(thumbnail).toBeVisible();
  // The thumbnail really loads, through the redirect to the storage.
  await expect
    .poll(() => thumbnail.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  expect(await thumbnail.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeLessThanOrEqual(
    400,
  );
  // The composer is empty again.
  await expect(drawer.getByLabel("Beleška")).toHaveValue("");
  await expect(picked).toHaveCount(0);
  await expect(counter).toHaveCount(0);

  // The 4000 × 3000 fixture was shrunk to 2048 px on its long edge before upload.
  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  expect(log[0].photos).toEqual([{ id: expect.any(String), width: 2048, height: 1536 }]);

  // The full-size photo is served too.
  const full = await page.request.get(`/api/photos/${log[0].photos[0].id}`);
  expect(full.status()).toBe(200);
  expect(full.headers()["content-type"]).toBe("image/jpeg");
});

test("a note can be only photos, and no more than 10 can be picked", async ({ page }) => {
  const { drawer } = await openServiceLog(page, "Nikola Nikolić");
  const picked = drawer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  const add = drawer.getByRole("button", { name: "Dodaj belešku" });
  await expect(add).toBeDisabled();

  await drawer
    .getByLabel("Fotografije za belešku")
    .setInputFiles(
      Array.from({ length: 11 }, (_, n) => image("photo.jpg", "image/jpeg", `photo-${n + 1}.jpg`)),
    );
  await expect(page.getByText("Beleška može imati najviše 10 fotografija.")).toBeVisible();
  await expect(picked).toHaveCount(10);
  const composer = drawer.getByTestId("note-composer");
  await expect(composer.getByText("10/10")).toBeVisible();
  await expect(composer.getByRole("button", { name: "Fotografije", exact: true })).toBeDisabled();

  // No text is needed when there are photos.
  await add.click();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first().getByRole("img")).toHaveCount(10);
  // The counter goes with the photos.
  await expect(composer.getByText("10/10")).toHaveCount(0);
});

test("a staff member pastes photos into the note's text, shrunk before upload like picked ones", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Petar Perić");
  const composer = drawer.getByTestId("note-composer");
  const text = composer.getByLabel("Beleška");
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  const onlyPhotos = page.getByText("Belešci se mogu dodati samo fotografije.");

  // Plain text pastes as before.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("Ne pali se"));
  await text.focus();
  await page.keyboard.press("ControlOrMeta+V");
  await expect(text).toHaveValue("Ne pali se");

  // Several images at once; a file that isn't one is skipped with a toast, the images still added.
  expect(
    await paste(text, [image("large.jpg", "image/jpeg"), PDF, image("photo.webp", "image/webp")]),
  ).toBe(true);
  await expect(onlyPhotos).toBeVisible();
  await expect(picked).toHaveCount(2);
  await expect(picked.first()).toHaveAccessibleName("large.jpg");
  await expect(composer.getByText("2/10")).toBeVisible();
  // Nothing went into the text.
  await expect(text).toHaveValue("Ne pali se");

  // Only a file that isn't an image: nothing is added, not even its name to the text, and the toast says why.
  await expect(onlyPhotos).toBeHidden({ timeout: 10_000 });
  expect(await paste(text, [PDF])).toBe(true);
  await expect(onlyPhotos).toBeVisible();
  await expect(picked).toHaveCount(2);

  // Pasted photos count towards the limit, the first ones that fit kept.
  await paste(
    text,
    Array.from({ length: 9 }, (_, n) => image("photo.jpg", "image/jpeg", `photo-${n + 1}.jpg`)),
  );
  await expect(page.getByText("Beleška može imati najviše 10 fotografija.")).toBeVisible();
  await expect(picked).toHaveCount(10);
  await expect(composer.getByText("10/10")).toBeVisible();

  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Ne pali se");
  await expect(entries.first().getByRole("img")).toHaveCount(10);

  // The 4000 × 3000 fixture was shrunk to 2048 px on its long edge before upload.
  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  expect(log[0].photos[0]).toEqual({ id: expect.any(String), width: 2048, height: 1536 });
});

test("pasting into the note while it is saving adds nothing", async ({ page }) => {
  const { drawer } = await openServiceLog(page, "Sava Savić");
  const text = drawer.getByLabel("Beleška");
  await text.fill("Zamenjena baterija");

  // The note's post hangs until released.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/services/*/log", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.fallback();
  });
  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(drawer.getByRole("button", { name: "Dodaj belešku" })).toBeDisabled();

  await paste(text, [image("photo.jpg", "image/jpeg")]);
  await expect(drawer.getByRole("list", { name: "Izabrane fotografije" })).toHaveCount(0);

  release();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first().getByRole("img")).toHaveCount(0);
});

test("a staff member drops photos onto the note, highlighted while dragged over, shrunk before upload like picked ones", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Marko Marković");
  const composer = drawer.getByTestId("note-composer");
  const text = composer.getByLabel("Beleška");
  const photosButton = composer.getByRole("button", { name: "Fotografije", exact: true });
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  const onlyPhotos = page.getByText("Belešci se mogu dodati samo fotografije.");
  const photo = [image("photo.jpg", "image/jpeg")];
  await text.fill("Pukla maska");

  // Dragging selected text over the box doesn't highlight it, nor is it taken over.
  expect(await drag(composer, "dragenter", { text: "Pukla" })).toBe(false);
  await expect(composer).not.toHaveAttribute("data-drag-over");
  await drag(composer, "dragleave", { text: "Pukla" });

  // Files dragged over the box highlight it, and moving over its children doesn't clear that.
  await drag(composer, "dragenter", { files: photo });
  await expect(composer).toHaveAttribute("data-drag-over");
  expect(await drag(composer, "dragover", { files: photo })).toBe(true);
  await drag(text, "dragenter", { files: photo });
  await drag(composer, "dragleave", { files: photo });
  await expect(composer).toHaveAttribute("data-drag-over");
  await drag(photosButton, "dragenter", { files: photo });
  await drag(text, "dragleave", { files: photo });
  await expect(composer).toHaveAttribute("data-drag-over");
  // Leaving the box clears it, and nothing is added.
  await drag(photosButton, "dragleave", { files: photo });
  await expect(composer).not.toHaveAttribute("data-drag-over");
  await expect(picked).toHaveCount(0);

  // Several images dropped at once; a file that isn't one is skipped with a toast, the images still added.
  expect(
    await drop(text, [image("large.jpg", "image/jpeg"), PDF, image("photo.webp", "image/webp")]),
  ).toBe(true);
  await expect(composer).not.toHaveAttribute("data-drag-over");
  await expect(onlyPhotos).toBeVisible();
  await expect(picked).toHaveCount(2);
  await expect(picked.first()).toHaveAccessibleName("large.jpg");
  await expect(composer.getByText("2/10")).toBeVisible();
  await expect(text).toHaveValue("Pukla maska");

  // Only a file that isn't an image: nothing is added, and the toast says why.
  await expect(onlyPhotos).toBeHidden({ timeout: 10_000 });
  await drop(composer, [PDF]);
  await expect(onlyPhotos).toBeVisible();
  await expect(picked).toHaveCount(2);

  // Dropped photos count towards the limit, the first ones that fit kept.
  await drop(
    photosButton,
    Array.from({ length: 9 }, (_, n) => image("photo.jpg", "image/jpeg", `photo-${n + 1}.jpg`)),
  );
  await expect(page.getByText("Beleška može imati najviše 10 fotografija.")).toBeVisible();
  await expect(picked).toHaveCount(10);
  await expect(composer.getByText("10/10")).toBeVisible();

  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Pukla maska");
  await expect(entries.first().getByRole("img")).toHaveCount(10);

  // The 4000 × 3000 fixture was shrunk to 2048 px on its long edge before upload.
  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  expect(log[0].photos[0]).toEqual({ id: expect.any(String), width: 2048, height: 1536 });
});

test("files dropped beside the note aren't opened by the browser, and the box doesn't stay highlighted", async ({
  page,
}) => {
  const { drawer } = await openServiceLog(page, "Ivana Ivić");
  const composer = drawer.getByTestId("note-composer");
  const text = composer.getByLabel("Beleška");
  const outside = drawer.getByRole("tab", { name: "Dnevnik rada" });
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" });
  const photo = [image("photo.jpg", "image/jpeg")];
  await text.fill("Ne puni");

  // A drop that misses the box is taken over, so the browser doesn't open the file in place of the app.
  expect(await drag(outside, "dragover", { files: photo })).toBe(true);
  expect(await drag(outside, "drop", { files: photo })).toBe(true);
  await expect(picked).toHaveCount(0);
  // Dragged text is still left to the browser.
  expect(await drag(outside, "dragover", { text: "Ne" })).toBe(false);

  // The leave events went missing: the drag moving on beside the box clears the highlight.
  await drag(composer, "dragenter", { files: photo });
  await drag(text, "dragenter", { files: photo });
  await expect(composer).toHaveAttribute("data-drag-over");
  await drag(outside, "dragover", { files: photo });
  await expect(composer).not.toHaveAttribute("data-drag-over");

  // So does a drop anywhere else, and the next drag over the box highlights it afresh.
  await drag(composer, "dragenter", { files: photo });
  await drag(text, "dragenter", { files: photo });
  await expect(composer).toHaveAttribute("data-drag-over");
  await drag(outside, "drop", { files: photo });
  await expect(composer).not.toHaveAttribute("data-drag-over");
  await drag(composer, "dragenter", { files: photo });
  await expect(composer).toHaveAttribute("data-drag-over");
  await drag(composer, "dragleave", { files: photo });
  await expect(composer).not.toHaveAttribute("data-drag-over");

  await expect(text).toHaveValue("Ne puni");
  await expect(page).toHaveURL(/\/services/);
});

test("a photo dragged from the page onto the note isn't added", async ({ page }) => {
  const { drawer } = await openServiceLog(page, "Zoran Zorić");
  const composer = drawer.getByTestId("note-composer");
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  await drawer
    .getByLabel("Fotografije za belešku")
    .setInputFiles([image("photo.jpg", "image/jpeg")]);
  await expect(picked).toHaveCount(1);
  // Chrome lists an image dragged from the page as carrying a file.
  const thumbnail = [image("photo.jpg", "image/jpeg")];

  // Its own thumbnail, dragged back onto the box: not highlighted, nothing added.
  await drag(picked.first(), "dragstart", { files: thumbnail });
  await drag(composer, "dragenter", { files: thumbnail });
  await expect(composer).not.toHaveAttribute("data-drag-over");
  await drag(composer, "dragover", { files: thumbnail });
  await drag(composer, "drop", { files: thumbnail });
  await drag(picked.first(), "dragend", { files: thumbnail });
  await expect(picked).toHaveCount(1);

  // Once that drag has ended, files from the computer are taken again.
  await drop(composer, [image("photo.webp", "image/webp")]);
  await expect(picked).toHaveCount(2);

  // A drag whose end never reached the page (its source went away) counts as over once the mouse moves.
  await drag(picked.first(), "dragstart", { files: thumbnail });
  await page.mouse.move(10, 10);
  await page.mouse.move(20, 20);
  await drop(composer, [image("large.jpg", "image/jpeg")]);
  await expect(picked).toHaveCount(3);
});

test("dropping onto the note while it is saving adds nothing, and the box isn't highlighted", async ({
  page,
}) => {
  const { drawer } = await openServiceLog(page, "Nikola Nikolić");
  const composer = drawer.getByTestId("note-composer");
  await drawer.getByLabel("Beleška").fill("Zamenjen konektor");

  // The note's post hangs until released.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/services/*/log", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.fallback();
  });
  await drawer.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(drawer.getByRole("button", { name: "Dodaj belešku" })).toBeDisabled();

  const photo = [image("photo.jpg", "image/jpeg")];
  await drag(composer, "dragenter", { files: photo });
  await drag(composer, "dragover", { files: photo });
  await expect(composer).not.toHaveAttribute("data-drag-over");
  await drag(composer, "drop", { files: photo });
  await expect(drawer.getByRole("list", { name: "Izabrane fotografije" })).toHaveCount(0);

  release();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first().getByRole("img")).toHaveCount(0);
});

/** Posts a note with photos straight to the API: each one `photo.jpg` (640 × 480) with its 160 px thumbnail. */
async function postPhotoNote(page: Page, serviceId: string, text: string | null, count: number) {
  const body = new FormData();
  if (text !== null) body.append("text", text);
  for (let n = 0; n < count; n++) {
    const photo = readFileSync(`${IMAGES}/photo.jpg`);
    const thumbnail = readFileSync(`${IMAGES}/thumbnail.jpg`);
    body.append("photos", new Blob([photo], { type: "image/jpeg" }), "photo.jpg");
    body.append("thumbnails", new Blob([thumbnail], { type: "image/jpeg" }), "photo.jpg");
  }
  const response = await page.request.post(`/api/services/${serviceId}/log`, {
    multipart: body,
  });
  expect(response.status()).toBe(201);
}

test("photos open in a lightbox from a note and from the Photos strip", async ({ page }) => {
  const { drawer, serviceId } = await openServiceLog(page, "Milan Milić");
  // The photos are a row of the service's details.
  const strip = drawer.getByRole("region", { name: "Detalji servisa" });
  await expect(strip.getByRole("term").filter({ hasText: "Fotografije" })).toBeVisible();
  // No photos: the row is one box inviting to add some, named for what it does.
  await expect(drawer.getByTestId("log-entry")).toHaveCount(0);
  const emptyBox = strip.getByRole("button", { name: "Dodaj fotografije", exact: true });
  await expect(emptyBox).toBeVisible();
  await expect(emptyBox).toContainText("Dodaj fotografije");
  await expect(emptyBox).toContainText("ili prevuci ovde");
  await expect(strip.getByRole("button", { name: "Dodaj fotografije" })).toHaveCount(1);
  await expect(strip.getByRole("img")).toHaveCount(0);
  // Reachable with Tab, from the row above it.
  await strip.getByRole("button", { name: "Kopiraj javni link" }).focus();
  await page.keyboard.press("Tab");
  await expect(emptyBox).toBeFocused();

  await postPhotoNote(page, serviceId, "Prijem", 2);
  await postPhotoNote(page, serviceId, "Posle popravke", 1);
  await page.reload();
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();

  const lightbox = page.getByRole("dialog", { name: "Pregled fotografija" });
  const current = lightbox.locator(".yarl__slide_current img");
  const counter = lightbox.locator(".yarl__slide_current");

  // The strip collects every photo of the service, oldest first.
  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  const oldestFirst = log.flatMap((entry: { photos: { id: string }[] }) =>
    entry.photos.map((photo) => `/api/photos/${photo.id}/thumb`),
  );
  await expect(strip.getByRole("img")).toHaveCount(3);
  await expect(strip.getByText("ili prevuci ovde")).toHaveCount(0);
  expect(
    await strip.getByRole("img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src"))),
  ).toEqual(oldestFirst);

  // From the second note, the lightbox pages through that note's one photo only.
  const second = drawer.getByTestId("log-entry").nth(1);
  await second.getByRole("button", { name: "Fotografija 1" }).click();
  await expect(lightbox).toBeVisible();
  await expect(counter).toHaveAccessibleName("1 od 1");
  // The full-size photo, not the thumbnail.
  await expect.poll(() => current.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
  await expect(lightbox.getByRole("button", { name: "Sledeća fotografija" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(lightbox).toBeHidden();
  // Escape closed the lightbox only, not the drawer.
  await expect(drawer).toBeVisible();

  // From the strip, it pages through all of them.
  await strip.getByRole("button", { name: "Fotografija 2" }).click();
  await expect(counter).toHaveAccessibleName("2 od 3");
  await lightbox.getByRole("button", { name: "Sledeća fotografija" }).click();
  await expect(counter).toHaveAccessibleName("3 od 3");
  await page.keyboard.press("ArrowLeft");
  await expect(counter).toHaveAccessibleName("2 od 3");
  await lightbox.getByRole("button", { name: "Prethodna fotografija" }).click();
  await expect(counter).toHaveAccessibleName("1 od 3");
  await lightbox.getByRole("button", { name: "Zatvori" }).click();
  await expect(lightbox).toBeHidden();
  await expect(drawer).toBeVisible();
});

/** The Photos row of a drawer's details: its list of thumbnails, and its add button. */
function photosRow(drawer: Locator) {
  const details = drawer.getByRole("region", { name: "Detalji servisa" });
  return {
    details,
    list: details.getByRole("list", { name: "Fotografije" }),
    add: details.getByRole("button", { name: "Dodaj fotografije", exact: true }),
    more: details.getByRole("button", { name: /^Prikaži starije fotografije/ }),
    dropTarget: details.getByTestId("photos-drop-target"),
  };
}

for (const { device, viewport, perNote } of [
  { device: "desktop", viewport: null, perNote: 2 },
  // A phone has room for two.
  { device: "phone", viewport: { width: 375, height: 667 }, perNote: 1 },
]) {
  test(`a few photos sit in one line of small tiles, without delete buttons, beside an add button at the row's end (${device})`, async ({
    page,
  }) => {
    if (viewport) await page.setViewportSize(viewport);
    const { drawer, serviceId } = await openServiceLog(page, `Jelena Jović (${device})`);
    await postPhotoNote(page, serviceId, "Prijem", perNote);
    await postPhotoNote(page, serviceId, null, perNote);
    await page.reload();
    const { details, list, add, more } = photosRow(drawer);

    // All of them, and nothing standing in for older ones.
    await expect(list.getByRole("img")).toHaveCount(2 * perNote);
    await expect(more).toHaveCount(0);
    const tile = await list.getByRole("img").first().boundingBox();
    expect([tile?.width, tile?.height]).toEqual([72, 72]);
    // Deleting is done from the lightbox; the Work log's thumbnails keep their delete buttons.
    await expect(details.getByRole("button", { name: /^Obriši fotografiju/ })).toHaveCount(0);
    await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
    await expect(
      drawer.getByTestId("log-entry").first().getByRole("button", { name: "Obriši fotografiju 1" }),
    ).toBeVisible();

    // The add button reads just "Dodaj", or is the camera alone on a phone, at the right edge of the row's value.
    if (viewport) await expect(add.getByText("Dodaj", { exact: true })).toBeHidden();
    else await expect(add).toHaveText("Dodaj");
    const valueEnd = await details
      .getByRole("definition")
      .filter({ has: page.getByRole("button", { name: "Dodaj fotografije", exact: true }) })
      .evaluate((value) => {
        const box = value.getBoundingClientRect();
        return box.right - parseFloat(getComputedStyle(value).paddingRight);
      });
    const button = await add.boundingBox();
    expect(Math.abs(valueEnd - (button!.x + button!.width))).toBeLessThan(1);
  });
}

for (const { device, viewport } of [
  { device: "desktop", viewport: null },
  { device: "phone", viewport: { width: 375, height: 667 } },
]) {
  test(`many photos stay on one line, the newest shown after a "+N" tile that opens the older ones (${device})`, async ({
    page,
  }) => {
    if (viewport) await page.setViewportSize(viewport);
    const { drawer, serviceId } = await openServiceLog(page, `Nikola Nikolić (${device})`);
    await postPhotoNote(page, serviceId, "Prijem", 10);
    await postPhotoNote(page, serviceId, null, 10);
    await postPhotoNote(page, serviceId, "Posle popravke", 6);
    await page.reload();
    const { list, add, more } = photosRow(drawer);
    const lightbox = page.getByRole("dialog", { name: "Pregled fotografija" });

    // "+N" says how many older photos it stands for, and comes first.
    await expect(more).toBeVisible();
    const hidden = Number((await more.getAttribute("aria-label"))?.match(/\((\d+)\)$/)?.[1]);
    const shown = 26 - hidden;
    expect(shown).toBeGreaterThanOrEqual(1);
    await expect(list.getByRole("listitem").first()).toHaveText(`+${hidden}`);

    // The newest photos, numbered across all of them.
    const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
    const oldestFirst: string[] = log.flatMap((entry: { photos: { id: string }[] }) =>
      entry.photos.map((photo) => `/api/photos/${photo.id}/thumb`),
    );
    const images = list.getByRole("img");
    await expect(images).toHaveCount(shown);
    expect(await images.evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src")))).toEqual(
      oldestFirst.slice(hidden),
    );
    await expect(images.last()).toHaveAccessibleName("Fotografija 26");
    await expect(images.first()).toHaveAccessibleName(`Fotografija ${hidden + 1}`);

    // One line, ending before the add button.
    const tiles = await list
      .getByRole("listitem")
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON()));
    expect(new Set(tiles.map((tile) => tile.top)).size).toBe(1);
    expect(tiles.at(-1).right).toBeLessThanOrEqual((await add.boundingBox())!.x);

    // On a phone the add button is the camera alone; it is "Dodaj fotografije" either way.
    if (viewport) await expect(add.getByText("Dodaj", { exact: true })).toBeHidden();
    else await expect(add).toHaveText("Dodaj");

    // "+N" opens the lightbox at the newest hidden photo, and the lightbox holds them all.
    await more.click();
    const counter = lightbox.locator(".yarl__slide_current");
    await expect(counter).toHaveAccessibleName(`${hidden} od 26`);
    await page.keyboard.press("ArrowLeft");
    await expect(counter).toHaveAccessibleName(`${hidden - 1} od 26`);
    await page.keyboard.press("Escape");
    await expect(lightbox).toBeHidden();

    // A visible thumbnail opens at its own photo.
    await list.getByRole("button", { name: "Fotografija 26" }).click();
    await expect(counter).toHaveAccessibleName("26 od 26");
    await page.keyboard.press("Escape");

    if (!viewport) {
      // Narrowing the window fits fewer, still on one line.
      await page.setViewportSize({ width: 375, height: 667 });
      await expect.poll(() => images.count()).toBeLessThan(shown);
      await expect(list.getByRole("listitem").first()).toHaveText(
        `+${26 - (await images.count())}`,
      );
    }
  });
}

/** Presses the Photos strip's "Add photos" button and returns the file picker it opens. */
async function pickFromStrip(page: Page, drawer: Locator) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    drawer
      .getByRole("region", { name: "Detalji servisa" })
      .getByRole("button", { name: "Dodaj fotografije" })
      .click(),
  ]);
  return chooser;
}

test("a staff member adds photos from the Photos strip, shrunk before upload, and stays on their tab", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Tamara Tomić");
  const details = drawer.getByRole("tab", { name: "Detalji" });
  await details.click();
  const strip = drawer.getByRole("region", { name: "Detalji servisa" });
  const dialog = page.getByRole("dialog", { name: "Dodaj fotografije" });
  const picked = dialog.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  const caption = dialog.getByLabel("Beleška");
  await expect(strip.getByRole("img")).toHaveCount(0);
  // With no photos yet, the first picks go through the empty box.
  await expect(strip.getByRole("button", { name: "Dodaj fotografije" })).toContainText(
    "ili prevuci ovde",
  );

  // The picker opens straight away, for several photos; cancelling it opens nothing.
  const cancelled = await pickFromStrip(page, drawer);
  expect(cancelled.isMultiple()).toBe(true);
  expect(await cancelled.element().getAttribute("accept")).toBe("image/*");
  await expect(dialog).toHaveCount(0);

  // The chosen photos are already in the dialog, counted, with the cursor in the caption.
  await (
    await pickFromStrip(page, drawer)
  ).setFiles([image("large.jpg", "image/jpeg"), image("photo.webp", "image/webp")]);
  await expect(dialog).toBeVisible();
  await expect(picked).toHaveCount(2);
  await expect(dialog.getByText("2/10")).toBeVisible();
  await expect(caption).toBeFocused();
  await expect(caption).toHaveAttribute("placeholder", "Šta fotografije prikazuju? (neobavezno)");

  await caption.fill("Stanje pre popravke");
  await dialog.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(dialog).toBeHidden();
  await expect(strip.getByRole("img")).toHaveCount(2);
  await expect(strip.getByText("ili prevuci ovde")).toHaveCount(0);
  // No toast, and the drawer stays on the tab it was on.
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(details).toHaveAttribute("aria-selected", "true");

  // Without a caption the note is photos only.
  await (await pickFromStrip(page, drawer)).setFiles([image("photo.jpg", "image/jpeg")]);
  await expect(picked).toHaveCount(1);
  await dialog.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(dialog).toBeHidden();
  await expect(strip.getByRole("img")).toHaveCount(3);

  // Both are ordinary notes in the Work log, the 4000 × 3000 fixture shrunk to 2048 px on its long edge.
  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  expect(log.map((entry: { text: string | null }) => entry.text)).toEqual([
    "Stanje pre popravke",
    null,
  ]);
  expect(log[0].photos[0]).toEqual({ id: expect.any(String), width: 2048, height: 1536 });
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText("Stanje pre popravke");
  await expect(entries.first()).toContainText("E2E Staff");
  await expect(entries.first().getByRole("img")).toHaveCount(2);
  await expect(entries.nth(1).getByRole("img")).toHaveCount(1);
});

test("photos dropped onto the Photos row, empty or not, open the Add photos dialog with them", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Dragan Dragić");
  await drawer.getByRole("tab", { name: "Detalji" }).click();
  const { details, list, add, dropTarget } = photosRow(drawer);
  const dialog = page.getByRole("dialog", { name: "Dodaj fotografije" });
  const picked = dialog.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  const onlyPhotos = page.getByText("Belešci se mogu dodati samo fotografije.");
  const photo = [image("photo.jpg", "image/jpeg")];

  // Dragged text is left to the browser: not highlighted, nothing opened.
  expect(await drag(add, "dragenter", { text: "Pukla" })).toBe(false);
  expect(await drag(add, "dragover", { text: "Pukla" })).toBe(false);
  await expect(dropTarget).not.toHaveAttribute("data-drag-over");
  expect(await drag(add, "drop", { text: "Pukla" })).toBe(false);
  await expect(dialog).toHaveCount(0);

  // Files over the empty box highlight it, until they leave it.
  await drag(add, "dragenter", { files: photo });
  await expect(dropTarget).toHaveAttribute("data-drag-over");
  expect(await drag(add, "dragover", { files: photo })).toBe(true);
  await drag(add, "dragleave", { files: photo });
  await expect(dropTarget).not.toHaveAttribute("data-drag-over");
  await expect(dialog).toHaveCount(0);

  // Dropped onto it, they open the dialog, shrunk and counted like picked ones; one that isn't a photo is skipped.
  expect(await drop(add, [image("large.jpg", "image/jpeg"), PDF])).toBe(true);
  await expect(onlyPhotos).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(picked).toHaveCount(1);
  await expect(dialog.getByText("1/10")).toBeVisible();
  await dialog.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(dialog).toBeHidden();
  // The drop cleared the highlight.
  await expect(dropTarget).not.toHaveAttribute("data-drag-over");
  await expect(list.getByRole("img")).toHaveCount(1);
  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  expect(log[0]).toMatchObject({ text: null });
  expect(log[0].photos[0]).toEqual({ id: expect.any(String), width: 2048, height: 1536 });

  // Onto the row with photos, over a thumbnail or the add button, highlighted while there.
  const thumbnail = list.getByRole("img").first();
  await drag(thumbnail, "dragenter", { files: photo });
  await drag(add, "dragenter", { files: photo });
  await drag(thumbnail, "dragleave", { files: photo });
  await expect(dropTarget).toHaveAttribute("data-drag-over");
  // Moving on beside the row clears it, even if its leave went missing.
  await drag(details.getByRole("term").first(), "dragover", { files: photo });
  await expect(dropTarget).not.toHaveAttribute("data-drag-over");

  // As many as a note holds, the first ones that fit kept.
  await drop(
    thumbnail,
    Array.from({ length: 11 }, (_, n) => image("photo.jpg", "image/jpeg", `photo-${n + 1}.jpg`)),
  );
  await expect(page.getByText("Beleška može imati najviše 10 fotografija.")).toBeVisible();
  await expect(picked).toHaveCount(10);
  await dialog.getByRole("button", { name: "Otkaži" }).click();
  await page.getByRole("button", { name: "Odbaci" }).click();
  await expect(dialog).toBeHidden();

  // Only files that aren't photos: nothing opens.
  await expect(onlyPhotos).toBeHidden({ timeout: 10_000 });
  await drop(add, [PDF]);
  await expect(onlyPhotos).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // A drop beside the row is still kept from the browser.
  expect(await drag(details.getByRole("term").first(), "drop", { files: photo })).toBe(true);
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/services/);
});

test("the Add photos dialog holds no more than 10 photos, and keeps them through a failed save", async ({
  page,
}) => {
  const { drawer } = await openServiceLog(page, "Stefan Stević");
  const strip = drawer.getByRole("region", { name: "Detalji servisa" });
  const dialog = page.getByRole("dialog", { name: "Dodaj fotografije" });
  const composer = dialog.getByTestId("note-composer");
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");

  await (
    await pickFromStrip(page, drawer)
  ).setFiles(
    Array.from({ length: 11 }, (_, n) => image("photo.jpg", "image/jpeg", `photo-${n + 1}.jpg`)),
  );
  await expect(page.getByText("Beleška može imati najviše 10 fotografija.")).toBeVisible();
  await expect(picked).toHaveCount(10);
  await expect(composer.getByText("10/10")).toBeVisible();
  await expect(composer.getByRole("button", { name: "Fotografije", exact: true })).toBeDisabled();

  // One removed makes room for one pasted.
  await composer.getByRole("button", { name: "Ukloni: photo-1.jpg" }).click();
  await expect(composer.getByText("9/10")).toBeVisible();
  await paste(composer.getByLabel("Beleška"), [image("photo.webp", "image/webp")]);
  await expect(composer.getByText("10/10")).toBeVisible();
  await composer.getByLabel("Beleška").fill("Kućište");

  // The first save fails: the dialog keeps its photos and caption.
  await page.route(
    "**/api/services/*/log",
    (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 500, json: { error: "Internal server error" } })
        : route.fallback(),
    { times: 1 },
  );
  const add = dialog.getByRole("button", { name: "Dodaj belešku" });
  await add.click();
  await expect(page.getByText("Dodavanje beleške nije uspelo. Pokušajte ponovo.")).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(picked).toHaveCount(10);
  await expect(composer.getByLabel("Beleška")).toHaveValue("Kućište");

  await add.click();
  await expect(dialog).toBeHidden();
  // The strip ends with the newest of them.
  await expect(strip.getByRole("img").last()).toHaveAccessibleName("Fotografija 10");
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Kućište");
  await expect(entries.first().getByRole("img")).toHaveCount(10);
});

test("closing the Add photos dialog with photos or text in it asks before discarding them", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Milica Milić");
  const strip = drawer.getByRole("region", { name: "Detalji servisa" });
  const dialog = page.getByRole("dialog", { name: "Dodaj fotografije" });
  const composer = dialog.getByTestId("note-composer");
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  const caption = composer.getByLabel("Beleška");
  const confirm = page.getByRole("dialog", { name: "Odbaciti ove fotografije?" });

  // Esc asks; keeping returns to the dialog as it was.
  await (await pickFromStrip(page, drawer)).setFiles([image("photo.jpg", "image/jpeg")]);
  await expect(picked).toHaveCount(1);
  await caption.fill("Ogrebotina");
  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Zadrži" }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(picked).toHaveCount(1);
  await expect(caption).toHaveValue("Ogrebotina");

  // Clicking outside asks too; Esc in the prompt keeps them.
  await page.mouse.click(5, 5);
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(picked).toHaveCount(1);

  // Cancel asks too; discarding closes the dialog and adds no note.
  await dialog.getByRole("button", { name: "Otkaži" }).click();
  await confirm.getByRole("button", { name: "Odbaci" }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog).toBeHidden();

  // Text alone is worth asking about.
  await (await pickFromStrip(page, drawer)).setFiles([image("photo.jpg", "image/jpeg")]);
  await expect(caption).toHaveValue("");
  await composer.getByRole("button", { name: "Ukloni: photo.jpg" }).click();
  await caption.fill("Samo tekst");
  await page.keyboard.press("Escape");
  await confirm.getByRole("button", { name: "Odbaci" }).click();
  await expect(dialog).toBeHidden();

  // An empty dialog closes straight away.
  await (await pickFromStrip(page, drawer)).setFiles([image("photo.jpg", "image/jpeg")]);
  await composer.getByRole("button", { name: "Ukloni: photo.jpg" }).click();
  await caption.fill("   ");
  await dialog.getByRole("button", { name: "Otkaži" }).click();
  await expect(dialog).toBeHidden();
  await expect(confirm).toHaveCount(0);

  const log = await (await page.request.get(`/api/services/${serviceId}/log`)).json();
  expect(log).toEqual([]);
  await expect(strip.getByRole("img")).toHaveCount(0);

  // After keeping, the note can still be added.
  await (await pickFromStrip(page, drawer)).setFiles([image("photo.jpg", "image/jpeg")]);
  await expect(picked).toHaveCount(1);
  await page.keyboard.press("Escape");
  await confirm.getByRole("button", { name: "Zadrži" }).click();
  await dialog.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(dialog).toBeHidden();
  await expect(strip.getByRole("img")).toHaveCount(1);
});

test("the Add photos dialog can't be closed while its note is saving", async ({ page }) => {
  const { drawer } = await openServiceLog(page, "Bojan Bojić");
  const strip = drawer.getByRole("region", { name: "Detalji servisa" });
  const dialog = page.getByRole("dialog", { name: "Dodaj fotografije" });
  const confirm = page.getByRole("dialog", { name: "Odbaciti ove fotografije?" });

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    "**/api/services/*/log",
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await held;
      await route.fallback();
    },
    { times: 1 },
  );

  await (await pickFromStrip(page, drawer)).setFiles([image("photo.jpg", "image/jpeg")]);
  await expect(dialog.getByText("1/10")).toBeVisible();
  await dialog.getByRole("button", { name: "Dodaj belešku" }).click();
  await expect(dialog.getByRole("button", { name: "Otkaži" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(confirm).toHaveCount(0);
  await expect(dialog).toBeVisible();

  release();
  await expect(dialog).toBeHidden();
  await expect(strip.getByRole("img")).toHaveCount(1);
});

test("a photo's delete button is aria-disabled, not disabled, while the delete runs", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Obrad Obradović");
  await postPhotoNote(page, serviceId, "Ekran", 1);
  await page.reload();
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
  const release = await holdDeletes(page, "**/photos/*");

  await drawer.getByRole("button", { name: "Obriši fotografiju 1" }).click();
  const confirm = page.getByRole("dialog", { name: "Obrisati fotografiju?" });
  await confirm.getByRole("button", { name: "Obriši" }).click();

  // By attribute: under the confirmation the drawer is hidden from roles.
  const trigger = page.locator('[aria-label="Obriši fotografiju 1"]');
  await expect(trigger).toHaveAttribute("aria-disabled", "true");
  await expect(trigger).not.toHaveAttribute("disabled", /.*/);
  release();
  await expect(trigger).toHaveCount(0);
});

test("a staff member deletes photos from a note's thumbnails and from the lightbox", async ({
  page,
}) => {
  const { drawer, serviceId } = await openServiceLog(page, "Vesna Vasić");
  await postPhotoNote(page, serviceId, "Napukao ekran", 2);
  await postPhotoNote(page, serviceId, null, 1);
  await page.reload();
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();

  const entries = drawer.getByTestId("log-entry");
  const strip = drawer.getByRole("region", { name: "Detalji servisa" });
  const confirm = page.getByRole("dialog", { name: "Obrisati fotografiju?" });
  const lightbox = page.getByRole("dialog", { name: "Pregled fotografija" });
  await expect(strip.getByRole("img")).toHaveCount(3);

  // Nothing is deleted until it is confirmed.
  await entries.first().getByRole("button", { name: "Obriši fotografiju 1" }).click();
  await confirm.getByRole("button", { name: "Otkaži" }).click();
  await expect(confirm).toBeHidden();
  await expect(entries.first().getByRole("img")).toHaveCount(2);

  // From a note's thumbnail: it leaves the note and the strip, and the note keeps its text.
  await entries.first().getByRole("button", { name: "Obriši fotografiju 1" }).click();
  await confirm.getByRole("button", { name: "Obriši" }).click();
  await expect(confirm).toBeHidden();
  await expect(entries.first().getByRole("img")).toHaveCount(1);
  await expect(entries.first()).toContainText("Napukao ekran");
  await expect(strip.getByRole("img")).toHaveCount(2);

  // From the lightbox: cancelling goes back to the same photo.
  await strip.getByRole("button", { name: "Fotografija 2" }).click();
  await lightbox.getByRole("button", { name: "Obriši fotografiju" }).click();
  await expect(lightbox).toBeHidden();
  await confirm.getByRole("button", { name: "Otkaži" }).click();
  await expect(lightbox.locator(".yarl__slide_current")).toHaveAccessibleName("2 od 2");

  // The last photo of a note with no text takes the note with it.
  await lightbox.getByRole("button", { name: "Obriši fotografiju" }).click();
  await confirm.getByRole("button", { name: "Obriši" }).click();
  await expect(confirm).toBeHidden();
  await expect(lightbox).toBeHidden();
  await expect(entries).toHaveCount(1);
  await expect(strip.getByRole("img")).toHaveCount(1);
  await expect(drawer).toBeVisible();
});

test("a staff member registers a service with photos of its condition at intake, kept through a failed save", async ({
  page,
}) => {
  await logIn(page);
  await expect(page).toHaveURL("/services");
  const customer = await post(page, "/api/customers", { name: "Dragana Dragić", phone: "0612" });
  await post(page, "/api/devices", {
    manufacturer: "Samsung",
    model: "Galaxy A54",
    ownerId: customer.id,
  });

  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  const addDialog = page.getByRole("dialog", { name: "Novi servis" });
  await addDialog.getByLabel("Mušterija *").fill("Dragana Dragić");
  await page.getByRole("option", { name: /^Dragana Dragić/ }).click();
  await addDialog.getByLabel("Uređaji *").fill("Galaxy A54");
  await page.getByRole("option", { name: /^Samsung Galaxy A54/ }).click();

  await expect(addDialog.getByRole("group", { name: "Stanje pri prijemu" })).toBeVisible();
  // The intake note is a composer too: its text, previews and Photos button in one box.
  const composer = addDialog.getByTestId("note-composer");
  await expect(composer.getByLabel("Beleška o stanju pri prijemu")).toHaveAttribute(
    "placeholder",
    "Ogrebotine, pukotine, udubljenja… ili dodajte fotografije. Čuva se kao prva beleška u dnevniku.",
  );
  await composer.getByLabel("Beleška o stanju pri prijemu").fill("Napukao ekran u donjem uglu");
  await expect(composer.getByRole("button", { name: "Fotografije", exact: true })).toBeEnabled();
  // One photo picked, one pasted into the note's text and one dropped onto the box.
  await addDialog
    .getByLabel("Fotografije za belešku")
    .setInputFiles([image("photo.jpg", "image/jpeg")]);
  await paste(composer.getByLabel("Beleška o stanju pri prijemu"), [
    image("photo.webp", "image/webp"),
  ]);
  await drop(composer, [image("large.jpg", "image/jpeg")]);
  const picked = composer.getByRole("list", { name: "Izabrane fotografije" }).getByRole("img");
  await expect(picked).toHaveCount(3);
  await expect(composer.getByText("3/10")).toBeVisible();

  // The first save fails, after a while; the form keeps everything, photos included.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    "**/api/services",
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await held;
      await route.fulfill({ status: 500, json: { error: "Internal server error" } });
    },
    { times: 1 },
  );
  const add = addDialog.getByRole("button", { name: "Dodaj servis" });
  await add.click();
  // While the service is saving, a pasted or dropped photo isn't added.
  await expect(composer.getByRole("button", { name: "Fotografije", exact: true })).toBeDisabled();
  await paste(composer.getByLabel("Beleška o stanju pri prijemu"), [
    image("photo.jpg", "image/jpeg"),
  ]);
  await drop(composer, [image("photo.jpg", "image/jpeg")]);
  await expect(picked).toHaveCount(3);
  release();
  await expect(page.getByText("Čuvanje servisa nije uspelo. Pokušajte ponovo.")).toBeVisible();
  await expect(addDialog).toBeVisible();
  await expect(addDialog.getByLabel("Beleška o stanju pri prijemu")).toHaveValue(
    "Napukao ekran u donjem uglu",
  );
  await expect(picked).toHaveCount(3);

  // The retry registers the service with its intake note and photos.
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) => response.url().endsWith("/api/services") && response.status() === 201,
    ),
    add.click(),
  ]);
  const service = await created.json();
  await expect(addDialog).toBeHidden();
  await page
    .getByRole("dialog", { name: "Odštampati prijemnicu?" })
    .getByRole("button", { name: "Ne sada" })
    .click();

  await page.goto(`/services?service=${service.id}`);
  const drawer = page.getByRole("dialog", { name: `Servis ${service.number}` });
  await expect(
    drawer.getByRole("region", { name: "Detalji servisa" }).getByRole("img"),
  ).toHaveCount(3);
  await drawer.getByRole("tab", { name: "Dnevnik rada" }).click();
  const entries = drawer.getByTestId("log-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("Napukao ekran u donjem uglu");
  await expect(entries.first()).toContainText("E2E Staff");
  await expect(entries.first().getByRole("img")).toHaveCount(3);

  // A new service's form starts without the previous intake photos.
  await page.goto("/services");
  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  await expect(addDialog.getByLabel("Beleška o stanju pri prijemu")).toHaveValue("");
  await expect(picked).toHaveCount(0);
});
