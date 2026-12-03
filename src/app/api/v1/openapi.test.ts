import { describe, expect, it, vi } from "vitest";
import { openApiDocument, openApiPaths } from "./openapi";

// Route files are loaded only to see which methods they export; nothing is called.
vi.mock("@/db", () => ({ db: {}, jsonOrNull: () => null }));
vi.mock("@/modules/auth/auth", () => ({ auth: { api: {} }, adminEmails: new Set() }));

const routes = import.meta.glob<Record<string, unknown>>("/src/app/api/v1/**/route.ts");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** "/src/app/api/v1/quests/[slug]/route.ts" → "/quests/{slug}" */
const toPath = (file: string) =>
  file
    .replace("/src/app/api/v1", "")
    .replace("/route.ts", "")
    .replace(/\[([^\]]+)\]/g, "{$1}");

describe("OpenAPI document", () => {
  it("documents every method of every /api/v1 route (except the spec itself)", async () => {
    const missing: string[] = [];
    for (const [file, load] of Object.entries(routes)) {
      const path = toPath(file);
      if (path === "/openapi.json") continue;
      const mod = await load();
      for (const method of METHODS) {
        if (!mod[method]) continue;
        const documented = (openApiPaths as Record<string, Record<string, unknown>>)[path];
        if (!documented?.[method.toLowerCase()]) missing.push(`${method} ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("documents nothing that doesn't exist", () => {
    const files = new Set(Object.keys(routes).map(toPath));
    expect(Object.keys(openApiPaths).filter((p) => !files.has(p))).toEqual([]);
  });

  it("generates the message body from the Zod schema the endpoint validates with", () => {
    const body = openApiPaths["/messages"].post.requestBody.content["application/json"].schema as {
      required: string[];
      properties: Record<string, { enum?: string[] }>;
    };
    expect(body.required).toEqual(expect.arrayContaining(["name", "email", "purpose", "body"]));
    expect(body.required).not.toContain("company");
    expect(body.properties.purpose.enum).toEqual(["role", "freelance", "collaboration", "hello"]);
  });

  it("only points at schemas it defines", () => {
    const doc = openApiDocument("https://example.com/");
    expect(doc.servers[0].url).toBe("https://example.com/api/v1");
    const refs = [...JSON.stringify(doc).matchAll(/#\/components\/schemas\/(\w+)/g)].map(
      (m) => m[1],
    );
    for (const name of refs) expect(doc.components.schemas).toHaveProperty(name);
  });
});
