import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnavailableError, ValidationError } from "@/lib/errors";
import {
  deleteMedia,
  finishVideoUpload,
  startVideoUpload,
  storeDocument,
  uploadImage,
} from "./media.service";

const repo = vi.hoisted(() => ({
  create: vi.fn(async () => {}),
  findFiles: vi.fn(
    async () =>
      ({
        key: "m1/original.jpg",
        variants: { webp: { 640: "m1/640.webp" }, avif: { 640: "m1/640.avif" } },
      }) as { key: string; variants: unknown; kind?: string; state?: string } | null,
  ),
  remove: vi.fn(async () => {}),
  markVideoReady: vi.fn(async () => true),
}));
const storage = vi.hoisted(() => ({
  buckets: { originals: "originals", public: "media" },
  putObject: vi.fn<(bucket: string, path: string, body: Uint8Array, type: string) => Promise<void>>(
    async () => {},
  ),
  removeObjects: vi.fn<(bucket: string, paths: string[]) => Promise<void>>(async () => {}),
  publicUrl: vi.fn((p: string) => `https://cdn/${p}`),
  createSignedUploadUrl: vi.fn(async (_b: string, p: string) => `https://store/sign/${p}?token=t`),
  readObjectHead: vi.fn(
    async () =>
      ({ head: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), size: 5_000_000 }) as {
        head: Uint8Array;
        size: number | null;
      } | null,
  ),
}));
const process = vi.hoisted(() => {
  class ImageTooLargeError extends Error {}
  return {
    ImageTooLargeError,
    MAX_PIXELS: 50_000_000,
    MAX_SIDE: 10_000,
    // Same rule as the real one, for MP4 only.
    sniffVideo: (head: Uint8Array) =>
      String.fromCharCode(...head.subarray(4, 8)) === "ftyp" ? "mp4" : null,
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

describe("video uploads", () => {
  const video = { filename: "demo.mp4", type: "video/mp4" as const, size: 5_000_000, alt: null };
  const uploading = { kind: "VIDEO", state: "UPLOADING", key: "videos/v1.mp4", variants: null };

  it("saves an UPLOADING row and hands back a signed URL for the public bucket", async () => {
    const { id, uploadUrl } = await startVideoUpload(video);
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ id, kind: "VIDEO", state: "UPLOADING", key: `videos/${id}.mp4` }),
    );
    expect(storage.createSignedUploadUrl).toHaveBeenCalledWith("media", `videos/${id}.mp4`);
    expect(uploadUrl).toContain("token=");
  });

  it("removes the row again when Storage won't sign the upload", async () => {
    storage.createSignedUploadUrl.mockRejectedValueOnce(new Error("down"));
    await expect(startVideoUpload(video)).rejects.toBeInstanceOf(UnavailableError);
    expect(repo.remove).toHaveBeenCalled();
  });

  it("marks a real, small enough video READY with the size Storage reports", async () => {
    repo.findFiles.mockResolvedValueOnce(uploading);
    await finishVideoUpload("v1", { width: 1920, height: 1080 });
    expect(repo.markVideoReady).toHaveBeenCalledWith("v1", {
      bytes: 5_000_000,
      width: 1920,
      height: 1080,
    });
  });

  it.each([
    ["a file that isn't a video", { head: new TextEncoder().encode("<html><script>"), size: 10 }],
    [
      "a file over the cap",
      { head: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), size: 99e6 },
    ],
    ["a missing upload", null],
  ])("deletes %s with its row and reports it on the file field", async (_, stored) => {
    repo.findFiles.mockResolvedValue(uploading);
    storage.readObjectHead.mockResolvedValueOnce(stored);
    const err = await finishVideoUpload("v1", { width: null, height: null }).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.errors).toHaveProperty("file");
    expect(storage.removeObjects).toHaveBeenCalledWith("media", ["videos/v1.mp4"]);
    expect(repo.remove).toHaveBeenCalledWith("v1");
    expect(repo.markVideoReady).not.toHaveBeenCalled();
    repo.findFiles.mockReset();
  });

  it("deletes a video from the public bucket only (it has no private original)", async () => {
    repo.findFiles.mockResolvedValueOnce({ ...uploading, state: "READY" });
    await deleteMedia("v1");
    expect(storage.removeObjects).toHaveBeenCalledTimes(1);
    expect(storage.removeObjects).toHaveBeenCalledWith("media", ["videos/v1.mp4"]);
  });
});
