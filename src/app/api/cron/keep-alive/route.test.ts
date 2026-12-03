import { beforeEach, describe, expect, it, vi } from "vitest";

const health = vi.hoisted(() => ({ keepDatabaseAwake: vi.fn(async () => ({ ms: 3 })) }));
vi.mock("@/modules/health", () => health);

import { GET } from "./route";

const call = (auth?: string) =>
  GET(
    new Request(
      "http://localhost/api/cron/keep-alive",
      auth ? { headers: { authorization: auth } } : {},
    ),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "s3cret");
});

describe("GET /api/cron/keep-alive", () => {
  it("pings the database for Vercel Cron's bearer token", async () => {
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(health.keepDatabaseAwake).toHaveBeenCalledOnce();
  });

  it("refuses anyone else without touching the database", async () => {
    for (const auth of [undefined, "Bearer wrong", "s3cret", "Bearer s3cret2"]) {
      expect((await call(auth)).status).toBe(401);
    }
    expect(health.keepDatabaseAwake).not.toHaveBeenCalled();
  });

  it("is closed when CRON_SECRET isn't set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    for (const auth of [undefined, "Bearer ", "Bearer undefined"]) {
      expect((await call(auth)).status).toBe(401);
    }
    expect(health.keepDatabaseAwake).not.toHaveBeenCalled();
  });
});
