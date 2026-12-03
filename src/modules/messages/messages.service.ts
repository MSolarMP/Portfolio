import "server-only";
import { adminEmails, requireAdmin } from "@/modules/auth";
import { ravenEmail, sendEmail } from "@/lib/email";
import { events, inngest } from "@/lib/inngest";
import { HumanCheckError, NotFoundError, RateLimitedError } from "@/lib/errors";
import { allow, limits, retryMessage } from "@/lib/ratelimit";
import { turnstileConfigured, verifyTurnstile } from "@/lib/turnstile";
import * as repo from "./messages.repository";
import { purposeLabel, type RavenInput } from "./messages.schema";

/**
 * The Ravens inbox: messages sent through the contact form. Reading is for the Keeper
 * only, so nothing here is cached. (SMS alerts and the delivery log come in Phase 3.)
 */

export type { MessageView } from "./messages.repository";

const INBOX_LIMIT = 200;

export async function listMessages(view: repo.MessageView) {
  await requireAdmin();
  return repo.findByView(view, INBOX_LIMIT);
}

/** Counts for the Inbox / Unread / Archived tabs. */
export async function countMessages() {
  await requireAdmin();
  return repo.counts();
}

/** Throws NotFoundError. */
export async function getMessage(id: string) {
  await requireAdmin();
  const row = await repo.findById(id);
  if (!row) throw new NotFoundError("Message");
  return row;
}

export function setMessageRead(id: string, read: boolean) {
  return repo.setReadAt(id, read ? new Date() : null);
}

export function setMessageArchived(id: string, archived: boolean) {
  return repo.setArchivedAt(id, archived ? new Date() : null);
}

export function deleteMessage(id: string) {
  return repo.remove(id);
}

// ── Receiving (public: the contact form and POST /api/v1/messages) ──

type Sender = { ip: string; captcha: string | null };

let warnedNoTurnstile = false;

/**
 * Takes in a raven: rate limit per IP → bot check → save → queue the Keeper's alerts.
 * Throws RateLimitedError or HumanCheckError. A failed alert doesn't fail the message:
 * it's already in the Archive inbox, and the error is logged.
 *
 * A filled-in honeypot (`website`) is treated as success without saving anything,
 * so bots get no signal to adapt to.
 */
export async function receiveRaven(input: RavenInput, { ip, captcha }: Sender) {
  const limit = await allow(limits.raven, ip);
  if (!limit.ok) {
    throw new RateLimitedError(
      `That's a lot of ravens from one place. ${retryMessage(limit.retryAfterSeconds)}`,
      limit.retryAfterSeconds,
    );
  }

  if (turnstileConfigured()) {
    if (!(await verifyTurnstile(captcha, ip))) throw new HumanCheckError();
  } else if (process.env.NODE_ENV === "production" && !warnedNoTurnstile) {
    warnedNoTurnstile = true;
    console.error("Contact form has no bot check: set the two Turnstile keys.");
  }

  if (input.website) return { received: true as const };

  const raven = {
    name: input.name,
    email: input.email,
    company: input.company,
    purpose: purposeLabel(input.purpose),
    body: input.body,
  };
  const { id } = await repo.create(raven);

  // Alerts run as background jobs (email + throttled SMS, with retries and a delivery log).
  // If the queue can't be reached, email the Keeper directly so a message is never missed.
  try {
    await inngest.send({ name: events.ravenReceived, data: { messageId: id } });
  } catch (err) {
    console.error("Couldn't queue the raven alerts; emailing directly.", err);
    const [keeper] = adminEmails;
    if (keeper) {
      const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
      try {
        await sendEmail({
          to: keeper,
          ...ravenEmail({ ...raven }, `${site}/admin/messages/${id}`),
        });
      } catch (mailErr) {
        console.error("Raven saved, but the fallback email failed too.", mailErr);
      }
    }
  }
  return { received: true as const };
}

/**
 * For the alert jobs: the message's details, or null if it was deleted meanwhile.
 * Not guarded by requireAdmin: background jobs have no session, and the result only
 * ever goes to the Keeper's own inbox and phone.
 */
export function messageForAlert(id: string) {
  return repo.findForAlert(id);
}
