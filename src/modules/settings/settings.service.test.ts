import { beforeEach, describe, expect, it, vi } from "vitest";
import { HumanCheckError, RateLimitedError, UnavailableError, ValidationError } from "@/lib/errors";
import {
  getPortrait,
  getPublicSettings,
  removeCv,
  revealPhone,
  saveSettings,
  uploadCv,
} from "./settings.service";

const stored = vi.hoisted(() => ({ rows: [] as { key: string; value: unknown }[] }));
const repo = vi.hoisted(() => ({
  findByKeys: vi.fn(async (keys: string[]) => stored.rows.filter((r) => keys.includes(r.key))),
  upsertMany: vi.fn(async () => {}),
}));
const media = vi.hoisted(() => ({
  storeDocument: vi.fn(async () => "documents/new.pdf"),
  removeDocument: vi.fn(async () => {}),
  documentUrl: vi.fn((p: string) => `https://cdn/${p}`),
  mediaExists: vi.fn(async (id: string) => id === "img-1"),
  getPublicImage: vi.fn(async (id: string) => (id === "img-1" ? { src: "portrait.webp" } : null)),
}));
const limiter = vi.hoisted(() => ({ ok: true }));
const turnstile = vi.hoisted(() => ({ configured: true, valid: true }));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("./settings.repository", () => repo);
vi.mock("@/modules/media", () => media);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/ratelimit", () => ({
  limits: { phone: {} },
  allow: vi.fn(async () => (limiter.ok ? { ok: true } : { ok: false, retryAfterSeconds: 60 })),
  retryMessage: () => "Try again later.",
}));
vi.mock("@/lib/turnstile", () => ({
  turnstileConfigured: () => turnstile.configured,
  verifyTurnstile: vi.fn(async () => turnstile.valid),
}));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: () => {}, cacheTag: () => {} }));

const pdf = { name: "My CV (final).pdf", size: 9, bytes: Buffer.from("%PDF-1.7 x") };
const visitor = { ip: "203.0.113.7", captcha: "tok" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  stored.rows = [{ key: "phone", value: "+27 82 123 4567" }];
  limiter.ok = true;
  turnstile.configured = true;
  turnstile.valid = true;
});

describe("public settings", () => {
  it("never include the phone number", async () => {
    const settings = await getPublicSettings();
    expect(settings).not.toHaveProperty("phone");
    expect(JSON.stringify(settings)).not.toContain("123 4567");
  });
});

describe("portrait", () => {
  it("saves a picked image that's in the vault", async () => {
    await saveSettings({ portraitId: "img-1" });
    expect(repo.upsertMany).toHaveBeenCalledWith({ portraitId: "img-1" });
  });

  it("refuses an image that's no longer in the vault, saving nothing", async () => {
    await expect(saveSettings({ portraitId: "gone" })).rejects.toBeInstanceOf(ValidationError);
    expect(repo.upsertMany).not.toHaveBeenCalled();
  });

  it("clears without a vault check", async () => {
    await saveSettings({ portraitId: null });
    expect(media.mediaExists).not.toHaveBeenCalled();
    expect(repo.upsertMany).toHaveBeenCalledWith({ portraitId: null });
  });

  it("is the picked image, or null when none is set", async () => {
    await expect(getPortrait()).resolves.toBeNull();
    stored.rows.push({ key: "portraitId", value: "img-1" });
    await expect(getPortrait()).resolves.toEqual({ src: "portrait.webp" });
  });
});

describe("revealPhone", () => {
  it("gives the number to a visitor who passes the bot check", async () => {
    await expect(revealPhone(visitor)).resolves.toBe("+27 82 123 4567");
  });

  it("refuses when rate limited or the bot check fails", async () => {
    limiter.ok = false;
    await expect(revealPhone(visitor)).rejects.toBeInstanceOf(RateLimitedError);
    limiter.ok = true;
    turnstile.valid = false;
    await expect(revealPhone(visitor)).rejects.toBeInstanceOf(HumanCheckError);
  });

  it("is off in production while Turnstile isn't configured", async () => {
    turnstile.configured = false;
    vi.stubEnv("NODE_ENV", "production");
    await expect(revealPhone(visitor)).rejects.toBeInstanceOf(UnavailableError);
  });

  it("says so when no number is set", async () => {
    stored.rows = [];
    await expect(revealPhone(visitor)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("CV", () => {
  it("refuses a file that isn't really a PDF, storing nothing", async () => {
    const fake = { ...pdf, bytes: Buffer.from("<html>") };
    await expect(uploadCv(fake)).rejects.toBeInstanceOf(ValidationError);
    expect(media.storeDocument).not.toHaveBeenCalled();
  });

  it("stores the new PDF, points the setting at it, then deletes the old file", async () => {
    stored.rows = [
      {
        key: "cv",
        value: { path: "documents/old.pdf", name: "Old.pdf", size: 1, uploadedAt: "2026-01-01" },
      },
    ];
    await uploadCv(pdf);
    expect(repo.upsertMany).toHaveBeenCalledWith({
      cv: expect.objectContaining({ path: "documents/new.pdf", name: "My-CV-final.pdf", size: 9 }),
    });
    expect(media.removeDocument).toHaveBeenCalledWith("documents/old.pdf");
    // The old file goes only after the setting points at the new one.
    expect(media.removeDocument.mock.invocationCallOrder[0]).toBeGreaterThan(
      repo.upsertMany.mock.invocationCallOrder[0],
    );
  });

  it("removes the CV: clears the setting and deletes the file", async () => {
    stored.rows = [
      { key: "cv", value: { path: "documents/x.pdf", name: "x.pdf", size: 1, uploadedAt: "t" } },
    ];
    await removeCv();
    expect(repo.upsertMany).toHaveBeenCalledWith({ cv: null });
    expect(media.removeDocument).toHaveBeenCalledWith("documents/x.pdf");
  });
});
