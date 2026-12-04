import "server-only";
import { requireAdmin } from "@/modules/auth";
import { cacheLife, cacheTag } from "next/cache";
import { invalidate } from "@/lib/cache";
import { tags } from "@/lib/cache-tags";
import {
  ConflictError,
  DuplicateError,
  MissingReferenceError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { readRichDoc } from "@/lib/rich-text";
import { isSameSet } from "@/lib/validation/reorder";
import { chapterExists } from "@/modules/chronicle";
import { mediaExists, toPublicImage, toPublicVideo, type PublicImage } from "@/modules/media";
import * as repo from "./quests.repository";
import { QUEST_SECTIONS, type QuestInput } from "./quests.schema";

/**
 * Quests: the case studies. A quest can link to a Chronicle chapter and show a diagram,
 * a short video and screenshots from the media vault; links are checked through those
 * modules' public APIs.
 */

const RESOURCE = "Quest";

// ── Reads ────────────────────────────────────────────────────

/** Admin: every quest in display order. */
export async function listQuests() {
  await requireAdmin();
  return repo.findAll();
}

/** Admin: one quest for the editor, each section read back as clean rich text. Throws NotFoundError. */
export async function getQuest(id: string) {
  await requireAdmin();
  const row = await repo.findById(id);
  if (!row) throw new NotFoundError(RESOURCE);
  const sections = Object.fromEntries(QUEST_SECTIONS.map((s) => [s.key, readRichDoc(row[s.key])]));
  return { ...row, ...sections };
}

type CardRow = Awaited<ReturnType<typeof repo.findPublished>>[number];

/** A quest as a card: its first screenshot (or else the diagram) becomes ready-to-use image URLs. */
function toCard({ diagram, screenshots, ...quest }: CardRow) {
  return {
    ...quest,
    image: toPublicImage(screenshots[0]?.media ?? null) ?? toPublicImage(diagram),
  };
}
export type QuestCard = ReturnType<typeof toCard>;

/** Public: every published quest marked featured, in display order. */
export async function getFeaturedQuests() {
  "use cache";
  cacheLife("max");
  cacheTag(tags.quests, tags.media);
  return (await repo.findPublishedFeatured()).map(toCard);
}

/** Public: every published quest, in display order (the Quest Board). */
export async function listPublishedQuests() {
  "use cache";
  cacheLife("max");
  cacheTag(tags.quests, tags.media);
  return (await repo.findPublished()).map(toCard);
}

/** The cached read behind `getPublishedQuest`; null when there's no such published quest. */
async function findPublishedQuest(slug: string) {
  "use cache";
  cacheLife("max");
  cacheTag(tags.quest(slug), tags.quests, tags.chronicle, tags.media);
  const row = await repo.findPublishedBySlug(slug);
  if (!row) return null;
  const { diagram, chapter, video, screenshots, ...quest } = row;
  const sections = QUEST_SECTIONS.map((s) => ({
    key: s.key,
    title: s.title,
    doc: readRichDoc(quest[s.key]),
  }));
  return {
    slug: quest.slug,
    title: quest.title,
    client: quest.client,
    kind: quest.kind,
    rarity: quest.rarity,
    summary: quest.summary,
    stack: quest.stack,
    role: quest.role,
    repoUrl: quest.repoUrl,
    liveUrl: quest.liveUrl,
    chapter,
    diagram: toPublicImage(diagram),
    video: toPublicVideo(video),
    screenshots: screenshots
      .map((s) => toPublicImage(s.media))
      .filter((image): image is PublicImage => image !== null),
    sections,
  };
}

/**
 * Public: one published quest for its case study page, with the previous and next
 * quests on the board. Throws NotFoundError for drafts and unknown slugs.
 */
export async function getPublishedQuest(slug: string) {
  const [quest, board] = await Promise.all([findPublishedQuest(slug), listPublishedQuests()]);
  if (!quest) throw new NotFoundError(RESOURCE);
  const i = board.findIndex((q) => q.slug === slug);
  const link = (q: QuestCard | undefined) => (q ? { slug: q.slug, title: q.title } : null);
  return { ...quest, previous: link(board[i - 1]), next: link(board[i + 1]) };
}
export type QuestPublic = Awaited<ReturnType<typeof getPublishedQuest>>;

/** Admin overview: how many quests, and how many are drafts. */
export async function countQuests() {
  await requireAdmin();
  return repo.counts();
}

// ── Writes ───────────────────────────────────────────────────

/** The linked chapter and media must still exist (another tab may have deleted them). */
async function checkLinks(input: QuestInput) {
  const errors: Record<string, string> = {};
  const [chapterOk, diagramOk, videoOk, screenshotsOk] = await Promise.all([
    !input.chapterId || chapterExists(input.chapterId),
    !input.diagramId || mediaExists(input.diagramId),
    !input.videoId || mediaExists(input.videoId, "VIDEO"),
    Promise.all(input.screenshotIds.map((id) => mediaExists(id, "IMAGE"))),
  ]);
  if (!chapterOk) errors.chapterId = "That chapter no longer exists. Pick another.";
  if (!diagramOk) errors.diagramId = "That image is no longer in the vault. Pick another.";
  if (!videoOk) errors.videoId = "That video is no longer in the vault. Pick another.";
  if (!screenshotsOk.every(Boolean)) {
    errors.screenshotIds = "A screenshot is no longer in the vault. Remove it and save again.";
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

function persistenceError(err: unknown): never {
  if (err instanceof DuplicateError) {
    throw new ConflictError("That slug is taken.", "slug_taken", {
      slug: "Another quest already uses this slug.",
    });
  }
  // A chapter or media file was deleted between the check and the write.
  if (err instanceof MissingReferenceError) {
    const field = err.field ?? "";
    if (field.includes("videoId")) {
      throw new ValidationError({ videoId: "That video was just deleted. Pick another." });
    }
    if (field.includes("mediaId")) {
      throw new ValidationError({
        screenshotIds: "A screenshot was just deleted. Remove it and save again.",
      });
    }
    if (field.includes("diagramId")) {
      throw new ValidationError({ diagramId: "That image was just deleted. Pick another." });
    }
    throw new ValidationError({ chapterId: "That chapter no longer exists. Pick another." });
  }
  throw err;
}

/** New quests go to the bottom of the list. */
export async function createQuest(input: QuestInput) {
  await checkLinks(input);
  const row = await repo.create(input, await repo.nextOrder()).catch(persistenceError);
  invalidate(tags.quests, tags.quest(input.slug));
  return row;
}

/** Replaces the quest's fields. A renamed slug also refreshes the old page. Throws NotFoundError. */
export async function updateQuest(id: string, input: QuestInput) {
  await checkLinks(input);
  const before = await repo.findSlug(id);
  if (!before) throw new NotFoundError(RESOURCE);
  if (!(await repo.update(id, input).catch(persistenceError))) throw new NotFoundError(RESOURCE);
  invalidate(tags.quests, tags.quest(input.slug));
  if (before.slug !== input.slug) invalidate(tags.quest(before.slug));
}

/** Idempotent. */
export async function deleteQuest(id: string) {
  const slug = await repo.remove(id);
  invalidate(tags.quests);
  if (slug) invalidate(tags.quest(slug));
}

/** Replaces the display order. `ids` must be exactly the current set. */
export async function reorderQuests(ids: string[]) {
  if (!isSameSet(ids, await repo.allIds())) {
    throw new ConflictError(
      "The list changed in another tab. Reload and try again.",
      "stale_order",
    );
  }
  await repo.setOrder(ids);
  invalidate(tags.quests);
}
