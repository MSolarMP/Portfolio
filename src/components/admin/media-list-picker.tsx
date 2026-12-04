"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { MediaOption } from "@/modules/media";
import { Button } from "./button";
import { MediaThumb } from "./media-picker";

/**
 * Picks an ordered list of images from the Media vault (e.g. a quest's screenshots).
 * The list shows each pick with move and remove buttons; "Add…" opens a native <dialog>
 * of checkboxes for the images not yet in the list. Posts each id in a hidden input
 * called `name`, in order.
 */
export function MediaListPicker({
  name,
  label,
  hint,
  error,
  options,
  value,
  onChange,
  max,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  options: MediaOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  max: number;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  // Ticked in the dialog, in the order they were ticked.
  const [picked, setPicked] = useState<string[]>([]);
  const byId = new Map(options.map((o) => [o.id, o]));
  const available = options.filter((o) => !value.includes(o.id));
  const room = max - value.length;

  function move(from: number, to: number) {
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  function toggle(optionId: string) {
    setPicked((p) =>
      p.includes(optionId)
        ? p.filter((x) => x !== optionId)
        : p.length < room
          ? [...p, optionId]
          : p,
    );
  }

  return (
    <fieldset
      aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ")}
      className="flex flex-col gap-2"
    >
      <legend className="font-sans text-sm font-bold">
        {label}{" "}
        <span className="text-ink-faded font-normal">
          · {value.length}/{max}
        </span>
      </legend>
      {value.map((v) => (
        <input key={v} type="hidden" name={name} value={v} />
      ))}

      {value.length > 0 && (
        <ol className="flex flex-col gap-2">
          {value.map((v, i) => {
            const option = byId.get(v);
            const title = option ? option.alt || option.filename : "Image missing";
            return (
              <li
                key={v}
                className="bg-vellum-light border-rule flex flex-wrap items-center gap-3 rounded border p-2"
              >
                <span className="bg-aged relative block aspect-[4/3] w-24 shrink-0 overflow-hidden rounded">
                  {option && <MediaThumb option={option} sizes="96px" />}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="text-ink-faded tabular-nums">{i + 1}. </span>
                  {title}
                </span>
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                    aria-label={`Move “${title}” up`}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={i === value.length - 1}
                    onClick={() => move(i, i + 1)}
                    aria-label={`Move “${title}” down`}
                  >
                    ↓
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => onChange(value.filter((x) => x !== v))}
                    aria-label={`Remove “${title}”`}
                  >
                    Remove
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div>
        <Button
          variant="secondary"
          disabled={room <= 0}
          onClick={() => {
            setPicked([]);
            dialog.current?.showModal();
          }}
        >
          {value.length ? "Add more…" : "Add screenshots…"}
        </Button>
      </div>

      {hint && (
        <p id={`${id}-hint`} className="text-ink-faded text-sm">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-oxblood text-sm font-bold">
          {error}
        </p>
      )}

      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="bg-vellum-light border-bronze text-ink backdrop:bg-ink/50 m-auto w-[min(56rem,calc(100%-2rem))] rounded border p-0"
      >
        <div className="flex max-h-[85vh] flex-col">
          <div className="border-rule flex items-center justify-between gap-4 border-b px-5 py-3">
            <h2 id={`${id}-title`} className="font-display text-xl font-bold">
              {label}
            </h2>
            <Link href="/admin/media" target="_blank" className="text-sm">
              Upload in the Media vault ↗
            </Link>
          </div>

          <div className="overflow-y-auto px-5 py-4">
            {available.length === 0 ? (
              <p className="text-ink-faded">
                {options.length === 0
                  ? "The vault has no images yet. Upload some in the Media vault, then reopen this."
                  : "Every image in the vault is already in the list."}
              </p>
            ) : (
              <>
                <p className="text-ink-faded mb-3 text-sm">
                  Tick up to {room}. They&apos;re added in the order you tick them.
                </p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
                  {available.map((o) => {
                    const n = picked.indexOf(o.id);
                    return (
                      <label
                        key={o.id}
                        className={`bg-vellum focus-within:outline-oxblood relative flex cursor-pointer flex-col overflow-hidden rounded border-2 focus-within:outline-2 focus-within:outline-offset-2 ${
                          n >= 0 ? "border-oxblood" : "border-rule"
                        }`}
                      >
                        <input
                          type="checkbox"
                          form="__none"
                          checked={n >= 0}
                          disabled={n < 0 && picked.length >= room}
                          onChange={() => toggle(o.id)}
                          className="sr-only"
                        />
                        <span className="bg-aged relative block aspect-[4/3]">
                          <MediaThumb option={o} sizes="150px" />
                        </span>
                        {n >= 0 && (
                          <span
                            aria-hidden="true"
                            className="wax-seal absolute top-1.5 right-1.5 h-7 w-7 text-xs"
                          >
                            {n + 1}
                          </span>
                        )}
                        <span className="truncate px-2 py-1.5 text-sm">{o.alt || o.filename}</span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="border-rule flex justify-end gap-2 border-t px-5 py-3">
            <Button variant="ghost" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button
              disabled={picked.length === 0}
              onClick={() => {
                onChange([...value, ...picked]);
                dialog.current?.close();
              }}
            >
              Add {picked.length || ""} {picked.length === 1 ? "image" : "images"}
            </Button>
          </div>
        </div>
      </dialog>
    </fieldset>
  );
}
