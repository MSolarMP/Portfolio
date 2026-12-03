"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/admin/button";
import { DeleteButton } from "@/components/admin/delete-button";
import { FormField, fieldClass } from "@/components/admin/form-field";
import { type ActionState, idle } from "@/lib/action-state";
import { formatBytes, formatDate } from "@/lib/format";
import type { CvFile } from "@/modules/settings";
import { removeCvAction, uploadCvAction } from "@/modules/settings/settings.actions";

/**
 * The CV behind "Download CV" on the site. Uploading replaces the current file.
 * Use a copy without your phone number: anyone can download it.
 */
export function CvForm({ current, url }: { current: CvFile | null; url: string | null }) {
  const [file, setFile] = useState<File | null>(null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(uploadCvAction, idle);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};

  return (
    <section className="bg-vellum border-rule flex flex-col gap-4 rounded border px-4 py-5 sm:px-5">
      <h2 className="label-caps">CV download</h2>
      {current ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            <b>{current.name}</b>{" "}
            <span className="text-ink-faded">
              · {formatBytes(current.size)} · uploaded {formatDate(current.uploadedAt)}
            </span>
            {url && (
              <>
                {" · "}
                <a href={url} className="text-oxblood font-bold underline">
                  Download
                </a>
              </>
            )}
          </p>
          <DeleteButton
            action={removeCvAction}
            ariaLabel="Remove the CV"
            title="Remove the CV?"
            description="The Download CV button disappears from the site straight away."
            confirmLabel="Remove CV"
          />
        </div>
      ) : (
        <p className="text-ink-faded">No CV uploaded yet, so the site shows no download button.</p>
      )}

      <form action={formAction} className="flex flex-col gap-3">
        <FormField
          label={current ? "Replace with a new PDF" : "Upload a PDF"}
          error={errors.file}
          hint={
            file
              ? `${file.name} · ${formatBytes(file.size)}`
              : "Up to 4 MB. Anyone can download it, so use a version without your phone number."
          }
        >
          {(field) => (
            <input
              {...field}
              type="file"
              name="file"
              required
              accept="application/pdf,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className={`${fieldClass} file:bg-aged file:text-ink file:mr-3 file:rounded file:border-0 file:px-3 file:py-1.5 file:font-bold`}
            />
          )}
        </FormField>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending || !file}>
            {pending ? "Uploading…" : "Upload CV"}
          </Button>
          <p aria-live="polite" className="text-sm">
            {state.status === "error" && !state.fieldErrors ? (
              <span className="text-oxblood font-bold">{state.message}</span>
            ) : state.status === "success" ? (
              <span className="text-moss-text font-bold">{state.message}</span>
            ) : null}
          </p>
        </div>
      </form>
    </section>
  );
}
