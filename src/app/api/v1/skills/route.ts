import { ok, PUBLIC_CACHE, route } from "@/lib/http/route";
import { getSkills } from "@/modules/skills";

/**
 * REST controller for external clients.
 *
 * GET /api/v1/skills   every skill: name, category, headline. Public, CDN-cached.
 */
export const GET = route("public", async () => ok(await getSkills(), { headers: PUBLIC_CACHE }));
