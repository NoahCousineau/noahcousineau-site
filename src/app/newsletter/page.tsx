import type { Metadata } from "next";
import { newsletters } from "@/lib/newsletters";
import NewsletterIndex, { type IndexItem } from "./NewsletterIndex";

export const metadata: Metadata = {
  title: "Newsletter",
  description: "Cousineau's Irregular, read on the site.",
  alternates: { canonical: "/newsletter" },
};

export default function NewsletterPage() {
  const items: IndexItem[] = newsletters.map((n) => ({
    slug: n.slug,
    issue: n.issue,
    dateLabel: n.dateLabel,
    title: n.title,
    illustration: n.illustration,
  }));

  return <NewsletterIndex items={items} />;
}
