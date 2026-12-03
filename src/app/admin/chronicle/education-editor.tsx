"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/admin/button";
import { type Column, DataTable } from "@/components/admin/data-table";
import { DeleteButton } from "@/components/admin/delete-button";
import { FormField, fieldClass } from "@/components/admin/form-field";
import { idle } from "@/lib/action-state";
import { EDUCATION_KINDS, type EducationKind } from "@/modules/chronicle/chronicle.schema";
import {
  createEducationAction,
  deleteEducationAction,
  reorderEducationAction,
  updateEducationAction,
} from "@/modules/chronicle/chronicle.actions";

export type EducationRow = {
  id: string;
  title: string;
  institution: string;
  years: string;
  kind: EducationKind;
};

type Values = Omit<EducationRow, "id">;
const blank: Values = { title: "", institution: "", years: "", kind: "diploma" };

const trimmed = (v: Values): Values => ({
  ...v,
  title: v.title.trim(),
  institution: v.institution.trim(),
  years: v.years.trim(),
});

/** The four inputs, shared by the add form and each row. */
function Fields({
  value,
  onChange,
  errors,
  labelled,
}: {
  value: Values;
  onChange: (v: Values) => void;
  errors: Record<string, string>;
  /** Visible labels (add form) or aria-labels naming the row (inline rows). */
  labelled: string | null;
}) {
  const inputs = [
    { name: "title", label: "Qualification", max: 120 },
    { name: "institution", label: "Institution / issuer", max: 120 },
    { name: "years", label: "Years", max: 40 },
  ] as const;

  return (
    <>
      {inputs.map(({ name, label, max }) =>
        labelled === null ? (
          <FormField key={name} label={label} error={errors[name]}>
            {(field) => (
              <input
                {...field}
                name={name}
                required
                maxLength={max}
                value={value[name]}
                onChange={(e) => onChange({ ...value, [name]: e.target.value })}
                className={fieldClass}
              />
            )}
          </FormField>
        ) : (
          <input
            key={name}
            name={name}
            aria-label={`${label} of ${labelled}`}
            aria-invalid={errors[name] ? true : undefined}
            required
            maxLength={max}
            value={value[name]}
            onChange={(e) => onChange({ ...value, [name]: e.target.value })}
            className={`${fieldClass} ${name === "years" ? "w-32" : "min-w-40 flex-1"}`}
          />
        ),
      )}
      {labelled === null ? (
        <FormField label="Kind" error={errors.kind}>
          {(field) => (
            <select
              {...field}
              name="kind"
              value={value.kind}
              onChange={(e) => onChange({ ...value, kind: e.target.value as EducationKind })}
              className={`${fieldClass} min-h-11`}
            >
              {EDUCATION_KINDS.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </select>
          )}
        </FormField>
      ) : (
        <select
          name="kind"
          aria-label={`Kind of ${labelled}`}
          value={value.kind}
          onChange={(e) => onChange({ ...value, kind: e.target.value as EducationKind })}
          className={`${fieldClass} min-h-11 w-auto`}
        >
          {EDUCATION_KINDS.map((k) => (
            <option key={k.key} value={k.key}>
              {k.label}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

/** Quick add: the form clears after each add and focus returns to the first field. */
export function AddEducationForm() {
  const [value, setValue] = useState<Values>(blank);
  const form = useRef<HTMLFormElement>(null);

  const [state, formAction, pending] = useActionState(async () => {
    const result = await createEducationAction(trimmed(value));
    if (result.status === "success") {
      setValue(blank);
      form.current?.querySelector<HTMLInputElement>("input")?.focus();
    }
    return result;
  }, idle);

  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const ready = value.title.trim() && value.institution.trim() && value.years.trim();

  return (
    <form
      ref={form}
      action={formAction}
      className="bg-vellum border-rule flex flex-col gap-3 rounded border px-4 py-4 sm:px-5"
    >
      <h3 className="label-caps">Add a qualification</h3>
      <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_2fr_8rem_11rem]">
        <Fields value={value} onChange={setValue} errors={errors} labelled={null} />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || !ready}>
          {pending ? "Adding…" : "Add"}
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
  );
}

const columns: Column<EducationRow>[] = [
  { key: "row", header: "Qualification", cell: (r) => <EducationRowForm row={r} /> },
  {
    key: "delete",
    header: "",
    className: "w-0",
    cell: (r) => (
      <DeleteButton
        action={deleteEducationAction.bind(null, r.id)}
        ariaLabel={`Delete ${r.title}`}
        title={`Delete “${r.title}”?`}
        description="It disappears from the Chronicle straight away."
        confirmLabel="Delete qualification"
      />
    ),
  },
];

/** Every qualification, reorderable by drag or ↑ ↓, each row editable in place. */
export function EducationTable({ rows }: { rows: EducationRow[] }) {
  return (
    <DataTable
      caption="Qualifications"
      rows={rows}
      columns={columns}
      getId={(r) => r.id}
      getLabel={(r) => r.title}
      onReorder={reorderEducationAction}
      empty={<span className="text-ink-faded">No qualifications yet.</span>}
    />
  );
}

function EducationRowForm({ row }: { row: EducationRow }) {
  const { id, ...initial } = row;
  const [saved, setSaved] = useState<Values>(initial);
  const [value, setValue] = useState<Values>(initial);
  const dirty = JSON.stringify(trimmed(value)) !== JSON.stringify(saved);

  const [state, formAction, pending] = useActionState(async () => {
    const result = await updateEducationAction(id, trimmed(value));
    if (result.status === "success") {
      setSaved(trimmed(value));
      setValue(trimmed(value));
    }
    return result;
  }, idle);

  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const error = state.status === "error" ? (Object.values(errors)[0] ?? state.message) : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Fields value={value} onChange={setValue} errors={errors} labelled={saved.title} />
        {dirty && (
          <>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
            {!pending && (
              <Button variant="ghost" onClick={() => setValue(saved)}>
                Revert
              </Button>
            )}
          </>
        )}
      </div>
      <p aria-live="polite" className="text-sm">
        {error ? (
          <span className="text-oxblood font-bold">{error}</span>
        ) : !dirty && state.status === "success" ? (
          <span className="text-moss-text font-bold">Saved</span>
        ) : null}
      </p>
    </form>
  );
}
