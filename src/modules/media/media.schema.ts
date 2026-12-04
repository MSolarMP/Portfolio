import { z } from "zod";
import { optionalText } from "@/lib/validation/fields";

/** Image types the vault accepts. The server also checks the file really is one of these. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;

/** Why `file` can't be uploaded, or null if it looks fine. Size is capped by the platform, not here. */
export function imageFileError(file: unknown): string | null {
  if (!(file instanceof File) || file.size === 0) return "Choose an image to upload.";
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return "Use a JPEG, PNG, WebP or AVIF image.";
  }
  return null;
}

/** Video types the vault accepts: what browsers play everywhere. */
export const VIDEO_TYPES = ["video/mp4", "video/webm"] as const;

/**
 * Videos are short screen recordings. 25 MB keeps a clip of a minute or two at 1080p,
 * and ~40 of them inside Supabase's free 1 GB.
 */
export const VIDEO_MAX_BYTES = 25 * 1024 * 1024;

/** Why `file` can't be uploaded as a video, or null if it looks fine. Shared by the form and server. */
export function videoFileError(file: { type: string; size: number } | null): string | null {
  if (!file || file.size === 0) return "Choose a video to upload.";
  if (!(VIDEO_TYPES as readonly string[]).includes(file.type)) return "Use an MP4 or WebM video.";
  if (file.size > VIDEO_MAX_BYTES) {
    return `Keep videos under ${VIDEO_MAX_BYTES / 1024 / 1024} MB. Trim it or export at a lower quality.`;
  }
  return null;
}

/** Step 1 of a video upload: what the browser is about to send. */
export const videoUploadSchema = z.strictObject({
  filename: z.string().trim().min(1).max(200),
  type: z.enum(VIDEO_TYPES, "Use an MP4 or WebM video."),
  size: z
    .number()
    .int()
    .positive("Choose a video to upload.")
    .max(VIDEO_MAX_BYTES, `Keep videos under ${VIDEO_MAX_BYTES / 1024 / 1024} MB.`),
  alt: optionalText(200),
});

/** Step 2: the size the browser read from the video, for its aspect ratio. Optional. */
export const videoFinishSchema = z.strictObject({
  width: z.number().int().min(1).max(10_000).nullable(),
  height: z.number().int().min(1).max(10_000).nullable(),
});

/** The words around an image. Alt text describes it for people who can't see it. */
export const mediaDetailsSchema = z.strictObject({
  alt: optionalText(200),
  caption: optionalText(300),
});

export type MediaDetails = z.output<typeof mediaDetailsSchema>;
