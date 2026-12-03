import type { Metadata } from "next";
import Link from "next/link";
import { CommendationCard } from "@/components/site/commendation-card";
import { SectionHeading } from "@/components/site/section-heading";
import { copyReader } from "@/lib/copy";
import { formatBytes, formatMonthRange } from "@/lib/format";
import { getChronicle, getEducation } from "@/modules/chronicle";
import { listPublishedCommendations } from "@/modules/commendations";
import { getPageCopy } from "@/modules/content";
import { getCvDownload } from "@/modules/settings";

type Copy = ReturnType<typeof copyReader>;
type Chapter = Awaited<ReturnType<typeof getChronicle>>[number];

const wrap = "mx-auto w-full max-w-250 px-4 sm:px-8";

export async function generateMetadata(): Promise<Metadata> {
  const t = copyReader(await getPageCopy("chronicle"));
  return {
    title: t("chronicle.title"),
    description: t("chronicle.intro"),
    alternates: { canonical: "/chronicle" },
  };
}

/** The Chronicle: every job as a chapter on a timeline, newest first, then education. */
export default async function ChroniclePage() {
  const [blocks, chapters, education, cv, commendations] = await Promise.all([
    getPageCopy("chronicle"),
    getChronicle(),
    getEducation(),
    getCvDownload(),
    listPublishedCommendations(),
  ]);
  const t = copyReader(blocks);

  return (
    <>
      <section
        aria-labelledby="chronicle-title"
        className={`${wrap} flex flex-col items-center gap-3 pt-14 pb-12 text-center lg:pt-16`}
      >
        <h1
          id="chronicle-title"
          className="font-display animate-rise text-[clamp(3rem,6vw,4.5rem)] leading-[1.05] font-bold"
        >
          {t("chronicle.title")}
        </h1>
        <p className="text-ink-faded max-w-155 text-xl text-pretty">{t("chronicle.intro")}</p>
        {cv && (
          <a href={cv.url} className="btn-seal mt-2.5" download>
            {t("chronicle.cv")}
            <span className="font-sans text-sm font-normal tracking-normal opacity-85">
              PDF · {formatBytes(cv.size)}
            </span>
          </a>
        )}
      </section>

      <section aria-label="Chapters" className={`${wrap} pb-24`}>
        {chapters.length === 0 && education.length === 0 ? (
          <p className="text-ink-faded text-center">{t("chronicle.empty")}</p>
        ) : (
          <ol className="chronicle-line border-bronze ml-7 flex flex-col gap-9 border-l-2 pl-10 sm:ml-8 sm:pl-14">
            {chapters.map((chapter, i) => (
              <ChapterEntry key={chapter.id} chapter={chapter} current={i === 0} />
            ))}
            {education.length > 0 && <Prologue t={t} education={education} />}
          </ol>
        )}
      </section>

      {commendations.length > 0 && (
        <section aria-labelledby="commendations" className={`${wrap} flex flex-col gap-9 pb-24`}>
          <SectionHeading
            id="commendations"
            eyebrow={t("chronicle.commendations.eyebrow")}
            title={t("chronicle.commendations.title")}
          />
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-7">
            {commendations.map((c) => (
              <li key={c.id}>
                <CommendationCard commendation={c} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ChapterEntry({ chapter, current }: { chapter: Chapter; current: boolean }) {
  const ongoing = current && !chapter.endDate;
  return (
    <li className="chronicle-entry ledger-card relative flex flex-col gap-3 px-5 py-6 sm:px-7">
      <span
        className={`wax-seal absolute top-6 -left-[calc(2.5rem+1.5rem+1px)] h-12 w-12 text-base sm:-left-[calc(3.5rem+1.75rem+1px)] sm:h-14 sm:w-14 sm:text-lg ${
          current ? "" : "bg-leather!"
        }`}
        aria-hidden="true"
      >
        {chapter.numeral}
      </span>
      <span className={`label-caps ${ongoing ? "text-moss-text!" : ""}`}>
        Chapter {chapter.numeral} · {formatMonthRange(chapter.startDate, chapter.endDate)}
        {ongoing && " · in progress"}
      </span>
      <h2 className="font-display text-[1.75rem] leading-tight font-bold sm:text-3xl">
        {chapter.role}
      </h2>
      <p className="font-display text-oxblood text-lg font-bold">
        {chapter.company}
        {chapter.location && (
          <span className="text-ink-faded font-serif font-normal"> · {chapter.location}</span>
        )}
      </p>
      <p className="text-pretty">{chapter.summary}</p>

      {chapter.bullets.length > 0 && (
        <ul className="text-ink-faded list-disc pl-5">
          {chapter.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      )}

      {chapter.quests.length > 0 && (
        <div className="flex flex-col">
          <h3 className="label-caps pb-1">Quests in this chapter</h3>
          <ul>
            {chapter.quests.map((quest) => (
              <li
                key={quest.slug}
                className="border-rule flex flex-col gap-x-3 border-t border-dotted py-2 sm:flex-row"
              >
                <span className="font-display min-w-40 font-bold">
                  {quest.client || quest.title}
                </span>
                <span className="text-ink-faded">
                  {quest.summary}{" "}
                  <Link
                    href={`/quests/${quest.slug}`}
                    className="font-display text-oxblood font-bold whitespace-nowrap hover:underline"
                  >
                    Read the tale<span aria-hidden="true">&nbsp;→</span>
                    <span className="sr-only">: {quest.title}</span>
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {chapter.stack.length > 0 && (
        <ul aria-label="Stack" className="flex flex-wrap gap-1.5">
          {chapter.stack.map((tech) => (
            <li
              key={tech}
              className="border-rule bg-parchment border px-2.5 py-0.5 font-sans text-sm"
            >
              {tech}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Prologue({
  t,
  education,
}: {
  t: Copy;
  education: Awaited<ReturnType<typeof getEducation>>;
}) {
  const diplomas = education.filter((e) => e.kind !== "certification");
  const seals = education.filter((e) => e.kind === "certification");
  return (
    <li className="chronicle-entry ledger-card bg-parchment! relative flex flex-col gap-4 px-5 py-6 sm:px-7">
      <span
        className="wax-seal bg-moss! absolute top-6 -left-[calc(2.5rem+1.5rem+1px)] h-12 w-12 text-xs sm:-left-[calc(3.5rem+1.75rem+1px)] sm:h-14 sm:w-14 sm:text-sm"
        aria-hidden="true"
      >
        EDU
      </span>
      <h2 className="label-caps">{t("chronicle.prologue")}</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-4">
        {diplomas.map((e) => (
          <div key={e.id}>
            <h3 className="font-display font-bold">{e.title}</h3>
            <p className="text-ink-faded">
              {e.institution} · {e.years}
            </p>
          </div>
        ))}
        {seals.length > 0 && (
          <div>
            <h3 className="font-display font-bold">{t("chronicle.seals")}</h3>
            <ul className="text-ink-faded">
              {seals.map((e) => (
                <li key={e.id}>
                  {e.title} · {e.institution} ({e.years})
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </li>
  );
}
