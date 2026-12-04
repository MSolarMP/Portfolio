import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  DuplicateError,
  MissingReferenceError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { createQuest, deleteQuest, reorderQuests, updateQuest } from "./quests.service";
import type { QuestInput } from "./quests.schema";

const repo = vi.hoisted(() => ({
  create: vi.fn(async () => ({ id: "q1" })),
  nextOrder: vi.fn(async () => 4),
  findSlug: vi.fn(async () => ({ slug: "old-slug" }) as { slug: string } | null),
  update: vi.fn(async () => true),
  remove: vi.fn(async () => "gone-slug" as string | null),
  allIds: vi.fn(async () => ["a", "b", "c"]),
  setOrder: vi.fn(async () => {}),
}));
const links = vi.hoisted(() => ({
  chapter: true,
  media: true,
  /** Media ids that are gone, for checks of one file among several. */
  missing: new Set<string>(),
}));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("./quests.repository", () => repo);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/modules/chronicle", () => ({ chapterExists: vi.fn(async () => links.chapter) }));
vi.mock("@/modules/media", () => ({
  mediaExists: vi.fn(async (id: string) => links.media && !links.missing.has(id)),
  toPublicImage: vi.fn(() => null),
  toPublicVideo: vi.fn(() => null),
}));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: () => {}, cacheTag: () => {} }));

// Only the fields the service looks at matter; the schema guarantees the rest.
const input = (over: Partial<QuestInput> = {}) =>
  ({
    title: "Graphene",
    slug: "graphene",
    chapterId: null,
    diagramId: null,
    videoId: null,
    screenshotIds: [],
    ...over,
  }) as QuestInput;
const tagsRefreshed = () => revalidateTag.mock.calls.map(([tag]) => tag);

beforeEach(() => {
  vi.clearAllMocks();
  links.chapter = true;
  links.media = true;
  links.missing.clear();
});

describe("quest service", () => {
  it("creates at the bottom and refreshes the board and the quest's page", async () => {
    await createQuest(input());
    expect(repo.create).toHaveBeenCalledWith(input(), 4);
    expect(tagsRefreshed()).toEqual(["quests", "quest:graphene"]);
  });

  it("refuses a chapter or diagram that no longer exists, naming both fields", async () => {
    links.chapter = false;
    links.media = false;
    const err = await createQuest(input({ chapterId: "ch", diagramId: "img" })).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(Object.keys(err.errors)).toEqual(["chapterId", "diagramId"]);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("refuses a video or a screenshot that's no longer in the vault", async () => {
    links.missing.add("vid").add("shot-2");
    const err = await createQuest(
      input({ videoId: "vid", screenshotIds: ["shot-1", "shot-2"] }),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(Object.keys(err.errors)).toEqual(["videoId", "screenshotIds"]);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("checks the video is a video and each screenshot an image", async () => {
    const { mediaExists } = await import("@/modules/media");
    await createQuest(input({ videoId: "vid", screenshotIds: ["shot-1"] }));
    expect(mediaExists).toHaveBeenCalledWith("vid", "VIDEO");
    expect(mediaExists).toHaveBeenCalledWith("shot-1", "IMAGE");
  });

  it("names the video field when the video is deleted between the check and the write", async () => {
    repo.update.mockRejectedValueOnce(new MissingReferenceError("Quest_videoId_fkey (index)"));
    const err = await updateQuest("q1", input({ videoId: "vid" })).catch((e) => e);
    expect(err.errors).toHaveProperty("videoId");
  });

  it("turns a duplicate slug into a conflict on the slug field", async () => {
    repo.create.mockRejectedValueOnce(new DuplicateError(["slug"]));
    const err = await createQuest(input()).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err).toMatchObject({ code: "slug_taken", errors: { slug: expect.any(String) } });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("reports a chapter deleted between the check and the write", async () => {
    repo.update.mockRejectedValueOnce(new MissingReferenceError("chapterId"));
    const err = await updateQuest("q1", input({ chapterId: "ch" })).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.errors).toHaveProperty("chapterId");
  });

  it("refreshes the old page too when the slug is renamed", async () => {
    await updateQuest("q1", input({ slug: "new-slug" }));
    expect(tagsRefreshed()).toEqual(["quests", "quest:new-slug", "quest:old-slug"]);
  });

  it("404s an update of a quest that's gone", async () => {
    repo.findSlug.mockResolvedValueOnce(null);
    await expect(updateQuest("nope", input())).rejects.toBeInstanceOf(NotFoundError);
    repo.update.mockResolvedValueOnce(false);
    await expect(updateQuest("q1", input())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes idempotently, refreshing the deleted quest's page when there was one", async () => {
    await deleteQuest("q1");
    expect(tagsRefreshed()).toEqual(["quests", "quest:gone-slug"]);
    revalidateTag.mockClear();
    repo.remove.mockResolvedValueOnce(null);
    await deleteQuest("q1");
    expect(tagsRefreshed()).toEqual(["quests"]);
  });

  it("rejects a reorder that doesn't match the current list", async () => {
    await expect(reorderQuests(["a", "b"])).rejects.toMatchObject({ code: "stale_order" });
    await expect(reorderQuests(["a", "a", "b"])).rejects.toMatchObject({ code: "stale_order" });
    expect(repo.setOrder).not.toHaveBeenCalled();
    await reorderQuests(["c", "a", "b"]);
    expect(repo.setOrder).toHaveBeenCalledWith(["c", "a", "b"]);
  });
});
