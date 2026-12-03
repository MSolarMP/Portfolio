import type { MetadataRoute } from "next";
import { listPublishedQuests } from "@/modules/quests";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** Every public page plus each published case study. Rebuilt when quests change (cached read). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = [
    "",
    "/about",
    "/quests",
    "/chronicle",
    "/architecture",
    "/contact",
    "/api-docs",
  ].map((path) => ({
    url: `${site}${path}`,
    changeFrequency: "monthly" as const,
    priority: path === "" ? 1 : 0.8,
  }));
  const quests = (await listPublishedQuests()).map((q) => ({
    url: `${site}/quests/${q.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));
  return [...pages, ...quests];
}
