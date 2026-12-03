import { PUBLIC_CACHE } from "@/lib/http/route";
import { openApiDocument } from "../openapi";

/** GET /api/v1/openapi.json: the OpenAPI 3.1 description of this API, served bare (no `{ data }` envelope) as tools expect. */
export function GET() {
  return Response.json(
    openApiDocument(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    {
      headers: PUBLIC_CACHE,
    },
  );
}
