"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, fromServiceError, invalid, success } from "@/lib/action-state";
import { allow, limits, retryMessage } from "@/lib/ratelimit";
import { idArg } from "@/lib/validation/fields";
import { requireAdmin } from "@/modules/auth";
import {
  imageFileError,
  mediaDetailsSchema,
  videoFinishSchema,
  videoUploadSchema,
} from "./media.schema";
import * as service from "./media.service";

/** Controllers for the Media vault forms. Rules and storage live in the service. */

const VAULT = "/admin/media";

/** Upload form (FormData, because it carries the file). On success, opens the new image. */
export async function uploadMediaAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { user } = await requireAdmin(VAULT);

  const limit = await allow(limits.upload, user.id);
  if (!limit.ok) {
    return {
      status: "error",
      message: `That's a lot of uploads in one hour. ${retryMessage(limit.retryAfterSeconds)}`,
    };
  }

  const file = formData.get("file");
  const fileError = imageFileError(file);
  if (fileError || !(file instanceof File)) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: { file: fileError ?? "" },
    };
  }
  const details = mediaDetailsSchema.safeParse({
    alt: formData.get("alt") ?? "",
    caption: formData.get("caption") ?? "",
  });
  if (!details.success) return invalid(details.error);

  let id: string;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    ({ id } = await service.uploadImage({ name: file.name, size: file.size, bytes }, details.data));
  } catch (err) {
    return fromServiceError(err);
  }
  redirect(`${VAULT}/${id}?created=1`);
}

/**
 * Video upload, step 1: checks type and size, saves an UPLOADING row and returns a one-time
 * URL for the browser to PUT the file to (straight to Storage, past Vercel's 4.5 MB cap).
 */
export async function startVideoUploadAction(
  input: unknown,
): Promise<{ status: "ready"; id: string; uploadUrl: string } | ActionState> {
  const { user } = await requireAdmin(VAULT);

  const limit = await allow(limits.upload, user.id);
  if (!limit.ok) {
    return {
      status: "error",
      message: `That's a lot of uploads in one hour. ${retryMessage(limit.retryAfterSeconds)}`,
    };
  }

  const parsed = videoUploadSchema.safeParse(input);
  if (!parsed.success) {
    // The form has one file input: problems with its name, type or size all show there.
    const state = invalid(parsed.error);
    if (state.status !== "error") return state;
    const { alt, filename, type, size } = state.fieldErrors ?? {};
    const file = type ?? size ?? filename;
    return { ...state, fieldErrors: { ...(file && { file }), ...(alt && { alt }) } };
  }
  try {
    return { status: "ready", ...(await service.startVideoUpload(parsed.data)) };
  } catch (err) {
    return fromServiceError(err);
  }
}

/** Video upload, step 2: the server checks the stored file and marks it READY, then opens it. */
export async function finishVideoUploadAction(
  rawId: unknown,
  input: unknown,
): Promise<ActionState> {
  await requireAdmin(VAULT);
  const id = idArg.parse(rawId);
  const parsed = videoFinishSchema.safeParse(input);
  const size = parsed.success ? parsed.data : { width: null, height: null };
  try {
    await service.finishVideoUpload(id, size);
  } catch (err) {
    return fromServiceError(err);
  }
  redirect(`${VAULT}/${id}?created=1`);
}

export async function updateMediaAction(rawId: unknown, input: unknown): Promise<ActionState> {
  await requireAdmin(VAULT);
  const id = idArg.parse(rawId);
  const parsed = mediaDetailsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await service.updateMediaDetails(id, parsed.data);
    refresh();
    return success("Saved.");
  } catch (err) {
    return fromServiceError(err);
  }
}

export async function deleteMediaAction(rawId: unknown): Promise<ActionState> {
  await requireAdmin(VAULT);
  const id = idArg.parse(rawId);
  try {
    await service.deleteMedia(id);
  } catch (err) {
    return fromServiceError(err);
  }
  redirect(VAULT);
}
