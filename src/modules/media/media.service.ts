import "server-only";
import { requireAdmin } from "@/modules/auth";
import { randomUUID } from "node:crypto";
import { invalidate } from "@/lib/cache";
import { tags } from "@/lib/cache-tags";
import { NotFoundError, UnavailableError, ValidationError } from "@/lib/errors";
import {
  ImageTooLargeError,
  MAX_PIXELS,
  MAX_SIDE,
  processImage,
  sniffVideo,
  type ProcessedImage,
  type VariantFormat,
} from "./media.process";
import * as repo from "./media.repository";
import { VIDEO_MAX_BYTES, type MediaDetails, type VIDEO_TYPES } from "./media.schema";
import {
  buckets,
  createSignedUploadUrl,
  publicUrl,
  putObject,
  readObjectHead,
  removeObjects,
} from "./media.storage";

/**
 * The media vault: a handful of display images (covers, diagrams, screenshots, the portrait)
 * and short videos (quest screen recordings).
 * Images: upload → resize with sharp → store the original privately and metadata-free copies
 * publicly → save the row. Videos: the browser uploads straight to the public bucket with a
 * signed URL (too big for a server action); the server then checks the file and marks it READY.
 * Other modules use `publicImageSelect` + `toPublicImage` (or the video equivalents) to show
 * a file and `mediaExists` to check a picked one is still there.
 */

const RESOURCE = "Image";

/** `Media.variants`: { avif: { "640": path, … }, webp: { … } } — paths in the public bucket. */
export type VariantMap = Partial<Record<VariantFormat, Record<string, string>>>;

function readVariants(json: unknown): VariantMap {
  return json && typeof json === "object" ? (json as VariantMap) : {};
}

/** The URL of the widest variant of `format` that is at most `maxWidth` (or the smallest one). */
function variantUrl(variants: VariantMap, format: VariantFormat, maxWidth: number) {
  const entries = Object.entries(variants[format] ?? {})
    .map(([w, path]) => [Number(w), path] as const)
    .sort((a, b) => a[0] - b[0]);
  const pick = entries.filter(([w]) => w <= maxWidth).at(-1) ?? entries[0];
  return pick ? publicUrl(pick[1]) : null;
}

/** Media covers, diagrams, screenshots and videos appear on side quests and quests, so their caches go too. */
function invalidateImages() {
  invalidate(tags.media, tags.interests, tags.quests);
}

// ── For other modules ────────────────────────────────────────

/** What the public site needs to draw one image as a responsive <picture>. */
export type PublicImage = {
  avifSrcSet: string;
  webpSrcSet: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  caption: string | null;
  blurData: string | null;
};

/** The columns another module's repository selects on a Media relation, for `toPublicImage()`. */
export const publicImageSelect = {
  state: true,
  variants: true,
  width: true,
  height: true,
  alt: true,
  caption: true,
  blurData: true,
} as const;

/** A READY image with its variants as srcsets, or null if it can't be shown. */
export function toPublicImage(
  media: {
    state: string;
    variants: unknown;
    width: number | null;
    height: number | null;
    alt: string | null;
    caption?: string | null;
    blurData: string | null;
  } | null,
): PublicImage | null {
  if (!media || media.state !== "READY" || !media.width || !media.height) return null;
  const variants = readVariants(media.variants);
  const srcSet = (format: VariantFormat) =>
    Object.entries(variants[format] ?? {})
      .map(([w, path]) => `${publicUrl(path)} ${w}w`)
      .join(", ");
  const src = variantUrl(variants, "webp", 1280);
  if (!src) return null;
  return {
    avifSrcSet: srcSet("avif"),
    webpSrcSet: srcSet("webp"),
    src,
    width: media.width,
    height: media.height,
    alt: media.alt ?? "",
    caption: media.caption ?? null,
    blurData: media.blurData,
  };
}

/** What the public site needs to play one video. */
export type PublicVideo = {
  src: string;
  type: string;
  width: number | null;
  height: number | null;
  /** Describes the clip for people who can't see it. */
  alt: string;
  caption: string | null;
};

/** The columns another module's repository selects on a Media relation, for `toPublicVideo()`. */
export const publicVideoSelect = {
  kind: true,
  state: true,
  key: true,
  mimeType: true,
  width: true,
  height: true,
  alt: true,
  caption: true,
} as const;

/** A READY video as a public URL, or null if it can't be shown. */
export function toPublicVideo(
  media: {
    kind: string;
    state: string;
    key: string;
    mimeType: string;
    width: number | null;
    height: number | null;
    alt: string | null;
    caption: string | null;
  } | null,
): PublicVideo | null {
  if (!media || media.kind !== "VIDEO" || media.state !== "READY") return null;
  return {
    src: publicUrl(media.key),
    type: media.mimeType,
    width: media.width,
    height: media.height,
    alt: media.alt ?? "",
    caption: media.caption,
  };
}

