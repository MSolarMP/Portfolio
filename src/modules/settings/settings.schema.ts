import { z } from "zod";
import { optionalHttpsUrl, optionalText } from "@/lib/validation/fields";

/**
 * Site-wide settings. Each one is a row in `SiteSetting` (key → JSON value),
 * so adding a setting needs no migration: add it here and to the form.
 */
const PHONE = /^\+?[0-9][0-9 ()-]{6,22}$/;

export const settingsSchema = z.strictObject({
  /** Shows the "open to work" banner on the site. */
  openToWork: z.boolean(),
  /** What kind of work, e.g. "Full-time · remote or Gqeberha". */
  roleType: optionalText(80),
  /** The home page portrait: a Media id from the vault (null shows the wax seal instead). */
  portraitId: optionalText(40),
  githubUrl: optionalHttpsUrl(
    /^https:\/\/(www\.)?github\.com\/[A-Za-z0-9-]+\/?$/i,
    "Use your GitHub profile address (https://github.com/…).",
  ),
  /** This site's public repository, linked from the Architecture page. */
  sourceUrl: optionalHttpsUrl(
    /^https:\/\/(www\.)?github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/?$/i,
    "Use the repository address (https://github.com/<user>/<repo>).",
  ),
  linkedinUrl: optionalHttpsUrl(
    /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[^\s/?#]+\/?$/i,
    "Use your LinkedIn profile address (https://www.linkedin.com/in/…).",
  ),
  /** Public address shown on the Contact page, e.g. hello@mattcreates.co.za. */
  contactEmail: optionalText(120).refine(
    (v) => v === null || z.email().safeParse(v).success,
    "Use a valid email address.",
  ),
  /**
   * PRIVATE. Only ever sent to a visitor who passes the Turnstile check on the Contact
   * page; never part of the public settings or the page HTML.
   */
  phone: optionalText(24).refine(
    (v) => v === null || PHONE.test(v),
    "Use digits, spaces and an optional leading + (e.g. +27 82 123 4567).",
  ),
});

/** Settings that are safe to put in public pages (everything except the phone number). */
export type PublicSettings = Omit<Settings, "phone">;

export type Settings = z.infer<typeof settingsSchema>;

/** Saving some or all settings; keys left out keep their current value. */
export const settingsUpdateSchema = settingsSchema.partial();
type SettingKey = keyof Settings;

export const SETTING_DEFAULTS: Settings = {
  openToWork: false,
  roleType: null,
  portraitId: null,
  githubUrl: null,
  sourceUrl: null,
  linkedinUrl: null,
  contactEmail: null,
  phone: null,
};

// What a stored value must look like to be trusted when read back.
const stored = z
  .object({
    openToWork: z.boolean(),
    roleType: z.string().nullable(),
    portraitId: z.string().nullable(),
    githubUrl: z.string().nullable(),
    sourceUrl: z.string().nullable(),
    linkedinUrl: z.string().nullable(),
    contactEmail: z.string().nullable(),
    phone: z.string().nullable(),
  })
  .partial();

/**
 * Turns `SiteSetting` rows into typed settings. Unknown keys are ignored; a missing
 * or malformed value falls back to its default, so the site never breaks on bad data.
 */
export function readSettings(rows: { key: string; value: unknown }[]): Settings {
  const settings: Settings = { ...SETTING_DEFAULTS };
  for (const { key, value } of rows) {
    if (!(key in SETTING_DEFAULTS)) continue;
    const one = stored.safeParse({ [key]: value });
    if (one.success && one.data[key as SettingKey] !== undefined) {
      Object.assign(settings, { [key]: one.data[key as SettingKey] });
    }
  }
  return settings;
}

// ── CV file ─────────────────────────────────────────────────

/** The CV PDF behind "Download CV". Stored under the `cv` key; not part of the settings form. */
export const CV_KEY = "cv";
export const CV_MAX_BYTES = 4 * 1024 * 1024; // the server-action body limit

export type CvFile = { path: string; name: string; size: number; uploadedAt: string };

const cvStored = z.object({
  path: z.string().min(1),
  name: z.string().min(1),
  size: z.number().int().nonnegative(),
  uploadedAt: z.string(),
});

/** The stored CV record, or null if none (or it's malformed). */
export function readCv(value: unknown): CvFile | null {
  const parsed = cvStored.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Why a picked file can't be the CV, or null if it's fine. Shared by the form and the action. */
export function cvFileError(file: unknown): string | null {
  if (!(file instanceof File) || file.size === 0) return "Choose a PDF file.";
  if (file.type && file.type !== "application/pdf") return "The CV must be a PDF.";
  if (file.size > CV_MAX_BYTES) return "Keep the PDF under 4 MB.";
  return null;
}
