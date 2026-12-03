import { ok, PUBLIC_CACHE, route } from "@/lib/http/route";
import { getChronicle, getEducation } from "@/modules/chronicle";

/**
 * REST controller for external clients.
 *
 * GET /api/v1/chronicle   the experience timeline, newest chapter first (each with its
 *                         published quests), plus education. Public, CDN-cached.
 */
export const GET = route("public", async () => {
  const [chapters, education] = await Promise.all([getChronicle(), getEducation()]);
  return ok({ chapters, education }, { headers: PUBLIC_CACHE });
});
