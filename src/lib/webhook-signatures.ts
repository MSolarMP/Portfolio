import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Webhook signature checks, done by hand (no SDKs). Both providers sign the raw request
 * body with HMAC-SHA256 and a timestamp; anything older than the tolerance is refused so
 * a captured request can't be replayed later.
 */

export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

function fresh(timestampSeconds: string | null, now: number) {
  const ts = Number(timestampSeconds);
  return Number.isFinite(ts) && Math.abs(now / 1000 - ts) <= WEBHOOK_TOLERANCE_SECONDS;
}

function sameBytes(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Resend (signed by Svix): `svix-signature` holds space-separated `v1,<base64>` entries,
 * each an HMAC-SHA256 of `${svix-id}.${svix-timestamp}.${body}` keyed with the base64
 * part of the `whsec_…` secret. Any matching v1 entry passes.
 */
export function verifySvix(
  secret: string | undefined,
  headers: Headers,
  rawBody: string,
  now = Date.now(),
): boolean {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signatures = headers.get("svix-signature");
  if (!secret?.startsWith("whsec_") || !id || !timestamp || !signatures) return false;
  if (!fresh(timestamp, now)) return false;

  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
  return signatures.split(" ").some((entry) => {
    const [version, sig] = entry.split(",", 2);
    return version === "v1" && !!sig && sameBytes(Buffer.from(sig, "base64"), expected);
  });
}

/**
 * SMSPortal: `SmsWebhookEngine-Signature: v1,hmac_sha256=<HEX>` over
 * `v1:{timestamp}|{METHOD}|{full url}|{raw body}`, keyed with the base64-decoded secret.
 */
export function verifySmsPortal(
  secret: string | undefined,
  request: { method: string; url: string; headers: Headers },
  rawBody: string,
  now = Date.now(),
): boolean {
  const header = request.headers.get("smswebhookengine-signature");
  const timestamp = request.headers.get("smswebhookengine-timestamp");
  if (!secret || !header || !timestamp || !fresh(timestamp, now)) return false;

  const match = /^v1,hmac_sha256=([0-9a-f]+)$/i.exec(header.trim());
  if (!match) return false;
  const canonical = `v1:${timestamp}|${request.method.toUpperCase()}|${request.url}|${rawBody}`;
  const expected = createHmac("sha256", Buffer.from(secret, "base64")).update(canonical).digest();
  return sameBytes(Buffer.from(match[1], "hex"), expected);
}
