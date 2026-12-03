import { formatDate } from "@/lib/format";

export type Commendation = {
  id: string;
  quote: string;
  name: string;
  headline: string | null;
  relationship: string | null;
  givenOn: Date | null;
  profileUrl: string | null;
};

/**
 * One LinkedIn recommendation, quoted. The quote is visitor-facing text the Keeper typed
 * in, rendered as plain text (paragraphs kept); the link lets readers check it on LinkedIn.
 */
export function CommendationCard({ commendation: c }: { commendation: Commendation }) {
  const meta = [c.relationship, c.givenOn && formatDate(c.givenOn)].filter(Boolean).join(" · ");
  return (
    <figure className="ledger-card flex h-full flex-col gap-4 px-6 py-7">
      <span
        className="font-display text-bronze -mb-4 text-5xl leading-none"
        aria-hidden="true"
        data-decor
      >
        “
      </span>
      <blockquote className="flex-1 text-[1.0625rem] text-pretty whitespace-pre-line italic">
        {c.quote}
      </blockquote>
      <figcaption className="border-rule flex flex-col gap-0.5 border-t pt-3.5">
        <span className="font-display font-bold">{c.name}</span>
        {c.headline && <span className="text-ink-faded">{c.headline}</span>}
        {meta && <span className="text-ink-faded font-sans text-sm">{meta}</span>}
        {c.profileUrl && (
          <a
            href={c.profileUrl}
            rel="noopener noreferrer"
            className="font-display inline-flex min-h-11 items-center self-start text-sm font-bold hover:underline"
          >
            Read on LinkedIn<span aria-hidden="true">&nbsp;↗</span>
          </a>
        )}
      </figcaption>
    </figure>
  );
}
