import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/site/section-heading";
import { copyReader } from "@/lib/copy";
import { getPageCopy } from "@/modules/content";
import { getPublicSettings } from "@/modules/settings";

type Copy = ReturnType<typeof copyReader>;

const wrap = "mx-auto w-full max-w-300 px-4 sm:px-8";

/*
 * The two diagrams name real parts of the system, so their labels live here with the
 * code they describe (they change when the code changes). Every sentence of prose on
 * the page is page copy (`architecture.*`), editable in the Archive.
 */

type Node = { name: string; role: string; dark?: boolean };

/** The system map, top to bottom: the request path, the services it uses, what they call. */
const MAP: { tier: string; nodes: Node[] }[] = [
  {
    tier: "The road in",
    nodes: [
      { name: "Visitor", role: "browser" },
      { name: "Cloudflare", role: "DNS · Turnstile bot checks" },
      { name: "Vercel · Next.js 16", role: "pages · server actions · REST · Dublin", dark: true },
    ],
  },
  {
    tier: "The keep",
    nodes: [
      { name: "Supabase Postgres", role: "Prisma · RLS locked down" },
      { name: "Supabase Storage", role: "image variants · CV" },
      { name: "Better Auth", role: "owner-only magic link" },
      { name: "Upstash Redis", role: "rate limits" },
      { name: "Inngest", role: "background jobs · retries" },
    ],
  },
  {
    tier: "Beyond the walls",
    nodes: [
      { name: "sharp", role: "AVIF/WebP sizes · metadata stripped" },
      { name: "Resend", role: "email · delivery webhooks" },
      { name: "SMSPortal", role: "SMS alerts · delivery reports" },
      { name: "Vercel Cron", role: "daily database keep-alive" },
    ],
  },
];

/** The modular monolith's layers (PROJECT_PLAN §4.13): dependencies only point down. */
const LAYERS: Node[] = [
  { name: "Routes", role: "src/app · pages, layouts, route handlers" },
  { name: "Controllers", role: "server actions for the site's forms · REST for outside clients" },
  { name: "Services", role: "business rules · cache invalidation · domain errors" },
  { name: "Repositories", role: "Prisma queries only" },
  { name: "Postgres", role: "Supabase, pooled connections", dark: true },
];

const FLOWS = [1, 2, 3, 4] as const;
const STEPS = [1, 2, 3] as const;
const WARDS = [1, 2, 3, 4, 5, 6, 7] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = copyReader(await getPageCopy("architecture"));
  return {
    title: t("architecture.title"),
    description: t("architecture.intro"),
    alternates: { canonical: "/architecture" },
  };
}

