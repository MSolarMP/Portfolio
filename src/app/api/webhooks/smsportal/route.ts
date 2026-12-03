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
 * Unsigned requests get 401; everything else 200, as SMSPortal asks, so it stops retrying.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySmsPortal(process.env.SMSPORTAL_WEBHOOK_SECRET, req, raw)) {
    return Response.json({ error: "invalid signature" }, { status: 401 });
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
