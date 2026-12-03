import "server-only";
import { requireAdmin } from "@/modules/auth";
import { ravenEmail, sendEmail } from "@/lib/email";
import { allow, limits } from "@/lib/ratelimit";
import * as repo from "./notifications.repository";
import {
  smsPortalStatus,
  smsProviderFromEnv,
  smsText,
  type SmsProvider,
} from "./notifications.sms";

/**
 * Alerts to the Keeper about new ravens, and the delivery log that tracks them.
 * Every send writes a `Notification` row first, so the log shows what was tried even when
 * a provider fails; provider webhooks then move it to DELIVERED or FAILED.
 */

export type Raven = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  purpose: string;
  body: string;
};

/** Where an Inngest run is in its retries; the last failure marks the row FAILED. */
export type Attempt = { attempt: number; maxAttempts?: number };
const isLast = ({ attempt, maxAttempts }: Attempt) =>
  maxAttempts === undefined || attempt + 1 >= maxAttempts;

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

// ── Email ────────────────────────────────────────────────────

/** Logs the alert email as QUEUED. Returns the row id (kept by the job across retries). */
export async function logRavenEmail(raven: Raven, keeper: string) {
  const { id } = await repo.create({
    channel: "EMAIL",
    template: "raven-alert",
    to: keeper,
    provider: process.env.RESEND_API_KEY ? "resend" : "console",
    messageId: raven.id,
  });
  return id;
}

/** Sends the alert email for a logged row. Throws on failure so the job retries. */
export async function sendRavenEmail(
  notificationId: string,
  raven: Raven,
  keeper: string,
  attempt: Attempt,
) {
  try {
    const { id } = await sendEmail({
      to: keeper,
      ...ravenEmail(raven, `${site()}/admin/messages/${raven.id}`),
    });
    await repo.markSent(notificationId, id);
  } catch (err) {
    await repo.markAttemptFailed(notificationId, errorText(err), isLast(attempt));
    throw err;
  }
}

// ── SMS ──────────────────────────────────────────────────────

/** "New raven: Ada (Acme) · A role on my team. Read it in the Archive." No message body: SMS is a nudge. */
export function ravenSmsText(raven: Raven) {
  const from = raven.company ? `${raven.name} (${raven.company})` : raven.name;
  return smsText(`New raven: ${from} · ${raven.purpose}. Read it in the Archive.`);
}

/**
 * Logs the SMS alert. Returns null when SMS isn't set up (no provider or ADMIN_PHONE),
 * so nothing is logged for a feature that's off.
 */
export async function logRavenSms(raven: Raven, provider = smsProviderFromEnv()) {
  const phone = process.env.ADMIN_PHONE;
  if (!provider || !phone) return null;
  const { id } = await repo.create({
    channel: "SMS",
    template: "raven-alert",
    to: phone,
    provider: provider.name,
    messageId: raven.id,
  });
  return id;
}

/**
 * Sends the logged SMS, unless the global daily cap is used up (then the row is marked
 * FAILED with the reason: SMS costs money and a flood of ravens shouldn't drain credit).
 * Throws on provider failure so the job retries.
 */
export async function sendRavenSms(
  notificationId: string,
  raven: Raven,
  attempt: Attempt,
  provider: SmsProvider | null = smsProviderFromEnv(),
) {
  const phone = process.env.ADMIN_PHONE;
  if (!provider || !phone) {
    await repo.markSkipped(notificationId, "SMS isn't configured.");
    return;
  }
  // Counted once per notification, so retries don't use up the cap.
  if (attempt.attempt === 0) {
    const cap = await allow(limits.smsDaily, "keeper");
    if (!cap.ok) {
      await repo.markSkipped(notificationId, "Daily SMS cap reached; the email alert still went.");
      return;
    }
  }
  try {
    const { providerId } = await provider.send(phone, ravenSmsText(raven), notificationId);
    await repo.markSent(notificationId, providerId);
  } catch (err) {
    await repo.markAttemptFailed(notificationId, errorText(err), isLast(attempt));
    throw err;
  }
}

// ── Delivery reports (webhooks) ──────────────────────────────

const RESEND_STATUS: Record<string, "SENT" | "DELIVERED" | "FAILED"> = {
  "email.sent": "SENT",
  "email.delivered": "DELIVERED",
  "email.bounced": "FAILED",
  "email.complained": "FAILED",
  "email.failed": "FAILED",
  "email.suppressed": "FAILED",
};

/** A verified Resend webhook. Unknown event types are ignored. Returns rows updated. */
export async function applyResendEvent(type: string, emailId: string) {
  const status = RESEND_STATUS[type];
  if (!status) return 0;
  const error = status === "FAILED" ? `Resend: ${type.replace("email.", "")}` : null;
  return repo.applyReport({ provider: "resend", providerId: emailId }, status, error);
}

/** A verified SMSPortal delivery report; `customerId` is our Notification id. */
export async function applySmsPortalReport(customerId: string, status: string) {
  const ours = smsPortalStatus(status);
  return repo.applyReport(
    { id: customerId },
    ours,
    ours === "FAILED" ? `SMSPortal: ${status.trim().toUpperCase()}` : null,
  );
}

// ── Delivery log (admin) ─────────────────────────────────────

const LOG_LIMIT = 200;

/** Keeper only: the newest alerts first. */
export async function listDeliveryLog() {
  await requireAdmin();
  return repo.findRecent(LOG_LIMIT);
}
