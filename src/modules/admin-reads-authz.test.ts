/**
 * Admin-only reads must check the Keeper themselves, not rely on the admin layout.
 *
 * A forged client-navigation (RSC) request can ask Next.js to render a page without
 * re-running the layouts above it, so `AdminGate` alone does not protect what a page
 * reads. Every admin read in a service therefore calls `requireAdmin()` first.
 *
 * This test makes `requireAdmin()` refuse, calls every admin read and checks it stops
 * before the database. It also checks that every `list*` / `get*` / `count*` a service
 * exports is classified below, so a new read has to be marked public or admin on purpose.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const touched: string[] = [];
const record = (what: string) => () => {
  touched.push(what);
  throw new Error(`${what} was reached without an access check`);
};
const dbProxy = new Proxy(
  {},
  {
    get: (_t, model) =>
      new Proxy(() => {}, {
        get: (_t2, method) => record(`db.${String(model)}.${String(method)}`),
        apply: () => record(`db.${String(model)}()`)(),
      }),
  },
);

class Refused extends Error {}

vi.mock("@/modules/auth", () => ({
  requireAdmin: vi.fn(async () => {
    throw new Refused("not the Keeper");
  }),
}));
vi.mock("@/db", () => ({ db: dbProxy, jsonOrNull: record("jsonOrNull") }));
vi.mock("@/modules/media/media.storage", () => ({
  buckets: { originals: "originals", public: "media" },
  putObject: record("storage.putObject"),
  removeObjects: record("storage.removeObjects"),
  publicUrl: record("storage.publicUrl"),
}));
vi.mock("next/cache", () => ({
  updateTag: record("updateTag"),
  revalidateTag: record("revalidateTag"),
  cacheLife: () => {},
  cacheTag: () => {},
}));

/** Reads only the Keeper may make. Each must refuse before touching anything. */
const ADMIN_READS = new Set([
  "chronicle.listChapters",
  "chronicle.getChapter",
  "chronicle.listChapterOptions",
  "chronicle.listEducation",
  "commendations.listCommendations",
  "commendations.getCommendation",
  "content.listContentBlocks",
  "media.listMedia",
  "media.getMedia",
  "media.listMediaOptions",
  "media.listVideoOptions",
  "messages.listMessages",
  "messages.countMessages",
  "messages.getMessage",
  "notifications.listDeliveryLog",
  "quests.listQuests",
  "quests.getQuest",
  "quests.countQuests",
  "settings.getSettings",
  "settings.getCvFile",
  "side-quests.listSideQuests",
  "side-quests.getSideQuest",
  "side-quests.countSideQuests",
  "skills.listSkills",
]);

/** Reads that serve the public site (published content only). Reviewed, deliberate. */
const PUBLIC_READS = new Set([
  "chronicle.getChronicle",
  "chronicle.getExperience",
  "chronicle.getEducation",
  "commendations.listPublishedCommendations",
  "content.getPageCopy",
  "quests.getFeaturedQuests",
  "quests.listPublishedQuests",
  "quests.getPublishedQuest",
  "settings.getPublicSettings",
  "settings.getCvDownload",
  "settings.getPortrait",
  // Vault images already sit in the public bucket; callers decide which one to show.
  "media.getPublicImage",
  "side-quests.listPublishedSideQuests",
  "side-quests.getPublishedSideQuest",
  "skills.getSkills",
]);

const services = import.meta.glob<Record<string, unknown>>("/src/modules/*/*.service.ts");

beforeEach(() => {
  touched.length = 0;
});

describe("admin reads", () => {
  it("finds the service files", () => {
    expect(Object.keys(services).length).toBeGreaterThanOrEqual(9);
  });

  for (const [path, load] of Object.entries(services)) {
    const area = path.split("/")[3];

    it(`${area}: every admin read refuses a non-Keeper, and every read is classified`, async () => {
      const mod = await load();
      for (const [name, fn] of Object.entries(mod)) {
        if (typeof fn !== "function" || !/^(list|get|count)[A-Z]/.test(name)) continue;
        const key = `${area}.${name}`;
        if (PUBLIC_READS.has(key)) continue;
        expect(ADMIN_READS.has(key), `${key} is not listed as an admin or public read`).toBe(true);

        touched.length = 0;
        await expect(
          (fn as (...a: unknown[]) => Promise<unknown>)("some-id"),
          `${key} did not refuse`,
        ).rejects.toBeInstanceOf(Refused);
        expect(touched, `${key} reached: ${touched.join(", ")}`).toEqual([]);
      }
    });
  }
});