/** How the site is built: system map, layers, four request flows, defences and the scale story. */
export default async function ArchitecturePage() {
  const [blocks, settings] = await Promise.all([getPageCopy("architecture"), getPublicSettings()]);
  const t = copyReader(blocks);

  return (
    <>
      <section
        aria-labelledby="architecture-title"
        className={`${wrap} flex flex-col items-center gap-3 pt-14 pb-10 text-center lg:pt-16`}
      >
        <h1
          id="architecture-title"
          className="font-display animate-rise text-[clamp(2.75rem,6vw,4.375rem)] leading-[1.05] font-bold text-balance"
        >
          {t("architecture.title")}
        </h1>
        <p className="text-ink-faded max-w-175 text-xl text-pretty">{t("architecture.intro")}</p>
        <div className="flex flex-wrap justify-center gap-4 pt-2">
          {settings.sourceUrl && (
            <a href={settings.sourceUrl} className="btn-seal" rel="noopener">
              {t("architecture.source")}
            </a>
          )}
          <Link href="/api-docs" className="btn-vellum">
            {t("architecture.api")}
          </Link>
        </div>
      </section>

      <section aria-labelledby="map" className={`${wrap} flex flex-col gap-6 pt-8 pb-12`}>
        <SectionHeading
          id="map"
          eyebrow={t("architecture.map.eyebrow")}
          title={t("architecture.map.title")}
          align="start"
        />
        <div className="ledger-card gem flex flex-col gap-2 px-4 py-7 sm:px-8">
          {MAP.map(({ tier, nodes }, i) => (
            <div key={tier} className="flex flex-col gap-2">
              {i > 0 && <Arrow />}
              <h3 className="label-caps text-center">{tier}</h3>
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3.5">
                {nodes.map((node) => (
                  <NodeBox key={node.name} node={node} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="layers" className={`${wrap} flex flex-col gap-6 pb-12`}>
        <SectionHeading
          id="layers"
          eyebrow={t("architecture.layers.eyebrow")}
          title={t("architecture.layers.title")}
          align="start"
        />
        <p className="text-ink-faded max-w-180 text-lg text-pretty">
          {t("architecture.layers.body")}
        </p>
        <ol className="flex max-w-180 flex-col gap-0">
          {LAYERS.map((layer, i) => (
            <li key={layer.name} className="flex flex-col">
              {i > 0 && <Arrow />}
              <NodeBox node={layer} as="div" />
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="flows" className={`${wrap} flex flex-col gap-6 pb-12`}>
        <SectionHeading
          id="flows"
          eyebrow={t("architecture.flows.eyebrow")}
          title={t("architecture.flows.title")}
          align="start"
        />
        <div className="grid gap-7 md:grid-cols-2">
          {FLOWS.map((n) => (
            <Flow key={n} t={t} n={n} />
          ))}
        </div>
      </section>

      <section aria-labelledby="wards" className={`${wrap} flex flex-col gap-6 pb-12`}>
        <SectionHeading
          id="wards"
          eyebrow={t("architecture.wards.eyebrow")}
          title={t("architecture.wards.title")}
          align="start"
        />
        <div className="ledger-card overflow-x-auto px-3 py-2">
          <table className="w-full border-collapse text-left text-[1.0625rem]">
            <caption className="sr-only">{t("architecture.wards.title")}</caption>
            <thead>
              <tr className="border-bronze border-b-2">
                <th scope="col" className="label-caps px-3.5 py-2.5">
                  Threat
                </th>
                <th scope="col" className="label-caps px-3.5 py-2.5">
                  Ward
                </th>
              </tr>
            </thead>
            <tbody>
              {WARDS.map((n) => (
                <tr key={n} className="border-rule-soft border-b align-top last:border-b-0">
                  <th scope="row" className="px-3.5 py-2.5 font-normal">
                    {t(`architecture.wards.${n}.threat`)}
                  </th>
                  <td className="text-ink-faded px-3.5 py-2.5">
                    {t(`architecture.wards.${n}.ward`)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="scale" className={`${wrap} pb-24`}>
        <div className="leather stitch flex flex-col gap-3 px-6 py-10 sm:px-10">
          <SectionHeading
            id="scale"
            eyebrow={t("architecture.scale.eyebrow")}
            title={t("architecture.scale.title")}
            align="start"
            onLeather
          />
          <p className="text-on-leather-muted max-w-190 text-pretty">
            {t("architecture.scale.body")}
          </p>
          <p className="text-on-leather-muted max-w-190 text-pretty">
            {t("architecture.scale.next")}
          </p>
        </div>
      </section>
    </>
  );
}

function Arrow() {
  return (
    <span className="font-display text-oxblood self-center text-xl leading-none" aria-hidden="true">
      ↓
    </span>
  );
}

function NodeBox({ node, as = "li" }: { node: Node; as?: "li" | "div" }) {
  const Tag = as;
  return (
    <Tag
      className={`flex flex-col gap-0.5 border px-4 py-3 text-center ${
        node.dark ? "bg-leather border-gold-thread" : "bg-vellum border-bronze"
      }`}
    >
      <b className={`font-display ${node.dark ? "text-gold-thread" : ""}`}>{node.name}</b>
      <span
        className={`font-sans text-sm ${node.dark ? "text-on-leather-muted" : "text-ink-faded"}`}
      >
        {node.role}
      </span>
    </Tag>
  );
}

function Flow({ t, n }: { t: Copy; n: (typeof FLOWS)[number] }) {
  return (
    <article className="ledger-card flex flex-col gap-3.5 p-6.5">
      <span className="label-caps">{t(`architecture.flow${n}.label`)}</span>
      <h3 className="font-display text-2xl leading-tight font-bold">
        {t(`architecture.flow${n}.title`)}
      </h3>
      <ol className="flex flex-col gap-3.5">
        {STEPS.map((s) => (
          <li key={s} className="flex items-start gap-3.5">
            <span
              className="bg-leather text-gold-thread font-display inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full text-sm font-bold"
              aria-hidden="true"
            >
              {s}
            </span>
            <span className="text-ink-faded">{t(`architecture.flow${n}.${s}`)}</span>
          </li>
        ))}
      </ol>
    </article>
  );
}
