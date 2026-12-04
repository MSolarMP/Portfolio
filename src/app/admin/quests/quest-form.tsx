"use client";

import { useState } from "react";
import { FormField, fieldClass } from "@/components/admin/form-field";
import { createdState, useEditorForm } from "@/components/admin/use-editor-form";
import { RichTextEditor } from "@/components/admin/rich-text-editor";
import { SaveBar } from "@/components/admin/save-bar";
import { MediaListPicker } from "@/components/admin/media-list-picker";
import { MediaPicker } from "@/components/admin/media-picker";
import { VisibilityFields } from "@/components/admin/visibility-fields";
import type { QuestKind, Rarity, Status } from "@/generated/prisma/enums";
import { type RichDoc, richTextKey } from "@/lib/rich-text";
import { parseStack, slugify, STACK_MAX } from "@/lib/validation/fields";
import {
  QUEST_SECTIONS,
  type QuestSection,
  SCREENSHOTS_MAX,
  SUMMARY_MAX,
} from "@/modules/quests/quests.schema";
import type { MediaOption } from "@/modules/media";
import { createQuestAction, updateQuestAction } from "@/modules/quests/quests.actions";
import { KIND_LABELS, RARITY_LABELS } from "./labels";

export type Values = {
  title: string;
  slug: string;
  kind: QuestKind;
  rarity: Rarity;
  client: string;
  role: string;
  summary: string;
  /** Comma-separated, as typed. */
  stack: string;
  repoUrl: string;
  liveUrl: string;
  chapterId: string;
  /** Media id of the architecture diagram, "" for none. */
  diagramId: string;
  /** Media id of the short screen recording, "" for none. */
  videoId: string;
  /** Media ids of the screenshots, in display order. */
  screenshotIds: string[];
  /** Each section's Tiptap JSON as a string, "" when empty. */
  sections: Record<QuestSection, string>;
  status: Status;
  featured: boolean;
};

type ChapterOption = { id: string; numeral: string; role: string; company: string };

export const blankValues: Values = {
  title: "",
  slug: "",
  kind: "CLIENT",
  rarity: "EPIC",
  client: "",
  role: "",
  summary: "",
  stack: "",
  repoUrl: "",
  liveUrl: "",
  chapterId: "",
  diagramId: "",
  videoId: "",
  screenshotIds: [],
  sections: Object.fromEntries(QUEST_SECTIONS.map((s) => [s.key, ""])) as Values["sections"],
  status: "DRAFT",
  featured: false,
};

/** Reduce to what the server would store, so "unsaved changes" ignores whitespace etc. */
function normalise(v: Values): Values {
  return {
    ...v,
    title: v.title.trim(),
    slug: v.slug.trim(),
    client: v.client.trim(),
    role: v.role.trim(),
    summary: v.summary.trim(),
    stack: parseStack(v.stack).join(", "),
    repoUrl: v.repoUrl.trim(),
    liveUrl: v.liveUrl.trim(),
    sections: Object.fromEntries(
      QUEST_SECTIONS.map((s) => [s.key, richTextKey(v.sections[s.key])]),
    ) as Values["sections"],
  };
}

/** The form's values in the shape the quest schema expects (sections as Tiptap objects). */
function toBody(v: Values) {
  const { sections, ...rest } = normalise(v);
  return {
    ...rest,
    diagramId: rest.diagramId || null,
    videoId: rest.videoId || null,
    ...Object.fromEntries(
      QUEST_SECTIONS.map((s) => [
        s.key,
        sections[s.key] ? (JSON.parse(sections[s.key]) as RichDoc) : null,
      ]),
    ),
  };
}

const card = "bg-vellum border-rule flex flex-col gap-4 rounded border px-4 py-5 sm:px-5";

