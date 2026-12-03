import { z } from "zod";
import { verifySmsPortal } from "@/lib/webhook-signatures";
import { applySmsPortalReport } from "@/modules/notifications";

// SMSPortal's default POST template uses camelCase keys; accept PascalCase too.
const report = z
  .object({
    customerId: z.string().min(1).max(100).optional(),
    CustomerId: z.string().min(1).max(100).optional(),
    status: z.string().max(40).optional(),
    Status: z.string().max(40).optional(),
  })
  .loose()
  .transform((r) => ({ customerId: r.customerId ?? r.CustomerId, status: r.status ?? r.Status }));

/**
 * POST /api/webhooks/smsportal: SMS delivery reports (DLRs). Configure it in the
 * SMSPortal Control Panel (Settings → Webhooks) with signatures on; the secret goes in
 * SMSPORTAL_WEBHOOK_SECRET. `customerId` is our Notification id (set when sending).
 *
 * Every request gets 200, as SMSPortal asks ("always return 2xx"). That's also what lets
 * its Control Panel save the webhook: the save-time test can arrive before signatures
 * are on. Only correctly signed reports are applied; anything else is logged and ignored,
 * so a forged report changes nothing.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySmsPortal(process.env.SMSPORTAL_WEBHOOK_SECRET, req, raw)) {
    console.warn(
      process.env.SMSPORTAL_WEBHOOK_SECRET
        ? "SMSPortal webhook: bad or missing signature; report ignored."
        : "SMSPortal webhook: SMSPORTAL_WEBHOOK_SECRET isn't set; report ignored.",
    );
    return Response.json({ ok: true, applied: 0 });
  }
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {}
  // A batch may arrive as an array of reports.
  for (const item of Array.isArray(body) ? body : [body]) {
    const parsed = report.safeParse(item);
    if (parsed.success && parsed.data.customerId && parsed.data.status) {
      await applySmsPortalReport(parsed.data.customerId, parsed.data.status);
    }
  }
  return Response.json({ ok: true });
}
