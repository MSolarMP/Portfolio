import "server-only";
import { magicLinkEmail, sendEmail } from "@/lib/email";
import { allow, limits } from "@/lib/ratelimit";

type Deps = {
  isKeeper: (email: string) => boolean;
  limiter?: Parameters<typeof allow>[0];
  send?: typeof sendEmail;
};

/**
 * Sends the sign-in link, if it should be sent. Runs after the response has gone out
 * (see `sendMagicLink` in auth.ts), so the form answers in the same time whether or not
 * the address is the Keeper's, and never reports what happened here. Never throws.
 *
 * - Strangers get nothing: the form can't be used to find the admin email or to spam
 *   other people's inboxes through Resend.
 * - The Keeper's address has a loose hourly cap, skipped silently when used up.
 */
export async function deliverMagicLink(
  email: string,
  url: string,
  { isKeeper, limiter = limits.signInEmail, send = sendEmail }: Deps,
) {
  if (!isKeeper(email)) return;
  const limit = await allow(limiter, email);
  if (!limit.ok) {
    console.warn("Sign-in link not sent: the hourly limit for this address is used up.");
    return;
  }
  try {
    await send({ to: email, ...magicLinkEmail(url) });
  } catch (err) {
    console.error("Sign-in link email failed.", err);
  }
}
