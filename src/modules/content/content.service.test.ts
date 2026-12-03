import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { updateContentRich, updateContentText } from "./content.service";

const repo = vi.hoisted(() => ({
  findMeta: vi.fn(
    async (key: string) =>
      ({
        "home.hero.tagline": { page: "home", label: "Tagline", type: "TEXT" },
        "about.story": { page: "about", label: "Story", type: "RICHTEXT" },
      })[key] ?? null,
  ),
  setText: vi.fn(async () => {}),
  setRich: vi.fn(async () => {}),
}));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("./content.repository", () => repo);
vi.mock("@/modules/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheLife: () => {}, cacheTag: () => {} }));

const doc = { type: "doc", content: [] } as never;

beforeEach(() => vi.clearAllMocks());

describe("content service", () => {
  it("saves a plain-text block and refreshes only its page", async () => {
    await expect(updateContentText("home.hero.tagline", "Hi")).resolves.toEqual({
      label: "Tagline",
    });
    expect(repo.setText).toHaveBeenCalledWith("home.hero.tagline", "Hi");
    expect(revalidateTag).toHaveBeenCalledExactlyOnceWith("content:home", { expire: 0 });
  });

  it("refuses to save text into a rich-text block, and the other way round", async () => {
    await expect(updateContentText("about.story", "x")).rejects.toBeInstanceOf(ValidationError);
    await expect(updateContentRich("home.hero.tagline", doc)).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(repo.setText).not.toHaveBeenCalled();
    expect(repo.setRich).not.toHaveBeenCalled();
  });

  it("404s an unknown key", async () => {
    await expect(updateContentText("nope", "x")).rejects.toBeInstanceOf(NotFoundError);
  });
});
