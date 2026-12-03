import { timingSafeEqual } from "node:crypto";
import { keepDatabaseAwake } from "@/modules/health";

/**
 * GET /api/cron/keep-alive: called daily by Vercel Cron (vercel.json). Vercel sends
 * `Authorization: Bearer <CRON_SECRET>`; anything else gets 401 and touches nothing.
 */
export async function GET(req: Request) {
  if (!authorised(req.headers.get("authorization"))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { ms } = await keepDatabaseAwake();
    return Response.json({ ok: true, ms }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Keep-alive ping failed.", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}

/** Constant-time comparison, and never open when the secret isn't set. */
function authorised(header: string | null, secret = process.env.CRON_SECRET) {
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
