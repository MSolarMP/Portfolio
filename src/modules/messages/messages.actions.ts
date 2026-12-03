"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionState, fromServiceError, invalid, success } from "@/lib/action-state";
import { clientIp } from "@/lib/ratelimit";
import { idArg } from "@/lib/validation/fields";
import { requireAdmin } from "@/modules/auth";
import { ravenSchema } from "./messages.schema";
import * as service from "./messages.service";

/** Controllers for the Ravens inbox buttons and the public contact form. No cache tags: messages are never shown publicly. */

const INBOX = "/admin/messages";

// Arguments to server actions arrive from the browser, so they're checked like form input.
const flag = z.boolean();

export async function setMessageReadAction(id: unknown, read: unknown): Promise<ActionState> {
  await requireAdmin(INBOX);
  const isRead = flag.parse(read);
  await service.setMessageRead(idArg.parse(id), isRead);
  refresh();
  return success(isRead ? "Marked as read." : "Marked as unread.");
}

export async function setMessageArchivedAction(
  id: unknown,
  archived: unknown,
): Promise<ActionState> {
  await requireAdmin(INBOX);
  const isArchived = flag.parse(archived);
  await service.setMessageArchived(idArg.parse(id), isArchived);
  refresh();
  return success(isArchived ? "Archived." : "Moved back to the inbox.");
}

export async function deleteMessageAction(id: unknown): Promise<ActionState> {
  await requireAdmin(INBOX);
  await service.deleteMessage(idArg.parse(id));
  redirect(INBOX);
}

/**
 * PUBLIC: the Send a Raven form. Anyone may call it (it's listed in the access test's
 * PUBLIC_ACTIONS); the rate limit and the bot check in the service are its guards.
 */
export async function sendRavenAction(input: unknown, captcha: unknown): Promise<ActionState> {
  const parsed = ravenSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await service.receiveRaven(parsed.data, {
      ip: clientIp(await headers()),
      captcha: typeof captcha === "string" ? captcha : null,
    });
  } catch (err) {
    return fromServiceError(err);
  }
  return success("Your raven is away.");
}
