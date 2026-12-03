import { describe, expect, it, vi } from "vitest";
import { deliverMagicLink } from "./magic-link";

const isKeeper = (email: string) => email === "keeper@example.com";
const limiter = (success: boolean) => ({
  limit: vi.fn(async () => ({ success, reset: Date.now() + 60_000 })),
});

describe("deliverMagicLink", () => {
  it("sends the Keeper their link", async () => {
    const send = vi.fn<(email: { to: string }) => Promise<{ id: string | null }>>(async () => ({
      id: null,
    }));
    await deliverMagicLink("keeper@example.com", "https://site/verify?token=t", {
      isKeeper,
      limiter: limiter(true),
      send,
    });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toMatchObject({ to: "keeper@example.com" });
  });

  it("sends strangers nothing and doesn't count them against the Keeper's cap", async () => {
    const send = vi.fn(async () => ({ id: null }));
    const l = limiter(true);
    await deliverMagicLink("stranger@example.com", "u", { isKeeper, limiter: l, send });
    expect(send).not.toHaveBeenCalled();
    expect(l.limit).not.toHaveBeenCalled();
  });

  it("skips silently once the hourly cap is used up", async () => {
    const send = vi.fn(async () => ({ id: null }));
    const warn = vi.spyOn(console, "warn").mockImplementationOnce(() => {});
    await deliverMagicLink("keeper@example.com", "u", { isKeeper, limiter: limiter(false), send });
    expect(send).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });

  it("logs a failed send instead of throwing (it runs after the response)", async () => {
    const error = vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const send = vi.fn(async () => Promise.reject(new Error("Resend down")));
    await expect(
      deliverMagicLink("keeper@example.com", "u", { isKeeper, limiter: limiter(true), send }),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});
