import type { Metadata } from "next";
import { newsletters, haystack } from "@/lib/newsletters";
import NewsletterIndex, { type IndexItem } from "./NewsletterIndex";

export const metadata: Metadata = {
  title: "Newsletter",
  description: "Cousineau's Irregular, read on the site.",
  alternates: { canonical: "/newsletter" },
  /* NOT PUBLISHED YET. Noah, 2026-11-28: "I don't want this on the site
     YET" — nothing links here, and this keeps it out of search results for
     as long as that is true. Take it off when the page goes into the nav. */
  robots: { index: false, follow: false },
};

export default function NewsletterPage() {
  /* The search index is built on the server: it is the whole text of every
     issue, and there is no reason to ship it twice or to make the browser
     flatten it on every keystroke. */
  const items: IndexItem[] = newsletters.map((n) => ({
    slug: n.slug,
    issue: n.issue,
    dateLabel: n.dateLabel,
    title: n.title,
    blurb: n.blurb,
    illustration: n.illustration,
    find: haystack(n),
  }));
  return <NewsletterIndex items={items} />;
}
