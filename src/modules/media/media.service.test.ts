import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnavailableError, ValidationError } from "@/lib/errors";
import { deleteMedia, storeDocument, uploadImage } from "./media.service";

const repo = vi.hoisted(() => ({
  create: vi.fn(async () => {}),
  findFiles: vi.fn(
    async () =>
      ({
        key: "m1/original.jpg",
        variants: { webp: { 640: "m1/640.webp" }, avif: { 640: "m1/640.avif" } },
      }) as { key: string; variants: unknown } | null,
  ),
  remove: vi.fn(async () => {}),
}));
const storage = vi.hoisted(() => ({
  buckets: { originals: "originals", public: "media" },
  putObject: vi.fn<(bucket: string, path: string, body: Uint8Array, type: string) => Promise<void>>(
    async () => {},
  ),
  removeObjects: vi.fn<(bucket: string, paths: string[]) => Promise<void>>(async () => {}),
  publicUrl: vi.fn((p: string) => `https://cdn/${p}`),
}));
const process = vi.hoisted(() => {
  class ImageTooLargeError extends Error {}
  return {
    ImageTooLargeError,
    MAX_PIXELS: 50_000_000,
    MAX_SIDE: 10_000,
    processImage: vi.fn(async () => ({
      format: "jpeg" as const,
      width: 1280,
      height: 720,
      blurData: "data:image/webp;base64,x",
      variants: [
        { format: "avif" as const, width: 640, data: Buffer.from("a") },
        { format: "webp" as const, width: 640, data: Buffer.from("w") },
      ],
    })),
  };
});
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("./media.repository", () => repo);
vi.mock("./media.storage", () => storage);
vi.mock("./media.process", () => process);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: () => {}, cacheTag: () => {} }));

const file = { name: "photo.jpg", size: 1234, bytes: Buffer.from("jpeg bytes") };
const details = { alt: "A lake", caption: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("uploadImage", () => {
  it("stores the original privately, the variants publicly, then saves a READY row", async () => {
    const { id } = await uploadImage(file, details);
    const puts = storage.putObject.mock.calls.map(([bucket, path]) => `${bucket}:${path}`);
    expect(puts).toEqual([
      `originals:${id}/original.jpg`,
      `media:${id}/640.avif`,
      `media:${id}/640.webp`,
    ]);
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id,
        state: "READY",
        key: `${id}/original.jpg`,
        variants: { avif: { 640: `${id}/640.avif` }, webp: { 640: `${id}/640.webp` } },
        alt: "A lake",
      }),
    );
    expect(revalidateTag).toHaveBeenCalled();
  });

  it("refuses a file that isn't a readable image, before storing anything", async () => {
    process.processImage.mockRejectedValueOnce(new Error("bad input"));
    const err = await uploadImage(file, details).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.errors.file).toMatch(/couldn't be read/);
    expect(storage.putObject).not.toHaveBeenCalled();
  });

  it("says so when an image is too large to process", async () => {
    process.processImage.mockRejectedValueOnce(new process.ImageTooLargeError());
    const err = await uploadImage(file, details).catch((e) => e);
    expect(err.errors.file).toMatch(/too large/);
  });

  it("rolls back every file already written when one write fails, and saves no row", async () => {
    storage.putObject.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("503"));
    await expect(uploadImage(file, details)).rejects.toBeInstanceOf(UnavailableError);
    const removed = storage.removeObjects.mock.calls.map(([bucket, paths]) => [bucket, paths]);
    expect(removed).toEqual([
      ["originals", [expect.stringMatching(/\/original\.jpg$/)]],
      ["media", [expect.stringMatching(/\/640\.avif$/), expect.stringMatching(/\/640\.webp$/)]],
    ]);
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe("deleteMedia", () => {
  it("removes both buckets' files, then the row", async () => {
    await deleteMedia("m1");
    expect(storage.removeObjects).toHaveBeenCalledWith("originals", ["m1/original.jpg"]);
    expect(storage.removeObjects).toHaveBeenCalledWith("media", ["m1/640.webp", "m1/640.avif"]);
    expect(repo.remove).toHaveBeenCalledWith("m1");
  });

  it("keeps the row when the files can't be deleted, so nothing is orphaned", async () => {
    storage.removeObjects.mockRejectedValueOnce(new Error("503"));
    await expect(deleteMedia("m1")).rejects.toBeInstanceOf(UnavailableError);
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it("does nothing for an image that's already gone", async () => {
    repo.findFiles.mockResolvedValueOnce(null);
    await deleteMedia("m1");
    expect(storage.removeObjects).not.toHaveBeenCalled();
    expect(repo.remove).not.toHaveBeenCalled();
  });
});

describe("storeDocument", () => {
  it("stores a PDF under a fresh documents/ path", async () => {
    const path = await storeDocument(Buffer.from("%PDF-"), "application/pdf");
    expect(path).toMatch(/^documents\/[0-9a-f-]{36}\.pdf$/);
    expect(storage.putObject).toHaveBeenCalledWith(
      "media",
      path,
      expect.any(Buffer),
      "application/pdf",
    );
  });

  it("turns a storage failure into UnavailableError", async () => {
    storage.putObject.mockRejectedValueOnce(new Error("503"));
    await expect(storeDocument(Buffer.from("%PDF-"), "application/pdf")).rejects.toBeInstanceOf(
      UnavailableError,
    );
  });
});
