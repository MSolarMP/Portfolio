import "server-only";
import { db, jsonOrNull } from "@/db";
import { translatePrismaError } from "@/db/prisma-errors";
import { publicImageSelect, publicVideoSelect } from "@/modules/media";
import { QUEST_SECTIONS, type QuestInput, type QuestSection } from "./quests.schema";

/** Quests (case studies). Prisma queries only. */

const displayOrder = [{ order: "asc" as const }, { createdAt: "asc" as const }];

/** JSON columns need SQL NULL; empty sections are stored as NULL. Screenshots are a separate table. */
function toData(quest: QuestInput) {
  const { screenshotIds, ...input } = quest;
  void screenshotIds; // stored in QuestScreenshot, not on the row
  const sections = Object.fromEntries(
    QUEST_SECTIONS.map((s) => [s.key, jsonOrNull(input[s.key])]),
  ) as Record<QuestSection, ReturnType<typeof jsonOrNull>>;
  return { ...input, ...sections };
}

const screenshotRows = (ids: string[]) => ids.map((mediaId, order) => ({ mediaId, order }));

export function findAll() {
  return db.quest.findMany({
    orderBy: displayOrder,
    select: {
      id: true,
      title: true,
      slug: true,
      client: true,
      kind: true,
      rarity: true,
      status: true,
      featured: true,
      updatedAt: true,
    },
  });
}

/** One quest for the editor, with its screenshot ids in order. */
export async function findById(id: string) {
  const row = await db.quest.findUnique({
    where: { id },
    include: { screenshots: { orderBy: { order: "asc" }, select: { mediaId: true } } },
  });
  if (!row) return null;
  const { screenshots, ...quest } = row;
  return { ...quest, screenshotIds: screenshots.map((s) => s.mediaId) };
}

export function findSlug(id: string) {
  return db.quest.findUnique({ where: { id }, select: { slug: true } });
}

export function findPublishedFeatured() {
  return db.quest.findMany({
    where: { status: "PUBLISHED", featured: true },
    orderBy: displayOrder,
    select: publicCard,
  });
}

const publicCard = {
  slug: true,
  title: true,
  client: true,
  kind: true,
  rarity: true,
  summary: true,
  stack: true,
  diagram: { select: publicImageSelect },
  // The card shows the first screenshot, or the diagram when there are none.
  screenshots: {
    orderBy: { order: "asc" },
    take: 1,
    select: { media: { select: publicImageSelect } },
  },
} as const;

/** Published quests for the board, in display order. */
export function findPublished() {
  return db.quest.findMany({
    where: { status: "PUBLISHED" },
    orderBy: displayOrder,
    select: publicCard,
  });
}

/** One published quest with everything the case study page shows. */
export function findPublishedBySlug(slug: string) {
  return db.quest.findFirst({
    where: { slug, status: "PUBLISHED" },
    select: {
      ...publicCard,
      screenshots: {
        orderBy: { order: "asc" },
        select: { media: { select: publicImageSelect } },
      },
      role: true,
      repoUrl: true,
      liveUrl: true,
      briefing: true,
      problem: true,
      constraints: true,
      approach: true,
      bossFight: true,
      outcome: true,
      loot: true,
      video: { select: publicVideoSelect },
      chapter: {
        select: { numeral: true, role: true, company: true, startDate: true, endDate: true },
      },
    },
  });
}

export async function counts() {
  const [total, drafts] = await Promise.all([
    db.quest.count(),
    db.quest.count({ where: { status: "DRAFT" } }),
  ]);
  return { total, drafts };
}

export async function nextOrder() {
  const last = await db.quest.aggregate({ _max: { order: true } });
  return (last._max.order ?? -1) + 1;
}

export async function create(input: QuestInput, order: number) {
  try {
    return await db.quest.create({
      data: {
        ...toData(input),
        order,
        screenshots: { create: screenshotRows(input.screenshotIds) },
      },
      select: { id: true },
    });
  } catch (err) {
    translatePrismaError(err);
  }
}

/** Replaces the fields and the screenshot list in one transaction. False when the row doesn't exist. */
export async function update(id: string, input: QuestInput) {
  try {
    return await db.$transaction(async (tx) => {
      const { count } = await tx.quest.updateMany({ where: { id }, data: toData(input) });
      if (count === 0) return false;
      await tx.questScreenshot.deleteMany({ where: { questId: id } });
      await tx.questScreenshot.createMany({
        data: screenshotRows(input.screenshotIds).map((r) => ({ ...r, questId: id })),
      });
      return true;
    });
  } catch (err) {
    translatePrismaError(err);
  }
}

/** Deletes and returns the old slug (null if it was already gone), in one transaction. */
export async function remove(id: string) {
  const [gone] = await db.$transaction([
    db.quest.findMany({ where: { id }, select: { slug: true } }),
    db.quest.deleteMany({ where: { id } }),
  ]);
  return gone[0]?.slug ?? null;
}

export async function allIds() {
  return (await db.quest.findMany({ select: { id: true } })).map((r) => r.id);
}

export async function setOrder(ids: string[]) {
  await db.$transaction(
    ids.map((id, order) => db.quest.update({ where: { id }, data: { order } })),
  );
}
