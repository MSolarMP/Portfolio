import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyResendEvent,
  applySmsPortalReport,
  logRavenSms,
  ravenSmsText,
  sendRavenEmail,
  sendRavenSms,
  type Raven,
} from "./notifications.service";
import type { SmsProvider } from "./notifications.sms";

const repo = vi.hoisted(() => ({
  create: vi.fn<(data: unknown) => Promise<{ id: string }>>(async () => ({ id: "n1" })),
  markSent: vi.fn<(id: string, providerId: string | null) => Promise<void>>(async () => {}),
  markAttemptFailed: vi.fn<(id: string, error: string, final: boolean) => Promise<void>>(
    async () => {},
  ),
  markSkipped: vi.fn<(id: string, reason: string) => Promise<void>>(async () => {}),
  applyReport: vi.fn<(where: unknown, status: string, error: string | null) => Promise<number>>(
    async () => 1,
  ),
}));
const email = vi.hoisted(() => ({
  sendEmail: vi.fn<(email: unknown) => Promise<{ id: string | null }>>(async () => ({
    id: "re_123",
  })),
  ravenEmail: vi.fn(() => ({ subject: "s", html: "h", text: "t", replyTo: "r" })),
}));
const cap = vi.hoisted(() => ({ ok: true }));

vi.mock("./notifications.repository", () => repo);
vi.mock("@/lib/email", () => email);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/ratelimit", () => ({
  limits: { smsDaily: {} },
  allow: vi.fn(async () => (cap.ok ? { ok: true } : { ok: false, retryAfterSeconds: 60 })),
}));

const raven: Raven = {
  id: "m1",
  name: "Ada",
  email: "ada@example.com",
  company: "Acme",
  purpose: "A role on my team",
  body: "Hello!",
};
const provider = (send = vi.fn(async () => ({ providerId: "evt-1" }))) =>
  ({ name: "smsportal", send }) as SmsProvider & { send: typeof send };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("ADMIN_PHONE", "+27 82 123 4567");
  cap.ok = true;
});

describe("email alert", () => {
  it("records Resend's id when the email is accepted", async () => {
    await sendRavenEmail("n1", raven, "keeper@example.com", { attempt: 0, maxAttempts: 5 });
    expect(repo.markSent).toHaveBeenCalledWith("n1", "re_123");
  });

  it("records each failed attempt, marks FAILED only on the last, and rethrows to retry", async () => {
    email.sendEmail.mockRejectedValue(new Error("Resend down"));
    await expect(
      sendRavenEmail("n1", raven, "k@x.io", { attempt: 0, maxAttempts: 5 }),
    ).rejects.toThrow();
    expect(repo.markAttemptFailed).toHaveBeenLastCalledWith("n1", "Resend down", false);
    await expect(
      sendRavenEmail("n1", raven, "k@x.io", { attempt: 4, maxAttempts: 5 }),
    ).rejects.toThrow();
    expect(repo.markAttemptFailed).toHaveBeenLastCalledWith("n1", "Resend down", true);
    email.sendEmail.mockReset();
  });
});

describe("SMS alert", () => {
  it("is a short nudge without the message body", () => {
    const text = ravenSmsText({ ...raven, body: "SECRET PROJECT DETAILS" });
    expect(text).toBe("New raven: Ada (Acme) · A role on my team. Read it in the Archive.");
  });

  it("logs nothing when SMS isn't set up", async () => {
    expect(await logRavenSms(raven, null)).toBeNull();
    vi.stubEnv("ADMIN_PHONE", "");
    expect(await logRavenSms(raven, provider())).toBeNull();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("texts the Keeper's phone with our id as the reference", async () => {
    const sms = provider();
    await sendRavenSms("n1", raven, { attempt: 0, maxAttempts: 4 }, sms);
    expect(sms.send).toHaveBeenCalledWith("+27 82 123 4567", expect.any(String), "n1");
    expect(repo.markSent).toHaveBeenCalledWith("n1", "evt-1");
  });

  it("skips (and says why) once the daily cap is used up, without calling the provider", async () => {
    cap.ok = false;
    const sms = provider();
    await sendRavenSms("n1", raven, { attempt: 0, maxAttempts: 4 }, sms);
    expect(sms.send).not.toHaveBeenCalled();
    expect(repo.markSkipped).toHaveBeenCalledWith("n1", expect.stringMatching(/cap/));
  });

  it("doesn't count retries against the cap", async () => {
    cap.ok = false; // would block a first attempt
    const sms = provider();
    await sendRavenSms("n1", raven, { attempt: 2, maxAttempts: 4 }, sms);
    expect(sms.send).toHaveBeenCalled();
  });

  it("records a provider failure and rethrows to retry", async () => {
    const sms = provider(vi.fn(async () => Promise.reject(new Error("SMSPortal 503"))));
    await expect(sendRavenSms("n1", raven, { attempt: 0, maxAttempts: 4 }, sms)).rejects.toThrow();
    expect(repo.markAttemptFailed).toHaveBeenCalledWith("n1", "SMSPortal 503", false);
  });
});

describe("delivery reports", () => {
  it("maps Resend events by email id and ignores ones it doesn't track", async () => {
    await applyResendEvent("email.delivered", "re_123");
    expect(repo.applyReport).toHaveBeenLastCalledWith(
      { provider: "resend", providerId: "re_123" },
      "DELIVERED",
      null,
    );
    await applyResendEvent("email.bounced", "re_123");
    expect(repo.applyReport).toHaveBeenLastCalledWith(
      { provider: "resend", providerId: "re_123" },
      "FAILED",
      "Resend: bounced",
    );
    repo.applyReport.mockClear();
    expect(await applyResendEvent("email.opened", "re_123")).toBe(0);
    expect(repo.applyReport).not.toHaveBeenCalled();
  });

  it("maps SMSPortal reports by our own id", async () => {
    await applySmsPortalReport("n1", "UNDELIV");
    expect(repo.applyReport).toHaveBeenLastCalledWith({ id: "n1" }, "FAILED", "SMSPortal: UNDELIV");
  });
});
