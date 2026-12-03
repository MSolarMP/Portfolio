import { ok, PUBLIC_CACHE, route } from "@/lib/http/route";
import { listPublishedCommendations } from "@/modules/commendations";

/**
 * REST controller for external clients.
 *
 * GET /api/v1/commendations   published LinkedIn recommendations, in display order.
 *                             Public, CDN-cached.
 */
export const GET = route("public", async () =>
  ok(await listPublishedCommendations(), { headers: PUBLIC_CACHE }),
);