/** Create (no `id`) or edit (with `id`) a quest. Same pattern as the side quest form. */
export function QuestForm({
  id,
  initial,
  chapters,
  media,
  videos,
  justCreated = false,
}: {
  id?: string;
  initial: Values;
  chapters: ChapterOption[];
  /** Vault images to pick the diagram and screenshots from. */
  media: MediaOption[];
  /** Vault videos to pick the screen recording from. */
  videos: MediaOption[];
  justCreated?: boolean;
}) {
  const {
    values,
    saved,
    setValues,
    set,
    dirty,
    state,
    formAction,
    pending,
    errors,
    revert,
    revision,
  } = useEditorForm<Values>({
    initial,
    normalise: normalise,
    submit: (v) => (id ? updateQuestAction(id, toBody(v)) : createQuestAction(toBody(v))),
    initialState: justCreated ? createdState() : undefined,
  });
  const [slugTouched, setSlugTouched] = useState(Boolean(id));

  const stackCount = parseStack(values.stack).length;

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <section className={card}>
        <h2 className="label-caps">Basics</h2>

        <FormField
          label="Title"
          error={errors.title}
          hint="The themed name, e.g. The Great Migration."
        >
          {(field) => (
            <input
              {...field}
              name="title"
              required
              maxLength={100}
              value={values.title}
              onChange={(e) => {
                const title = e.target.value;
                setValues((v) => ({ ...v, title, slug: slugTouched ? v.slug : slugify(title) }));
              }}
              className={`${fieldClass} font-display text-lg`}
            />
          )}
        </FormField>

        <FormField
          label="Slug"
          error={errors.slug}
          hint={
            <>
              The page address: <code className="font-mono">/quests/{values.slug || "…"}</code>.
              Changing it breaks old links.
            </>
          }
        >
          {(field) => (
            <input
              {...field}
              name="slug"
              required
              maxLength={80}
              autoCapitalize="none"
              spellCheck={false}
              value={values.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value);
              }}
              className={`${fieldClass} font-mono text-sm`}
            />
          )}
        </FormField>

        <fieldset className="flex flex-col gap-1">
          <legend className="font-sans text-sm font-bold">Kind</legend>
          <div className="flex flex-wrap gap-x-6">
            {(["CLIENT", "PERSONAL"] as const).map((k) => (
              <label key={k} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="kind"
                  value={k}
                  checked={values.kind === k}
                  onChange={() => set("kind", k)}
                  className="accent-oxblood h-5 w-5"
                />
                {KIND_LABELS[k]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Client"
            error={errors.client}
            hint={values.kind === "PERSONAL" ? "Optional for personal projects." : undefined}
          >
            {(field) => (
              <input
                {...field}
                name="client"
                maxLength={80}
                value={values.client}
                onChange={(e) => set("client", e.target.value)}
                className={fieldClass}
              />
            )}
          </FormField>
          <FormField label="Your role" error={errors.role}>
            {(field) => (
              <input
                {...field}
                name="role"
                maxLength={80}
                value={values.role}
                onChange={(e) => set("role", e.target.value)}
                className={fieldClass}
              />
            )}
          </FormField>
          <FormField label="Rarity" error={errors.rarity} hint="How big a deal it was.">
            {(field) => (
              <select
                {...field}
                name="rarity"
                value={values.rarity}
                onChange={(e) => set("rarity", e.target.value as Rarity)}
                className={`${fieldClass} min-h-11`}
              >
                {(["LEGENDARY", "EPIC", "RARE"] as const).map((r) => (
                  <option key={r} value={r}>
                    {RARITY_LABELS[r]}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField
            label="Chronicle chapter"
            error={errors.chapterId}
            hint="The job this quest belongs to."
          >
            {(field) => (
              <select
                {...field}
                name="chapterId"
                value={values.chapterId}
                onChange={(e) => set("chapterId", e.target.value)}
                className={`${fieldClass} min-h-11`}
              >
                <option value="">None</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.numeral}. {c.role}, {c.company}
                  </option>
                ))}
              </select>
            )}
          </FormField>
        </div>
      </section>

      <section className={card}>
        <h2 className="label-caps">Card</h2>
        <FormField
          label="Summary"
          error={errors.summary}
          hint={`One or two sentences for the quest card. ${values.summary.length}/${SUMMARY_MAX}`}
        >
          {(field) => (
            <textarea
              {...field}
              name="summary"
              required
              maxLength={SUMMARY_MAX}
              value={values.summary}
              onChange={(e) => set("summary", e.target.value)}
              className={`${fieldClass} field-sizing-content min-h-20 font-serif text-base`}
            />
          )}
        </FormField>
        <FormField
          label="Stack"
          error={errors.stack}
          hint={`Separate with commas, e.g. Next.js, Prisma, PostgreSQL. ${stackCount}/${STACK_MAX}`}
        >
          {(field) => (
            <input
              {...field}
              name="stack"
              value={values.stack}
              onChange={(e) => set("stack", e.target.value)}
              className={fieldClass}
            />
          )}
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Code link" error={errors.repoUrl} hint="Public repo, if any.">
            {(field) => (
              <input
                {...field}
                name="repoUrl"
                type="url"
                inputMode="url"
                placeholder="https://github.com/…"
                value={values.repoUrl}
                onChange={(e) => set("repoUrl", e.target.value)}
                className={fieldClass}
              />
            )}
          </FormField>
          <FormField label="Live link" error={errors.liveUrl} hint="The product, if it's public.">
            {(field) => (
              <input
                {...field}
                name="liveUrl"
                type="url"
                inputMode="url"
                placeholder="https://…"
                value={values.liveUrl}
                onChange={(e) => set("liveUrl", e.target.value)}
                className={fieldClass}
              />
            )}
          </FormField>
        </div>
      </section>

      <section className={card}>
        <div>
          <h2 className="label-caps">Video and screenshots</h2>
          <p className="text-ink-faded text-sm">
            Shown near the top of the case study. The first screenshot is also the quest&apos;s card
            image (the diagram is used when there are none).
          </p>
        </div>
        <MediaPicker
          name="videoId"
          kind="video"
          label="Video"
          hint="One short screen recording of the product in use. Upload it in the Media vault first."
          error={errors.videoId}
          options={videos}
          value={values.videoId}
          onChange={(videoId) => set("videoId", videoId)}
        />
        <MediaListPicker
          name="screenshotIds"
          label="Screenshots"
          hint="Shown in this order. Give each one alt text and a caption in the Media vault."
          error={errors.screenshotIds}
          options={media}
          value={values.screenshotIds}
          onChange={(ids) => set("screenshotIds", ids)}
          max={SCREENSHOTS_MAX}
        />
      </section>

      <section className={card}>
        <div>
          <h2 className="label-caps">Case study</h2>
          <p className="text-ink-faded text-sm">Leave a section empty to hide it.</p>
        </div>
        <MediaPicker
          name="diagramId"
          label="Architecture diagram"
          hint="An image of how the system fits together. Make it in any tool, export a PNG, upload it to the vault."
          error={errors.diagramId}
          options={media}
          value={values.diagramId}
          onChange={(diagramId) => set("diagramId", diagramId)}
        />
        {QUEST_SECTIONS.map((s) => (
          <RichTextEditor
            key={`${s.key}-${revision}`}
            name={s.key}
            label={s.label}
            hint={s.hint}
            error={errors[s.key]}
            initial={parseDoc(saved.sections[s.key])}
            onChange={(json) =>
              setValues((v) => ({ ...v, sections: { ...v.sections, [s.key]: json } }))
            }
          />
        ))}
      </section>

      <VisibilityFields
        status={values.status}
        featured={values.featured}
        featuredLabel="Featured: shown on the home page"
        onStatus={(s) => set("status", s)}
        onFeatured={(f) => set("featured", f)}
      />

      <SaveBar
        isNew={!id}
        createLabel="Create quest"
        cancelHref="/admin/quests"
        dirty={dirty}
        pending={pending}
        state={state}
        onRevert={revert}
      />
    </form>
  );
}

function parseDoc(json: string): RichDoc | null {
  return json ? (JSON.parse(json) as RichDoc) : null;
}
