import type { Metadata } from "next";
import { copyReader } from "@/lib/copy";
import { getPageCopy } from "@/modules/content";
import { getCvDownload, getPublicSettings, hasPhone } from "@/modules/settings";
import { PhoneReveal } from "./phone-reveal";
import { RavenForm } from "./raven-form";

const wrap = "mx-auto w-full max-w-300 px-4 sm:px-8";

export async function generateMetadata(): Promise<Metadata> {
  const t = copyReader(await getPageCopy("contact"));
  return {
    title: t("contact.title"),
    description: t("contact.intro"),
    alternates: { canonical: "/contact" },
  };
}

/** Send a Raven: the contact form, what happens next, other ways to reach me. */
export default async function ContactPage() {
  const [blocks, settings, phone, cv] = await Promise.all([
    getPageCopy("contact"),
    getPublicSettings(),
    hasPhone(),
    getCvDownload(),
  ]);
  const t = copyReader(blocks);
  const roads = [
    settings.contactEmail && {
      label: settings.contactEmail,
      href: `mailto:${settings.contactEmail}`,
    },
    settings.linkedinUrl && { label: "LinkedIn", href: settings.linkedinUrl },
    settings.githubUrl && { label: "GitHub", href: settings.githubUrl },
    cv && { label: "Download my CV (PDF)", href: cv.url },
  ].filter((road): road is { label: string; href: string } => Boolean(road));

  return (
    <section
      aria-labelledby="contact-title"
      className={`${wrap} flex flex-wrap items-start gap-12 pt-14 pb-24 lg:pt-16`}
    >
      <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-5">
        <h1
          id="contact-title"
          className="font-display animate-rise text-[clamp(2.875rem,6vw,4.375rem)] leading-[1.05] font-bold"
        >
          {t("contact.title")}
        </h1>
        <p className="text-ink-faded max-w-150 text-xl text-pretty">{t("contact.intro")}</p>
        {settings.openToWork && (
          <p className="text-moss-text font-sans font-bold">
            Open to work{settings.roleType && ` · ${settings.roleType}`}
          </p>
        )}
        <RavenForm
          salutation={t("contact.salutation")}
          sentTitle={t("contact.sent.title")}
          sentBody={t("contact.sent.body")}
        />
      </div>

      <aside
        aria-label="More about getting in touch"
        className="flex flex-[1_1_300px] flex-col gap-6"
      >
        <div className="ledger-card flex flex-col gap-3.5 p-6.5">
          <h2 className="label-caps">{t("contact.next.title")}</h2>
          <ol className="flex flex-col gap-3.5">
            {(["contact.next.1", "contact.next.2", "contact.next.3"] as const).map((key, i) => (
              <li key={key} className="flex items-start gap-3.5">
                <span
                  className="border-bronze text-bronze-text font-display inline-flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full border text-[13px] font-bold"
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className="text-ink-faded">{t(key)}</span>
              </li>
            ))}
          </ol>
        </div>

        {roads.length > 0 && (
          <div className="ledger-card flex flex-col gap-2.5 p-6.5">
            <h2 className="label-caps">{t("contact.roads.title")}</h2>
            <ul className="flex flex-col gap-1">
              {roads.map((road) => (
                <li key={road.href}>
                  <a
                    href={road.href}
                    className="inline-flex min-h-11 items-center break-all hover:underline"
                    {...(road.href.startsWith("https://") && { rel: "me noopener" })}
                  >
                    {road.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {phone && <PhoneReveal title={t("contact.phone.title")} body={t("contact.phone.body")} />}
      </aside>
    </section>
  );
}
