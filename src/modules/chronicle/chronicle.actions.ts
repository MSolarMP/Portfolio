"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, fromServiceError, invalid, success } from "@/lib/action-state";
import { reorderSchema } from "@/lib/validation/reorder";
import { idArg } from "@/lib/validation/fields";
import { requireAdmin } from "@/modules/auth";
import { chapterSchema, educationSchema } from "./chronicle.schema";
import * as service from "./chronicle.service";

/** Controllers for the Chronicle editor. */

const LIST = "/admin/chronicle";

export async function createChapterAction(input: unknown): Promise<ActionState> {
  await requireAdmin(`${LIST}/new`);
  const parsed = chapterSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { id } = await service.createChapter(parsed.data);
  redirect(`${LIST}/${id}?created=1`);
}

export async function updateChapterAction(rawId: unknown, input: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const id = idArg.parse(rawId);
  const parsed = chapterSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await service.updateChapter(id, parsed.data);
  } catch (err) {
    return fromServiceError(err);
  }
  refresh();
  return success(`Saved “${parsed.data.role}, ${parsed.data.company}”.`);
}

export async function deleteChapterAction(rawId: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const id = idArg.parse(rawId);
  await service.deleteChapter(id);
  redirect(LIST);
}

export async function reorderChaptersAction(ids: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const parsed = reorderSchema.safeParse({ ids });
  if (!parsed.success) return { status: "error", message: "That order couldn't be read." };
  try {
    await service.reorderChapters(parsed.data.ids);
  } catch (err) {
    return fromServiceError(err);
  }
  return success("Order saved.");
}

// ── Education ("Training grounds", edited on the Chronicle list page) ──

export async function createEducationAction(input: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  await service.createEducation(parsed.data);
  refresh();
  return success(`Added “${parsed.data.title}”.`);
}

export async function updateEducationAction(rawId: unknown, input: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const id = idArg.parse(rawId);
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await service.updateEducation(id, parsed.data);
  } catch (err) {
    return fromServiceError(err);
  }
  refresh();
  return success("Saved.");
}

export async function deleteEducationAction(rawId: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const id = idArg.parse(rawId);
  await service.deleteEducation(id);
  refresh();
  return success("Deleted.");
}

export async function reorderEducationAction(ids: unknown): Promise<ActionState> {
  await requireAdmin(LIST);
  const parsed = reorderSchema.safeParse({ ids });
  if (!parsed.success) return { status: "error", message: "That order couldn't be read." };
  try {
    await service.reorderEducation(parsed.data.ids);
  } catch (err) {
    return fromServiceError(err);
  }
  return success("Order saved.");
}
