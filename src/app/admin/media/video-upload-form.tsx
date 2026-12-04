"use client";

import { useState } from "react";
import { Button } from "@/components/admin/button";
import { FormField, fieldClass } from "@/components/admin/form-field";
import { formatBytes } from "@/lib/format";
import { VIDEO_MAX_BYTES, VIDEO_TYPES, videoFileError } from "@/modules/media/media.schema";
import { finishVideoUploadAction, startVideoUploadAction } from "@/modules/media/media.actions";

type Phase =
  | { step: "idle" }
  | { step: "uploading"; percent: number }
  | { step: "checking" }
  | { step: "error"; message: string; field?: "file" | "alt" };

/** The video's pixel size, read by the browser, so the page can reserve its space. */
function readVideoSize(file: File) {
  return new Promise<{ width: number | null; height: number | null }>((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (width: number | null, height: number | null) => {
      URL.revokeObjectURL(url);
      resolve({ width, height });
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => done(video.videoWidth || null, video.videoHeight || null);
    video.onerror = () => done(null, null);
    video.src = url;
  });
}

/** PUT with XHR rather than fetch: fetch can't report upload progress. */
function putWithProgress(url: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("cache-control", "max-age=31536000");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(String(xhr.status)));
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(file);
  });
}

/**
 * Uploads a short video in three steps: the server checks it and signs an upload URL,
 * the browser sends the file straight to Storage (past Vercel's 4.5 MB request cap),
 * then the server checks what arrived and opens the new video.
 */
export function VideoUploadForm() {
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const busy = phase.step === "uploading" || phase.step === "checking";

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    const problem = videoFileError(file);
    if (problem || !file) {
      setPhase({ step: "error", message: problem ?? "Choose a video.", field: "file" });
      return;
    }

    setPhase({ step: "uploading", percent: 0 });
    const size = await readVideoSize(file);
    const start = await startVideoUploadAction({
      filename: file.name,
      type: file.type,
      size: file.size,
      alt,
    });
    if (start.status !== "ready") {
      const errors = start.status === "error" ? start.fieldErrors : undefined;
      setPhase({
        step: "error",
        message:
          errors?.file ?? errors?.alt ?? (start.status === "error" ? start.message : "Try again."),
        field: errors?.alt ? "alt" : "file",
      });
      return;
    }

    try {
      await putWithProgress(start.uploadUrl, file, (percent) =>
        setPhase({ step: "uploading", percent }),
      );
    } catch {
      setPhase({ step: "error", message: "The upload was interrupted. Try again." });
      // Step 2 still runs: it finds nothing (or a partial file) and removes the row.
    }

    setPhase((p) => (p.step === "error" ? p : { step: "checking" }));
    // On success this redirects to the new video, so it only returns on failure.
    const finish = await finishVideoUploadAction(start.id, size);
    if (finish.status === "error") {
      setPhase({
        step: "error",
        message: finish.fieldErrors?.file ?? finish.message,
        field: "file",
      });
    }
  }

  const fileError = phase.step === "error" && phase.field === "file" ? phase.message : undefined;
  const altError = phase.step === "error" && phase.field === "alt" ? phase.message : undefined;

  return (
    <form
      onSubmit={upload}
      className="bg-vellum border-rule flex flex-col gap-4 rounded border px-4 py-5 sm:px-5"
    >
      <h2 className="label-caps">Upload a video</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <FormField
          label="Video"
          error={fileError}
          hint={
            file
              ? `${file.name} · ${formatBytes(file.size)}`
              : `A short screen recording: MP4 or WebM, up to ${VIDEO_MAX_BYTES / 1024 / 1024} MB. It's served as uploaded, so use screen recordings, not phone videos (they can carry location data).`
          }
        >
          {(field) => (
            <input
              {...field}
              type="file"
              name="file"
              required
              accept={VIDEO_TYPES.join(",")}
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPhase({ step: "idle" });
              }}
              className={`${fieldClass} file:bg-aged file:text-ink file:mr-3 file:rounded file:border-0 file:px-3 file:py-1.5 file:font-bold`}
            />
          )}
        </FormField>
        <FormField
          label="Description"
          error={altError}
          hint="What the clip shows, for people who can't watch it. You can add it later."
        >
          {(field) => (
            <input
              {...field}
              name="alt"
              maxLength={200}
              value={alt}
              disabled={busy}
              onChange={(e) => setAlt(e.target.value)}
              className={fieldClass}
            />
          )}
        </FormField>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || !file}>
          {phase.step === "uploading"
            ? `Uploading… ${phase.percent}%`
            : phase.step === "checking"
              ? "Checking…"
              : "Upload video"}
        </Button>
        {phase.step === "uploading" && (
          <progress
            max={100}
            value={phase.percent}
            aria-label="Upload progress"
            className="accent-oxblood h-2 w-40"
          />
        )}
        <p aria-live="polite" className="text-sm">
          {phase.step === "error" && !phase.field && (
            <span className="text-oxblood font-bold">{phase.message}</span>
          )}
        </p>
      </div>
    </form>
  );
}
