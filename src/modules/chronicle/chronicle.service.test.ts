import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/lib/errors";
import {
  createChapter,
  deleteChapter,
  reorderChapters,
  reorderEducation,
  updateChapter,
  updateEducation,
} from "./chronicle.service";
import type { ChapterInput, EducationInput } from "./chronicle.schema";

const repo = vi.hoisted(() => ({
  createAtTop: vi.fn(async () => ({ id: "c1" })),
  update: vi.fn(async () => true),
  remove: vi.fn(async () => {}),
  allIds: vi.fn(async () => ["c1", "c2"]),
  setOrder: vi.fn(async () => {}),
  updateEducation: vi.fn(async () => true),
  allEducationIds: vi.fn(async () => ["e1", "e2"]),
  setEducationOrder: vi.fn(async () => {}),
}));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("./chronicle.repository", () => repo);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: () => {}, cacheTag: () => {} }));

const chapter = { numeral: "IV", role: "Engineer" } as ChapterInput;
const education: EducationInput = {
  title: "Diploma",
  institution: "Varsity College",
  years: "2018 – 2020",
  kind: "diploma",
};
const tagsRefreshed = () => revalidateTag.mock.calls.map(([tag]) => tag);

beforeEach(() => vi.clearAllMocks());

describe("chronicle service", () => {
  it("puts a new chapter at the top and refreshes the timeline and quest pages", async () => {
    await createChapter(chapter);
    expect(repo.createAtTop).toHaveBeenCalledWith(chapter);
    // Quest pages show their chapter, so they're refreshed too.
    expect(tagsRefreshed()).toEqual(expect.arrayContaining(["chronicle", "quests"]));
  });

  it("refreshes quest pages when a chapter is deleted (their link is cleared)", async () => {
    await deleteChapter("c1");
    expect(tagsRefreshed()).toEqual(expect.arrayContaining(["chronicle", "quests"]));
  });

  it("404s updates of a chapter or qualification that's gone", async () => {
    repo.update.mockResolvedValueOnce(false);
    await expect(updateChapter("nope", chapter)).rejects.toBeInstanceOf(NotFoundError);
    repo.updateEducation.mockResolvedValueOnce(false);
    await expect(updateEducation("nope", education)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects stale reorders of chapters and of qualifications", async () => {
    await expect(reorderChapters(["c1"])).rejects.toMatchObject({ code: "stale_order" });
    await expect(reorderEducation(["e2", "e3"])).rejects.toMatchObject({ code: "stale_order" });
    expect(repo.setOrder).not.toHaveBeenCalled();
    expect(repo.setEducationOrder).not.toHaveBeenCalled();

    await reorderEducation(["e2", "e1"]);
    expect(repo.setEducationOrder).toHaveBeenCalledWith(["e2", "e1"]);
  });
});
