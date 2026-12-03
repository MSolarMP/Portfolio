/**
 * Every unsafe /api/v1 endpoint (POST, PUT, PATCH, DELETE) must refuse a caller who
 * isn't the Keeper before doing anything: no database query, storage call, rate-limit
 * check or cache refresh. Route files are found at test time, so a new endpoint that
 * forgets `route("admin", …)` fails here.
 *
 * Endpoints that are meant to be public writes (e.g. the contact form) must be listed
 * in PUBLIC_WRITES (Keeper-only ones in KEEPER_WRITES), so adding one is always a
 * deliberate change. Draft listings (`?status=all`) are checked to be Keeper-only too.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const PUBLIC_WRITES = new Set<string>(["POST messages"]);
/** Keeper-only writes; each is proven to refuse everyone else by the per-route test below. */
const KEEPER_WRITES = new Set<string>([]);
const UNSAFE = ["POST", "PUT", "PATCH", "DELETE"] as const;
const ORIGIN = "http://localhost:3000";

const touched: string[] = [];
const record = (what: string) => () => {
  touched.push(what);
  throw new Error(`${what} was reached without an access check`);
};

const dbProxy = new Proxy(
  {},
  {
    get: (_t, model) =>
      new Proxy(() => {}, {
        get: (_t2, method) => record(`db.${String(model)}.${String(method)}`),
        apply: () => record(`db.${String(model)}()`)(),
      }),
  },
);

const session = vi.hoisted(() => ({ current: null as null | { user: { email: string } } }));

vi.mock("@/modules/auth/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => session.current) } },
  adminEmails: new Set(["keeper@example.com"]),
}));
vi.mock("@/db", () => ({ db: dbProxy, jsonOrNull: record("jsonOrNull") }));
vi.mock("@/modules/media/media.storage", () => ({
  buckets: { originals: "originals", public: "media" },
  putObject: record("storage.putObject"),
  removeObjects: record("storage.removeObjects"),
  publicUrl: record("storage.publicUrl"),
}));
vi.mock("@/modules/media/media.process", () => ({ processImage: record("processImage") }));
vi.mock("@/lib/ratelimit", () => ({
  limits: {},
  allow: record("ratelimit.allow"),
  retryMessage: () => "",
}));
vi.mock("next/cache", () => ({
  updateTag: record("updateTag"),
  revalidateTag: record("revalidateTag"),
  refresh: record("refresh"),
  cacheLife: () => {},
  cacheTag: () => {},
}));

const routes = import.meta.glob<Record<string, unknown>>("/src/app/api/v1/**/route.ts");

type Handler = (
  req: NextRequest,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>;

function call(handler: Handler, method: string, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (origin) headers.origin = origin;
  const req = new NextRequest(`${ORIGIN}/api/v1/anything`, { method, headers, body: "{}" });
  return handler(req, { params: Promise.resolve({ id: "some-id" }) });
}

beforeEach(() => {
  touched.length = 0;
  session.current = null;
});

describe("/api/v1 unsafe methods", () => {
  it("finds the route files", () => {
    expect(Object.keys(routes).length).toBeGreaterThan(0);
  });

  it("exposes no unsafe methods beyond the reviewed lists", async () => {
    // The REST API is read-only for now; admin writes go through server actions.
    // A new POST/PUT/PATCH/DELETE must be added to KEEPER_WRITES or PUBLIC_WRITES on purpose.
    const found: string[] = [];
    for (const [path, load] of Object.entries(routes)) {
      const mod = await load();
      const name = path.replace("/src/app/api/v1/", "").replace("/route.ts", "");
      for (const method of UNSAFE) if (mod[method]) found.push(`${method} ${name}`);
    }
    expect(found.sort()).toEqual([...KEEPER_WRITES, ...PUBLIC_WRITES].sort());
  });

  for (const [path, load] of Object.entries(routes)) {
    const name = path.replace("/src/app/api/v1/", "").replace("/route.ts", "");

    it(`${name}: refuses signed-out (401), strangers (403) and other sites (403) first`, async () => {
      const mod = await load();
      for (const method of UNSAFE) {
        const handler = mod[method] as Handler | undefined;
        if (!handler || PUBLIC_WRITES.has(`${method} ${name}`)) continue;

        session.current = null;
        touched.length = 0;
        let res = await call(handler, method);
        expect(res.status, `${method} ${name} signed out`).toBe(401);
        expect(touched, `${method} ${name} reached: ${touched.join(", ")}`).toEqual([]);

        session.current = { user: { email: "stranger@example.com" } };
        touched.length = 0;
        res = await call(handler, method);
        expect(res.status, `${method} ${name} stranger`).toBe(403);
        expect(touched).toEqual([]);

        // Even the Keeper's own cookie is refused when the request comes from another site (CSRF).
        session.current = { user: { email: "keeper@example.com" } };
        touched.length = 0;
        res = await call(handler, method, "https://evil.example");
        expect(res.status, `${method} ${name} cross-site`).toBe(403);
        expect(((await res.json()) as { code: string }).code).toBe("cross_origin");
        expect(touched).toEqual([]);
      }
    });
  }
});

describe("/api/v1 drafts", () => {
  for (const name of ["side-quests", "quests"]) {
    it(`GET ${name}?status=all is Keeper-only and touches nothing otherwise`, async () => {
      const mod = await routes[`/src/app/api/v1/${name}/route.ts`]();
      const GET = mod.GET as Handler;
      const get = (cookie?: string) =>
        GET(
          new NextRequest(`${ORIGIN}/api/v1/${name}?status=all`, {
            headers: cookie ? { cookie } : {},
          }),
          { params: Promise.resolve({}) },
        );

      session.current = null;
      expect((await get()).status, "signed out").toBe(401);

      session.current = { user: { email: "stranger@example.com" } };
      expect((await get("better-auth.session_token=x")).status, "stranger").toBe(401);
      expect(touched).toEqual([]);
    });
  }
});
