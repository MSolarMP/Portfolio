import { ogCard, OG_SIZE } from "@/components/site/og-card";
import { copyReader, initials } from "@/lib/copy";
import { getPageCopy } from "@/modules/content";

export const alt = "Matthew Pearce, full stack engineer";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The default share image for every public page (case studies have their own). */
export default async function Image() {
  const t = copyReader(await getPageCopy("global"));
  const name = t("global.site.name");
  return ogCard({
    initials: initials(name),
    eyebrow: "Portfolio",
    title: name,
    subtitle: t("global.footer.blurb"),
  });
}
