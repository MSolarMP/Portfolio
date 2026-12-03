import { beforeEach, describe, expect, it, vi } from "vitest";
import { HumanCheckError, RateLimitedError } from "@/lib/errors";
import { receiveRaven } from "./messages.service";

const repo = vi.hoisted(() => ({ create: vi.fn(async () => ({ id: "m1" })) }));
const queue = vi.hoisted(() => ({
  send: vi.fn<(event: unknown) => Promise<{ ids: string[] }>>(async () => ({ ids: ["e1"] })),
}));
const email = vi.hoisted(() => ({
  sendEmail: vi.fn(async () => {}),
  ravenEmail: vi.fn(() => ({ subject: "s", html: "h", text: "t", replyTo: "r" })),
}));
const limiter = vi.hoisted(() => ({
  result: { ok: true } as { ok: boolean; retryAfterSeconds?: number },
}));
const turnstile = vi.hoisted(() => ({
  configured: true,
  verify: vi.fn(async (token: string | null | undefined) => token === "good"),
}));

vi.mock("./messages.repository", () => repo);
vi.mock("@/lib/inngest", () => ({
  inngest: queue,
  events: { ravenReceived: "message/received" },
}));
vi.mock("@/lib/email", () => email);
vi.mock("@/modules/auth", () => ({
  adminEmails: new Set(["keeper@example.com"]),
  requireAdmin: vi.fn(),
}));
vi.mock("@/lib/ratelimit", () => ({
  limits: { raven: {} },
  allow: vi.fn(async () => limiter.result),
  retryMessage: () => "Try again later.",
}));
vi.mock("@/lib/turnstile", () => ({
  turnstileConfigured: () => turnstile.configured,
  verifyTurnstile: turnstile.verify,
}));

const raven = {
  name: "Ada",
  email: "ada@example.com",
  company: null,
  purpose: "role" as const,
  body: "We'd love to talk about a role.",
};
const from = { ip: "203.0.113.7", captcha: "good" };

beforeEach(() => {
  vi.clearAllMocks();
  limiter.result = { ok: true };
  turnstile.configured = true;
});

describe("receiveRaven", () => {
  it("saves the message with the purpose's label and queues the Keeper's alerts", async () => {
    await expect(receiveRaven(raven, from)).resolves.toEqual({ received: true });
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Ada", purpose: "A role on my team" }),
    );
    expect(queue.send).toHaveBeenCalledWith({
      name: "message/received",
      data: { messageId: "m1" },
    });
    expect(email.sendEmail).not.toHaveBeenCalled();
  });

  it("emails the Keeper directly when the queue can't be reached", async () => {
    queue.send.mockRejectedValueOnce(new Error("no event key"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await expect(receiveRaven(raven, from)).resolves.toEqual({ received: true });
    expect(email.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "keeper@example.com" }),
    );
  });

  it("refuses when this IP has sent too many, before checking or saving anything", async () => {
    limiter.result = { ok: false, retryAfterSeconds: 300 };
    await expect(receiveRaven(raven, from)).rejects.toBeInstanceOf(RateLimitedError);
    expect(turnstile.verify).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("refuses a missing or failed bot check", async () => {
    await expect(receiveRaven(raven, { ...from, captcha: null })).rejects.toBeInstanceOf(
      HumanCheckError,
    );
    await expect(receiveRaven(raven, { ...from, captcha: "bad" })).rejects.toBeInstanceOf(
      HumanCheckError,
    );
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("skips the bot check while Turnstile isn't configured", async () => {
    turnstile.configured = false;
    await expect(receiveRaven(raven, { ...from, captcha: null })).resolves.toBeTruthy();
    expect(repo.create).toHaveBeenCalled();
  });

  it("pretends to accept a filled-in honeypot but saves and sends nothing", async () => {
    await expect(receiveRaven({ ...raven, website: "spam.example" }, from)).resolves.toEqual({
      received: true,
    });
    expect(repo.create).not.toHaveBeenCalled();
    expect(email.sendEmail).not.toHaveBeenCalled();
  });

  it("keeps the message when the queue and the fallback email both fail", async () => {
    queue.send.mockRejectedValueOnce(new Error("no event key"));
    email.sendEmail.mockRejectedValueOnce(new Error("Resend down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(receiveRaven(raven, from)).resolves.toEqual({ received: true });
    expect(repo.create).toHaveBeenCalled();
  });
});
