"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { type ActionState, fromServiceError, invalid, success } from "@/lib/action-state";
import { HumanCheckError, RateLimitedError, UnavailableError, ValidationError } from "@/lib/errors";
import { allow, clientIp, limits, retryMessage } from "@/lib/ratelimit";
import { requireAdmin } from "@/modules/auth";
import { cvFileError, settingsUpdateSchema } from "./settings.schema";
import * as service from "./settings.service";

/** Controllers for the Settings page. */

const PAGE = "/admin/settings";

export async function saveSettingsAction(input: unknown): Promise<ActionState> {
  await requireAdmin(PAGE);
  const parsed = settingsUpdateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await service.saveSettings(parsed.data);
  } catch (err) {
    return fromServiceError(err);
  }
  return success("Settings saved.");
}

/** CV upload form (FormData, because it carries the file). Replaces any previous CV. */
export async function uploadCvAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireAdmin(PAGE);

  const limit = await allow(limits.upload, user.id);
  if (!limit.ok) {
    return {
      status: "error",
      message: `That's a lot of uploads in one hour. ${retryMessage(limit.retryAfterSeconds)}`,
    };
  }

  const file = formData.get("file");
  const fileError = cvFileError(file);
  if (fileError || !(file instanceof File)) {
    return { status: "error", message: fileError ?? "", fieldErrors: { file: fileError ?? "" } };
  }
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    await service.uploadCv({ name: file.name, size: file.size, bytes });
  } catch (err) {
    return fromServiceError(err);
  }
  refresh();
  return success("CV uploaded. The download button is live.");
}

export async function removeCvAction(): Promise<ActionState> {
  await requireAdmin(PAGE);
  await service.removeCv();
  refresh();
  return success("CV removed.");
}

export type PhoneResult = { ok: true; phone: string } | { ok: false; message: string };

/**
 * PUBLIC: "Reveal my number" on the Contact page. Anyone may call it (listed in the
 * access test's PUBLIC_ACTIONS); the service's rate limit and bot check guard it.
 */
export async function revealPhoneAction(captcha: unknown): Promise<PhoneResult> {
  try {
    const phone = await service.revealPhone({
      ip: clientIp(await headers()),
      captcha: typeof captcha === "string" ? captcha : null,
    });
    return { ok: true, phone };
  } catch (err) {
    if (
      err instanceof RateLimitedError ||
      err instanceof HumanCheckError ||
      err instanceof UnavailableError ||
      err instanceof ValidationError
    ) {
      return { ok: false, message: err.message };
    }
    throw err;
  }
}
