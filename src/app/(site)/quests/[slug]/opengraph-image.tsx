import { ogCard, OG_SIZE } from "@/components/site/og-card";
import { copyReader, initials } from "@/lib/copy";
import { orNull } from "@/lib/errors";
import { excerpt } from "@/lib/format";
import { getPageCopy } from "@/modules/content";
import { getPublishedQuest, listPublishedQuests } from "@/modules/quests";

export const alt = "Case study";
export const size = OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams() {
  const quests = await listPublishedQuests();
  return quests.length ? quests.map((q) => ({ slug: q.slug })) : [{ slug: "__none__" }];
}

/** Share image for one case study: its title and summary. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const [quest, blocks] = await Promise.all([
    orNull(getPublishedQuest((await params).slug)),
    getPageCopy("global"),
  ]);
  const name = copyReader(blocks)("global.site.name");
  return ogCard({
    initials: initials(name),
    eyebrow: quest?.client ? `Case study · ${quest.client}` : "Case study",
    title: quest?.title ?? name,
    subtitle: quest ? excerpt(quest.summary, 120) : "",
  });
}
