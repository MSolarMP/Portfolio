import "server-only";

/**
 * Cloudflare Turnstile, checked on the server. The browser widget gives the visitor a
 * one-time token; this asks Cloudflare whether it's genuine, unused and for this site.
 *
 * Sign-in uses Better Auth's captcha plugin instead; this is for our own forms
 * (Send a Raven, the phone number reveal).
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Both keys are needed: the widget can't show without the site key. */
export function turnstileConfigured() {
  return Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
}

/** Hostnames a token may have been solved on: this site's own. */
function expectedHostnames() {
  return [process.env.NEXT_PUBLIC_SITE_URL, process.env.BETTER_AUTH_URL]
    .filter((u): u is string => Boolean(u))
    .map((u) => new URL(u).hostname);
}

/**
 * True when Cloudflare confirms the token. False for a missing, reused, expired or
 * foreign token, or when Cloudflare can't be reached (fails closed). Never throws.
 */
export async function verifyTurnstile(
  token: string | null | undefined,
  ip?: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !token || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const res = await fetcher(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return false;
    const result = (await res.json()) as { success?: boolean; hostname?: string };
    if (!result.success) return false;
    const allowed = expectedHostnames();
    return allowed.length === 0 || (!!result.hostname && allowed.includes(result.hostname));
  } catch (err) {
    console.error("Turnstile check failed to run.", err);
    return false;
  }
}
