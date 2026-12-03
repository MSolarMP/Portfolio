import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { turnstileConfigured, verifyTurnstile } from "./turnstile";

const reply = (body: object, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

beforeEach(() => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://mattcreates.co.za");
  vi.stubEnv("BETTER_AUTH_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("verifyTurnstile", () => {
  it("accepts a token Cloudflare confirms for this site", async () => {
    const fetcher = reply({ success: true, hostname: "mattcreates.co.za" });
    expect(await verifyTurnstile("tok", "1.2.3.4", fetcher)).toBe(true);
    const body = (fetcher as unknown as { mock: { calls: [string, { body: URLSearchParams }][] } })
      .mock.calls[0][1].body;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("1.2.3.4");
  });

  it("refuses tokens Cloudflare rejects, or solved on another site", async () => {
    expect(await verifyTurnstile("tok", undefined, reply({ success: false }))).toBe(false);
    expect(
      await verifyTurnstile("tok", undefined, reply({ success: true, hostname: "evil.example" })),
    ).toBe(false);
  });

  it("refuses a missing token without calling Cloudflare", async () => {
    const fetcher = reply({ success: true });
    expect(await verifyTurnstile(null, undefined, fetcher)).toBe(false);
    expect(await verifyTurnstile("", undefined, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fails closed when Cloudflare can't be reached", async () => {
    const down = vi.fn(async () => Promise.reject(new Error("network"))) as unknown as typeof fetch;
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await verifyTurnstile("tok", undefined, down)).toBe(false);
    expect(await verifyTurnstile("tok", undefined, reply({}, 500))).toBe(false);
  });

  it("is only on when both keys are set", () => {
    expect(turnstileConfigured()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    expect(turnstileConfigured()).toBe(false);
  });
});
