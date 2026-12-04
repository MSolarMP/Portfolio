import "server-only";
import { requireAdmin } from "@/modules/auth";
import { cacheLife, cacheTag } from "next/cache";
import { invalidate } from "@/lib/cache";
import { tags } from "@/lib/cache-tags";
import { HumanCheckError, RateLimitedError, UnavailableError, ValidationError } from "@/lib/errors";
import { allow, limits, retryMessage } from "@/lib/ratelimit";
import { turnstileConfigured, verifyTurnstile } from "@/lib/turnstile";
import {
  documentUrl,
  getPublicImage,
  mediaExists,
  removeDocument,
  storeDocument,
} from "@/modules/media";
import * as repo from "./settings.repository";
import {
  CV_KEY,
  readCv,
  readSettings,
  SETTING_DEFAULTS,
  type PublicSettings,
  type Settings,
} from "./settings.schema";

/** Site-wide settings: availability, links, contact details and the CV file. */

/** Admin: the current settings, typed, with defaults for anything not saved yet. */
async function readAll() {
  return readSettings(await repo.findByKeys(Object.keys(SETTING_DEFAULTS)));
}

/** Keeper only (admin settings form). Includes the private phone number. */
export async function getSettings() {
  await requireAdmin();
  return readAll();
}

/** Public: the settings pages may show, cached until they're saved. Never the phone number. */
export async function getPublicSettings(): Promise<PublicSettings> {
  "use cache";
  cacheLife("max");
  cacheTag(tags.settings);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropping the private field
  const { phone, ...rest } = await readAll();
  return rest;
}

/** Saves the given settings (others keep their value) and refreshes the pages that show them. */
export async function saveSettings(values: Partial<Settings>) {
  if (values.portraitId && !(await mediaExists(values.portraitId))) {
    throw new ValidationError({
      portraitId: "That image is no longer in the vault. Pick another.",
    });
  }
  await repo.upsertMany(values);
  invalidate(tags.settings);
}

/**
 * Public: the home page portrait, or null (the page then shows the wax seal). Tagged
 * `media` too, so editing the image's alt text or deleting it updates the page.
 */
export async function getPortrait() {
  "use cache";
  cacheLife("max");
  cacheTag(tags.settings, tags.media);
  const { portraitId } = await readAll();
  return portraitId ? getPublicImage(portraitId) : null;
}

/** Public: whether the Contact page should offer "Reveal my number" (never the number itself). */
export async function hasPhone() {
  "use cache";
  cacheLife("max");
  cacheTag(tags.settings);
  return Boolean((await readAll()).phone);
}

/**
 * The phone number, for a visitor who passes the bot check. Rate limited per IP; the
 * number is never cached or put in a page. Without Turnstile set up this is off in
 * production (there would be nothing stopping scrapers). Throws RateLimitedError,
 * HumanCheckError, UnavailableError (off) or ValidationError (no number set).
 */
export async function revealPhone({ ip, captcha }: { ip: string; captcha: string | null }) {
  const limit = await allow(limits.phone, ip);
  if (!limit.ok) {
    throw new RateLimitedError(
      `Too many requests for the number. ${retryMessage(limit.retryAfterSeconds)}`,
      limit.retryAfterSeconds,
    );
  }
  if (turnstileConfigured()) {
    if (!(await verifyTurnstile(captcha, ip))) throw new HumanCheckError();
  } else if (process.env.NODE_ENV === "production") {
    throw new UnavailableError("The number isn't available right now. Send a raven instead.");
  }
  const { phone } = await readAll();
  if (!phone) throw new ValidationError({}, "No phone number is listed.");
  return phone;
}

// ── CV file ──────────────────────────────────────────────────

async function readCvRecord() {
  const [row] = await repo.findByKeys([CV_KEY]);
  return row ? readCv(row.value) : null;
}

/** Public: the CV download link and its size, or null when no CV is uploaded. */
export async function getCvDownload() {
  "use cache";
  cacheLife("max");
  cacheTag(tags.settings);
  const cv = await readCvRecord();
  if (!cv) return null;
  return { url: documentUrl(cv.path, cv.name), size: cv.size, uploadedAt: cv.uploadedAt };
}

/** Keeper only: the stored CV record, for the settings page. */
export async function getCvFile() {
  await requireAdmin();
  return readCvRecord();
}

/** A real PDF starts with "%PDF-", whatever its name or the browser says. */
function isPdf(bytes: Buffer) {
  return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
}

/** "My CV (final).pdf" → "My-CV-final.pdf": a safe name for the download. */
function downloadName(name: string) {
  const base = name
    .replace(/\.pdf$/i, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "CV"}.pdf`;
}

/**
 * Replaces the CV: stores the new PDF, points the setting at it, then deletes the old
 * file. Throws ValidationError (not a PDF) or UnavailableError (storage failed).
 */
export async function uploadCv(file: { name: string; size: number; bytes: Buffer }) {
  if (!isPdf(file.bytes)) {
    throw new ValidationError({ file: "That file isn't a PDF." });
  }
  const previous = await readCvRecord();
  const path = await storeDocument(file.bytes, "application/pdf");
  await repo.upsertMany({
    [CV_KEY]: {
      path,
      name: downloadName(file.name),
      size: file.size,
      uploadedAt: new Date().toISOString(),
    },
  });
  invalidate(tags.settings);
  if (previous) await removeDocument(previous.path);
}

/** Removes the CV: the download button disappears from the site. Idempotent. */
export async function removeCv() {
  const previous = await readCvRecord();
  await repo.upsertMany({ [CV_KEY]: null });
  invalidate(tags.settings);
  if (previous) await removeDocument(previous.path);
}
