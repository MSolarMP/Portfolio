import type { MetadataRoute } from "next";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** Crawl the public site; keep out of the Archive, the sign-in page and the API. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/sign-in", "/api/"] }],
    sitemap: `${site}/sitemap.xml`,
  };
}
