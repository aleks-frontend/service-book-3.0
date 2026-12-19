import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { imageInfo } from "../photoUploads.js";

const PHOTOS_DIR = new URL("../../../prisma/demo-photos/", import.meta.url);

/** One note of the demo log that carries photos. */
export type PhotoNotePlan = {
  /** The scenario whose services the photos fit (its description). */
  scenario: string;
  /** Files in `prisma/demo-photos` (without extension), in pick order. */
  photos: string[];
  /** The note's text, or null for a note that is photos only. */
  text: string | null;
  /** The service's first log entry (the intake note), or a staff note after its work. */
  kind: "intake" | "staff";
  /** Picked among the newest matching services, so the latest weeks show photos too. */
  recent?: boolean;
};

/**
 * The photo notes of the demo log, matching each photo to the fault it shows.
 * Six photos, each on a few services, so the Photos row has pictures to show.
 */
export const PHOTO_NOTES: PhotoNotePlan[] = [
  {
    scenario: "Pregreva se i gasi",
    photos: ["laptop-dusty-heatsink"],
    kind: "intake",
    recent: true,
    text: "Slikano pri prijemu: hladnjak i RAM prekriveni prašinom.",
  },
  {
    scenario: "Pregreva se i gasi",
    photos: ["laptop-dusty-heatsink"],
    kind: "intake",
    text: "Dosta prašine u ventilatoru.",
  },
  {
    scenario: "Pregreva se i gasi",
    photos: ["laptop-dusty-heatsink"],
    kind: "staff",
    text: "Unutrašnjost posle otvaranja: prašina i suva termalna pasta.",
  },
  {
    scenario: "Ne radi tastatura, nedostaju tasteri",
    photos: ["laptop-missing-key"],
    kind: "intake",
    recent: true,
    text: "Nedostaje taster, slikano pri prijemu.",
  },
  {
    scenario: "Ne radi tastatura, nedostaju tasteri",
    photos: ["laptop-missing-key"],
    kind: "intake",
    text: null,
  },
  {
    scenario: "Pukla šarka, poklopac se ljulja",
    photos: ["laptop-cracked-hinge", "laptop-dented-corner"],
    kind: "intake",
    recent: true,
    text: "Pukla šarka, napuklo kućište kod porta. Ulubljen ugao od pada.",
  },
  {
    scenario: "Pukla šarka, poklopac se ljulja",
    photos: ["laptop-cracked-hinge"],
    kind: "intake",
    text: "Oštećenje šarke i kućišta pri prijemu.",
  },
  {
    scenario: "Monitor se ne pali, treperi",
    photos: ["monitor-damaged-corner"],
    kind: "intake",
    recent: true,
    text: "Oštećen ugao monitora, slikano pri prijemu.",
  },
  {
    scenario: "Monitor se ne pali, treperi",
    photos: ["monitor-damaged-corner"],
    kind: "intake",
    text: null,
  },
  {
    scenario: "Ne pali se",
    photos: ["desktop-bulging-capacitors"],
    kind: "intake",
    recent: true,
    text: "Naduti kondenzatori na matičnoj ploči.",
  },
  {
    scenario: "Ne pali se",
    photos: ["desktop-bulging-capacitors"],
    kind: "staff",
    text: "Posle otvaranja kućišta: naduti kondenzatori, zamenjeno napajanje.",
  },
  {
    scenario: "Razbijen ekran",
    photos: ["laptop-dented-corner"],
    kind: "intake",
    recent: true,
    text: "Ulubljen ugao laptopa, ekran razbijen pri padu.",
  },
  { scenario: "Razbijen ekran", photos: ["laptop-dented-corner"], kind: "intake", text: null },
];

export type DemoPhotoFile = {
  bytes: Buffer;
  thumbnail: Buffer;
  type: "image/jpeg" | "image/webp";
  thumbnailType: "image/jpeg" | "image/webp";
  width: number;
  height: number;
};

/**
 * A committed demo photo and its thumbnail (made ahead of time, so the seed
 * needs no image library), with the real type and size read from the bytes.
 */
export function loadDemoPhoto(name: string): DemoPhotoFile {
  const bytes = readFileSync(new URL(`${name}.jpg`, PHOTOS_DIR));
  const thumbnail = readFileSync(new URL(`${name}.thumb.jpg`, PHOTOS_DIR));
  const info = imageInfo(bytes);
  const thumbnailInfo = imageInfo(thumbnail);
  if (!info || !thumbnailInfo) throw new Error(`Demo photo ${name} is not a JPEG or WebP image`);
  return {
    bytes,
    thumbnail,
    type: info.type,
    thumbnailType: thumbnailInfo.type,
    width: info.width,
    height: info.height,
  };
}

/** A fresh photo id with the storage keys the app makes for it. */
export function newPhotoKeys(photo: DemoPhotoFile) {
  const id = randomUUID();
  const ext = (type: string) => (type === "image/webp" ? "webp" : "jpg");
  return {
    id,
    key: `${id}.${ext(photo.type)}`,
    thumbnailKey: `${id}-thumb.${ext(photo.thumbnailType)}`,
  };
}
