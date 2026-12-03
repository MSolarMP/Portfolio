import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/admin/content-skeleton";
import { PageHeader } from "@/components/admin/page-header";
import { dateToMonth, type EducationKind } from "@/modules/chronicle/chronicle.schema";
import { listChapters, listEducation } from "@/modules/chronicle";
import { ChronicleTable } from "./chronicle-table";
import { AddEducationForm, EducationTable } from "./education-editor";

export const metadata: Metadata = { title: "Chronicle" };

export default function ChronicleAdmin() {
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Content"
        title="Chronicle (experience)"
        description="Your jobs, one chapter each. The order here is the order of the timeline."
        action={{ href: "/admin/chronicle/new", label: "New chapter" }}
      />

      <Suspense fallback={<ContentSkeleton label="Loading chapters…" />}>
        <ChapterList />
      </Suspense>

      <section aria-labelledby="training" className="flex flex-col gap-3 pt-4">
        <div className="flex flex-col gap-1">
          <h2 id="training" className="font-display text-xl font-bold">
            Training grounds (education)
          </h2>
          <p className="text-ink-faded">
            Diplomas and certifications, shown as the prologue at the end of the Chronicle.
          </p>
        </div>
        <AddEducationForm />
        <Suspense fallback={<ContentSkeleton label="Loading qualifications…" />}>
          <EducationList />
        </Suspense>
      </section>
    </div>
  );
}

async function ChapterList() {
  const rows = await listChapters();
  return (
    <ChronicleTable
      // Remount only when rows are added or removed (a reorder keeps focus and sort).
      key={rows
        .map((r) => r.id)
        .sort()
        .join()}
      initialRows={rows.map((r) => ({
        id: r.id,
        numeral: r.numeral,
        role: r.role,
        company: r.company,
        start: dateToMonth(r.startDate),
        end: r.endDate ? dateToMonth(r.endDate) : null,
        quests: r._count.quests,
      }))}
    />
  );
}

async function EducationList() {
  const rows = await listEducation();
  return (
    <EducationTable
      key={rows
        .map((r) => r.id)
        .sort()
        .join()}
      rows={rows.map((r) => ({ ...r, kind: r.kind as EducationKind }))}
    />
  );
}
