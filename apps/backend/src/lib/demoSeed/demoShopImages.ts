import { readFileSync } from "node:fs";

const ASSETS_DIR = new URL("../../../prisma/demo-assets/", import.meta.url);

/**
 * The fictional shop's logo and signature, as the Settings columns hold them
 * (bytes and media type). Original PNGs committed in `prisma/demo-assets`.
 */
export function demoShopImages() {
  return {
    logo: readFileSync(new URL("logo.png", ASSETS_DIR)),
    logoType: "image/png",
    signature: readFileSync(new URL("signature.png", ASSETS_DIR)),
    signatureType: "image/png",
  };
}