/** One vault image ready for the public site, or null if it's gone or not READY. Callers cache. */
export async function getPublicImage(id: string) {
  return toPublicImage(await repo.findPublicImage(id));
}

/**
 * True if `id` is in the vault (and, given `kind`, is a READY image or video). Used to check
 * a picked cover, diagram, screenshot or video still exists.
 */
export function mediaExists(id: string, kind?: "IMAGE" | "VIDEO") {
  return repo.exists(id, kind);
}

// ── Admin reads ──────────────────────────────────────────────

/** The vault grid, newest first. Videos carry their file's URL instead of a thumbnail. */
export async function listMedia() {
  await requireAdmin();
  return (await repo.findAll()).map(({ variants, key, ...r }) => ({
    ...r,
    thumbUrl: r.kind === "IMAGE" ? variantUrl(readVariants(variants), "webp", 640) : null,
    videoUrl: r.kind === "VIDEO" && r.state === "READY" ? publicUrl(key) : null,
  }));
}

/** One image with its preview, every public file and where it's used. Throws NotFoundError. */
export async function getMedia(id: string) {
  await requireAdmin();
  const row = await repo.findByIdWithUsage(id);
  if (!row) throw new NotFoundError(RESOURCE);
  const variants = readVariants(row.variants);
  const isVideo = row.kind === "VIDEO";
  return {
    ...row,
    previewUrl: isVideo ? null : variantUrl(variants, "webp", 1280),
    videoUrl: isVideo && row.state === "READY" ? publicUrl(row.key) : null,
    files: Object.entries(variants).flatMap(([format, byWidth]) =>
      Object.entries(byWidth ?? {}).map(([width, path]) => ({
        format,
        width: Number(width),
        url: publicUrl(path),
      })),
    ),
  };
}

/** A choice in a media picker. Images have a thumbnail; videos have their file's URL. */
export type MediaOption = {
  id: string;
  filename: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  thumbUrl: string | null;
  videoUrl?: string;
};

/** The image choices for a media picker (cover, diagram, screenshots), newest first. */
export async function listMediaOptions(): Promise<MediaOption[]> {
  await requireAdmin();
  return (await repo.findReadyImages()).map(({ variants, ...r }) => ({
    ...r,
    thumbUrl: variantUrl(readVariants(variants), "webp", 640),
  }));
}

/** The video choices for a media picker (a quest's video), newest first. */
export async function listVideoOptions(): Promise<MediaOption[]> {
  await requireAdmin();
  return (await repo.findReadyVideos()).map(({ key, ...r }) => ({
    ...r,
    thumbUrl: null,
    videoUrl: publicUrl(key),
  }));
}

// ── Writes ───────────────────────────────────────────────────

const EXT: Record<ProcessedImage["format"], string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  avif: "avif",
};

/**
 * Stores a new image. Throws ValidationError (not a readable image) or
 * UnavailableError (storage failed; anything already written is removed again).
 */
export async function uploadImage(
  file: { name: string; size: number; bytes: Buffer },
  details: MediaDetails,
) {
  let image: ProcessedImage;
  try {
    image = await processImage(file.bytes);
  } catch (err) {
    throw new ValidationError({
      file:
        err instanceof ImageTooLargeError
          ? `That image is too large. Keep it under ${MAX_SIDE.toLocaleString("en")} px on each side and ${MAX_PIXELS / 1_000_000} megapixels.`
          : "That file couldn't be read as a JPEG, PNG, WebP or AVIF image.",
    });
  }

  const id = randomUUID();
  const key = `${id}/original.${EXT[image.format]}`;
  const variants: VariantMap = {};
  const publicPaths: string[] = [];
  for (const v of image.variants) {
    const path = `${id}/${v.width}.${v.format}`;
    (variants[v.format] ??= {})[v.width] = path;
    publicPaths.push(path);
  }

  try {
    await Promise.all([
      putObject(buckets.originals, key, file.bytes, `image/${image.format}`),
      ...image.variants.map((v) =>
        putObject(buckets.public, `${id}/${v.width}.${v.format}`, v.data, `image/${v.format}`),
      ),
    ]);
  } catch (err) {
    console.error("Media upload failed", err);
    await Promise.allSettled([
      removeObjects(buckets.originals, [key]),
      removeObjects(buckets.public, publicPaths),
    ]);
    throw new UnavailableError("The image couldn't be stored. Try again in a moment.");
  }

  await repo.create({
    id,
    kind: "IMAGE",
    state: "READY",
    key,
    filename: file.name.slice(0, 200) || `image.${EXT[image.format]}`,
    mimeType: `image/${image.format}`,
    bytes: file.size,
    width: image.width,
    height: image.height,
    blurData: image.blurData,
    variants,
    ...details,
  });
  invalidateImages();
  return { id };
}

// ── Videos ───────────────────────────────────────────────────

