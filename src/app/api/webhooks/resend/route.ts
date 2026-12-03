import { z } from "zod";
import { verifySvix } from "@/lib/webhook-signatures";
import { applyResendEvent } from "@/modules/notifications";

const event = z.object({
  type: z.string().max(100),
  data: z.object({ email_id: z.string().min(1).max(200) }).loose(),
});

/**
 * POST /api/webhooks/resend: email delivery events from Resend (signed by Svix with
 * RESEND_WEBHOOK_SECRET). Updates the matching row in the delivery log.
 * Answers 401 to anything unsigned, 200 to everything else (so Resend stops retrying).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySvix(process.env.RESEND_WEBHOOK_SECRET, req.headers, raw)) {
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }
  const parsed = event.safeParse(safeJson(raw));
  if (parsed.success) await applyResendEvent(parsed.data.type, parsed.data.data.email_id);
  return Response.json({ ok: true });
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
