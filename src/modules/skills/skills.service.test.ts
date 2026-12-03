import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, DuplicateError, NotFoundError } from "@/lib/errors";
import { createSkill, reorderSkills, updateSkill } from "./skills.service";

const repo = vi.hoisted(() => ({
  create: vi.fn(async () => ({ id: "s1" })),
  nextOrder: vi.fn(async (category: string) => (category === "backend" ? 7 : 2)),
  findCategory: vi.fn(async () => ({ category: "frontend" }) as { category: string } | null),
  update: vi.fn(async () => {}),
  idsInCategory: vi.fn(async () => ["a", "b"]),
  setOrder: vi.fn(async () => {}),
}));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("./skills.repository", () => repo);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: () => {}, cacheTag: () => {} }));

beforeEach(() => vi.clearAllMocks());

describe("skill service", () => {
  it("adds a skill at the bottom of its category", async () => {
    await createSkill({ name: "Go", category: "backend", headline: false });
    expect(repo.create).toHaveBeenCalledWith(
      { name: "Go", category: "backend", headline: false },
      7,
    );
    expect(revalidateTag).toHaveBeenCalledWith("skills", { expire: 0 });
  });

  it("turns a duplicate name in the category into a conflict on the name field", async () => {
    repo.create.mockRejectedValueOnce(new DuplicateError(["name", "category"]));
    const err = await createSkill({ name: "Go", category: "backend", headline: false }).catch(
      (e) => e,
    );
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.errors).toHaveProperty("name");
  });

  it("moves a skill to the bottom of its new category, and only when the category changes", async () => {
    await updateSkill("s1", { category: "backend" });
    expect(repo.update).toHaveBeenLastCalledWith("s1", { category: "backend", order: 7 });
    await updateSkill("s1", { name: "React 19", category: "frontend" });
    expect(repo.update).toHaveBeenLastCalledWith("s1", { name: "React 19", category: "frontend" });
  });

  it("404s an update of a skill that's gone", async () => {
    repo.findCategory.mockResolvedValueOnce(null);
    await expect(updateSkill("nope", { headline: true })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("checks a reorder against that category's skills only", async () => {
    await expect(reorderSkills("frontend", ["a"])).rejects.toMatchObject({ code: "stale_order" });
    await reorderSkills("frontend", ["b", "a"]);
    expect(repo.idsInCategory).toHaveBeenCalledWith("frontend");
    expect(repo.setOrder).toHaveBeenCalledWith(["b", "a"]);
  });
});
