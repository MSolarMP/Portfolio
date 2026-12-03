import { created, route } from "@/lib/http/route";
import { readJson } from "@/lib/http/body";
import { clientIp } from "@/lib/ratelimit";
import { receiveRaven } from "@/modules/messages";
import { ravenSchema } from "@/modules/messages/messages.schema";

/**
 * REST controller for outside clients; the site's own form uses `sendRavenAction`.
 *
 * POST /api/v1/messages   send a contact message ("raven")
 *   body: { name, email, company?, purpose, body }   (purpose: role | freelance | collaboration | hello)
 *   header: x-captcha-response: <Cloudflare Turnstile token>  (required once Turnstile is on)
 *   → 201 { data: { received: true } }
 *   → 403 bot_check_failed · 422 validation_failed · 429 rate_limited (+ Retry-After)
 */
export const POST = route("public", async (req) => {
  const input = await readJson(req, ravenSchema);
  const result = await receiveRaven(input, {
    ip: clientIp(req.headers),
    captcha: req.headers.get("x-captcha-response"),
  });
  return created(result, "/api/v1/messages");
});
