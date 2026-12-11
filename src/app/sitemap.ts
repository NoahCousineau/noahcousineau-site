import type { MetadataRoute } from "next";

import { getAllSlugs } from "@/lib/projects";
import { newsletters } from "@/lib/newsletters";

/*
 * THE SITEMAP (2026-12-11).
 *
 * robots.ts already tells a crawler it may have everything except /api,
 * /dev and /password, but "you may" is not "here is": every case study
 * lives at a bare slug off the root, reachable only through the work grid,
 * and a crawler that does not follow a JavaScript-driven card never finds
 * them. This lists them.
 *
 * Nothing is written out twice. The slugs come from the same two modules
 * the pages themselves are built from, so a project or an issue cannot be
 * added to the site and left out of here.
 *
 * `lastModified` is a real date where there is one — an issue knows when
 * it was sent — and the build's date where there is not, which is the
 * honest answer for a page that changes when the site is rebuilt.
 */
const SITE = "https://noahcousineau.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const pages: MetadataRoute.Sitemap = [
    { url: SITE, lastModified: now, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE}/work`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE}/about`, lastModified: now, changeFrequency: "yearly", priority: 0.7 },
    { url: `${SITE}/newsletter`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
  ];

  for (const slug of getAllSlugs()) {
    pages.push({
      url: `${SITE}/${slug}`,
      lastModified: now,
      changeFrequency: "yearly",
      /* The case studies ARE the portfolio — above the about page and level
         with the grid that lists them. */
      priority: 0.9,
    });
  }

  for (const issue of newsletters) {
    pages.push({
      url: `${SITE}/newsletter/${issue.slug}`,
      lastModified: new Date(issue.date),
      changeFrequency: "yearly",
      priority: 0.5,
    });
  }

  return pages;
}
