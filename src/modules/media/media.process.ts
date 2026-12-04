import "server-only";
import sharp from "sharp";

/** Widths the site picks from with `srcset`. Images are never enlarged. */
const VARIANT_WIDTHS = [640, 1280, 1920] as const;
export const VARIANT_FORMATS = ["avif", "webp"] as const;
export type VariantFormat = (typeof VARIANT_FORMATS)[number];

export type ProcessedImage = {
  /** What the file really is, according to its contents (not its name or the browser). */
  format: "jpeg" | "png" | "webp" | "avif";
  width: number;
  height: number;
  /** Tiny WebP as a data URL, shown blurred while the real image loads. */
  blurData: string;
  variants: { format: VariantFormat; width: number; data: Buffer }[];
};

/**
 * Size limits. A small, highly compressed file can still decode to gigabytes of pixels
 * (a "decompression bomb"), so sharp is told to refuse anything over MAX_PIXELS before
 * decoding, and either side over MAX_SIDE is refused too. 50 MP covers any phone photo.
 */
export const MAX_PIXELS = 50_000_000;
export const MAX_SIDE = 10_000;

/** The image is a valid file but too big to process safely. */
export class ImageTooLargeError extends Error {}

const INPUT_FORMATS = { jpeg: "jpeg", png: "png", webp: "webp", heif: "avif" } as const;

/**
 * What a video file really is, from its first bytes (not its name or the browser's word):
 * MP4/MOV have "ftyp" at byte 4, WebM starts with the EBML magic number. Null for anything else.
 */
export function sniffVideo(head: Uint8Array): "mp4" | "webm" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (head.length >= 12 && ascii(4, 8) === "ftyp") return "mp4";
  if (
    head.length >= 4 &&
    head[0] === 0x1a &&
    head[1] === 0x45 &&
    head[2] === 0xdf &&
    head[3] === 0xa3
  ) {
    return "webm";
  }
  return null;
}

/** The widths to make for an image `width` pixels wide: the standard ones below it, plus its own size up to 1920. */
export function variantWidths(width: number): number[] {
  const largest = Math.min(width, VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1]);
  return [...new Set([...VARIANT_WIDTHS.filter((w) => w < largest), largest])];
}

/**
 * Turns an uploaded image into the files the site serves: AVIF + WebP at each width,
 * plus a blur placeholder. sharp drops all metadata (EXIF, GPS, colour profiles are
 * converted to sRGB) unless asked to keep it, so nothing private reaches the public bucket.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  const meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  const format = INPUT_FORMATS[meta.format as keyof typeof INPUT_FORMATS];
  if (!format) throw new Error(`Unsupported image format: ${meta.format ?? "unknown"}`);

  // Phone photos are often stored sideways with an "orientation" flag; rotate() applies it.
  const width = meta.autoOrient?.width ?? meta.width;
  const height = meta.autoOrient?.height ?? meta.height;
  if (!width || !height) throw new Error("Couldn't read the image size.");
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new ImageTooLargeError(`Image is ${width}×${height}px.`);
  }

  const base = sharp(input, { limitInputPixels: MAX_PIXELS }).rotate();

  // One width at a time (both formats together): each pipeline decodes the full image,
  // so running all six at once would hold six decoded copies in memory.
  const variants: ProcessedImage["variants"] = [];
  for (const w of variantWidths(width)) {
    const pair = await Promise.all(
      VARIANT_FORMATS.map(async (f) => {
        const resized = base.clone().resize({ width: w, withoutEnlargement: true });
        const data = await (
          f === "avif" ? resized.avif({ quality: 55, effort: 4 }) : resized.webp({ quality: 78 })
        ).toBuffer();
        return { format: f, width: w, data };
      }),
    );
    variants.push(...pair);
  }

  const blur = await base.clone().resize({ width: 16 }).webp({ quality: 40 }).toBuffer();

  return {
    format,
    width,
    height,
    blurData: `data:image/webp;base64,${blur.toString("base64")}`,
    variants,
  };
}
