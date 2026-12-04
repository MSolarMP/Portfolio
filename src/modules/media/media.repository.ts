import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/db";

/** Media rows. Prisma queries only: no storage, no image processing, no caching. */

export function findAll() {
  return db.media.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      kind: true,
      key: true,
      filename: true,
      width: true,
      height: true,
      bytes: true,
      alt: true,
      blurData: true,
      variants: true,
      state: true,
    },
  });
}

/** One file, with the side quests and quests that use it. */
export function findByIdWithUsage(id: string) {
  return db.media.findUnique({
    where: { id },
    include: {
      coverOf: { select: { id: true, title: true } },
      diagramOf: { select: { id: true, title: true } },
      videoOf: { select: { id: true, title: true } },
      screenshotOf: { select: { quest: { select: { id: true, title: true } } } },
    },
  });
}

export function findReadyImages() {
  return db.media.findMany({
    where: { state: "READY", kind: "IMAGE" },
    orderBy: { createdAt: "desc" },
    select: { id: true, filename: true, alt: true, width: true, height: true, variants: true },
  });
}

export function findReadyVideos() {
  return db.media.findMany({
    where: { state: "READY", kind: "VIDEO" },
    orderBy: { createdAt: "desc" },
    select: { id: true, filename: true, alt: true, width: true, height: true, key: true },
  });
}

/** One image with the columns `toPublicImage()` needs, or null. */
export function findPublicImage(id: string) {
  return db.media.findUnique({
    where: { id },
    select: {
      state: true,
      variants: true,
      width: true,
      height: true,
      alt: true,
      caption: true,
      blurData: true,
    },
  });
}

/** True if the row exists (and, given `kind`, is a READY file of that kind). */
export async function exists(id: string, kind?: "IMAGE" | "VIDEO") {
  const where = kind ? { id, kind, state: "READY" as const } : { id };
  return (await db.media.count({ where })) > 0;
}

export function findFiles(id: string) {
  return db.media.findUnique({
    where: { id },
    select: { kind: true, state: true, key: true, variants: true },
  });
}

/** Marks an uploaded video READY with what was checked on the server. False if it's gone. */
export async function markVideoReady(
  id: string,
  data: { bytes: number; width: number | null; height: number | null },
) {
  const { count } = await db.media.updateMany({
    where: { id, kind: "VIDEO", state: "UPLOADING" },
    data: { ...data, state: "READY" },
  });
  return count > 0;
}

export function create(data: Prisma.MediaUncheckedCreateInput) {
  return db.media.create({ data, select: { id: true } });
}

/** Returns false when the row doesn't exist. */
export async function updateDetails(
  id: string,
  data: { alt: string | null; caption: string | null },
) {
  const { count } = await db.media.updateMany({ where: { id }, data });
  return count > 0;
}

/**
 * Idempotent. Covers, diagrams and videos pointing at it are cleared by the foreign key
 * (SET NULL); screenshot links are deleted (CASCADE).
 */
export async function remove(id: string) {
  await db.media.deleteMany({ where: { id } });
}
