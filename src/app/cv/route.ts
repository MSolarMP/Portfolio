import { connection } from "next/server";
import { getCvDownload } from "@/modules/settings";

/**
 * GET /cv: a link that never changes (for LinkedIn, email signatures), redirecting to the
 * CV currently uploaded in admin Settings. Each upload gets a new storage path, so the
 * redirect itself is never cached; the lookup behind it is.
 */
export async function GET() {
  await connection();
  const cv = await getCvDownload();
  if (!cv) {
    return new Response("No CV has been uploaded yet.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return new Response(null, {
    status: 307,
    headers: { Location: cv.url, "Cache-Control": "no-store" },
  });
}