const VIDEO_EXT: Record<(typeof VIDEO_TYPES)[number], string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
};

/**
 * Step 1 of a video upload: saves an UPLOADING row and returns a one-time URL the browser
 * PUTs the file to. Videos aren't re-encoded, so the file the Keeper uploads is the one
 * served (screen recordings carry no location data; phone videos might).
 * Throws UnavailableError.
 */
export async function startVideoUpload(file: {
  filename: string;
  type: (typeof VIDEO_TYPES)[number];
  size: number;
  alt: string | null;
}) {
  const id = randomUUID();
  const key = `videos/${id}.${VIDEO_EXT[file.type]}`;
  await repo.create({
    id,
    kind: "VIDEO",
    state: "UPLOADING",
    key,
    filename: file.filename.slice(0, 200),
    mimeType: file.type,
    bytes: file.size,
    alt: file.alt,
  });
  try {
    return { id, uploadUrl: await createSignedUploadUrl(buckets.public, key) };
  } catch (err) {
    console.error("Video upload URL failed", err);
    await repo.remove(id);
    throw new UnavailableError("The upload couldn't start. Try again in a moment.");
  }
}

/**
 * Step 2: after the browser's PUT, checks the stored file really is a video under the size
 * cap, then marks it READY. A bad file is deleted with its row. Throws NotFoundError,
 * ValidationError or UnavailableError.
 */
export async function finishVideoUpload(
  id: string,
  size: { width: number | null; height: number | null },
) {
  const row = await repo.findFiles(id);
  if (!row || row.kind !== "VIDEO") throw new NotFoundError("Video");
  if (row.state === "READY") return { id };

  let stored: Awaited<ReturnType<typeof readObjectHead>>;
  try {
    stored = await readObjectHead(buckets.public, row.key);
  } catch (err) {
    console.error("Video check failed", err);
    throw new UnavailableError("The upload couldn't be checked. Try again in a moment.");
  }

  const problem = !stored
    ? "The video didn't arrive. Try uploading it again."
    : !sniffVideo(stored.head)
      ? "That file isn't an MP4 or WebM video."
      : stored.size === null || stored.size > VIDEO_MAX_BYTES
        ? `Keep videos under ${VIDEO_MAX_BYTES / 1024 / 1024} MB.`
        : null;
  if (problem || !stored?.size) {
    await deleteMedia(id).catch((err) => console.error("Video cleanup failed", err));
    throw new ValidationError({ file: problem ?? "The video didn't arrive." });
  }

  if (!(await repo.markVideoReady(id, { bytes: stored.size, ...size }))) {
    throw new NotFoundError("Video");
  }
  invalidateImages();
  return { id };
}

/** Alt text and caption. Throws NotFoundError. */
export async function updateMediaDetails(id: string, details: MediaDetails) {
  if (!(await repo.updateDetails(id, details))) throw new NotFoundError(RESOURCE);
  invalidateImages();
}

/** Removes the files from Storage, then the row. Idempotent. Throws UnavailableError. */
export async function deleteMedia(id: string) {
  const row = await repo.findFiles(id);
  if (!row) return;
  // A video is one file, in the public bucket. An image is a private original plus public copies.
  const variants = readVariants(row.variants);
  const publicPaths =
    row.kind === "VIDEO"
      ? [row.key]
      : Object.values(variants).flatMap((byWidth) => Object.values(byWidth ?? {}));
  try {
    await Promise.all([
      row.kind === "VIDEO" ? null : removeObjects(buckets.originals, [row.key]),
      removeObjects(buckets.public, publicPaths),
    ]);
  } catch (err) {
    console.error("Media delete failed", err);
    throw new UnavailableError("The files couldn't be deleted. Try again in a moment.");
  }
  await repo.remove(id);
  invalidateImages();
}

// ── Documents (the CV PDF) ───────────────────────────────────

/**
 * Stores a public document in the public bucket under a fresh path (never reused, so it
 * can be cached for a year) and returns that path. Throws UnavailableError on failure.
 */
export async function storeDocument(bytes: Buffer, contentType: "application/pdf") {
  const path = `documents/${randomUUID()}.pdf`;
  try {
    await putObject(buckets.public, path, bytes, contentType);
  } catch (err) {
    console.error("Document upload failed.", err);
    throw new UnavailableError("The file couldn't be stored. Try again in a moment.");
  }
  return path;
}

/** Deletes a stored document. Failures are logged, not thrown: an orphan file is harmless. */
export async function removeDocument(path: string) {
  try {
    await removeObjects(buckets.public, [path]);
  } catch (err) {
    console.error("Document delete failed.", err);
  }
}

/** Public address of a stored document; `downloadAs` makes browsers save it under that name. */
export function documentUrl(path: string, downloadAs?: string) {
  const url = publicUrl(path);
  return downloadAs ? `${url}?download=${encodeURIComponent(downloadAs)}` : url;
}
