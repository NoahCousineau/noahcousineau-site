/*
 * THE NEWSLETTER, AS DATA (2026-11-29).
 *
 * Noah writes the newsletter in beehiiv and asked for the web version to
 * live here rather than link out: "I want the writing and links from the
 * email to directly populate and be reformatted for the portfolio site."
 *
 * So an issue is a list of BLOCKS, not a blob of HTML. beehiiv will hand
 * over either, and the HTML it hands over is an email — 36 nested tables,
 * 166 inline styles and `color-scheme: light` hardcoded, which would fight
 * this site's dark mode and its grid. Blocks keep the writing and the links
 * and throw the email's layout away, which is the whole point of
 * "reformatted for the portfolio site".
 *
 * Kept by hand for now. The next step is a sync script that reads the post
 * through beehiiv's API, copies its images into public/, and writes this
 * file — Noah still has to add the illustration and the topics by hand
 * whatever happens, because he draws one per issue.
 */
import data from "@/content/newsletters.json";

export type NewsletterBlock =
  | {
      type: "heading";
      text: string;
      /** The email sets most headings in Instrument Sans but overrides the
       *  sign-off back to the body serif with a span. */
      face?: "serif";
    }
  | { type: "para"; text: string }
  /* `width`: a RULE is one of the full-measure dividers that separate the
     sections — 5000x320 of hairline with a star at each end — or the
     sign-off worm, which is the same shape. A COLUMN image is a picture
     inside the writing. Both run the measure; the distinction is what they
     are, which is what a caption and the spacing around them key off. */
  | {
      type: "image";
      src: string;
      caption?: string;
      width?: "rule" | "column";
      /** A twin whose ink is white, for dark mode — see the dividers. */
      darkSrc?: string;
      /** Greyscale art that a plain CSS invert handles correctly. */
      invertOnDark?: boolean;
    }
  | { type: "embed"; kind: "tiktok" | "youtube"; url: string; title: string }
  /* The sign-off. The address is written where this is rendered rather than
     copied into the content file, so an old issue cannot keep a stale one —
     it is the same address the footer and the away screen already carry. */
  | { type: "email" };

export type NewsletterIssue = {
  slug: string;
  /** Issue number as printed on the masthead. */
  issue: number;
  /** ISO, for sorting. `dateLabel` is what a reader sees. */
  date: string;
  dateLabel: string;
  title: string;
  blurb: string;
  /** What a search for a subject should match, beyond the words in the
   *  writing itself. Empty until Noah tags an issue. */
  topics: string[];
  /** The drawing that stands for this issue on the index. Null until it is
   *  drawn: the box falls back to the issue number, which is the whole
   *  reason the number is data and not decoration. */
  illustration: string | null;
  thumbnail: string | null;
  beehiivId?: string;
  blocks: NewsletterBlock[];
};

/** Newest first — the order the index shows them in. */
export const newsletters: NewsletterIssue[] = (
  data.issues as unknown as NewsletterIssue[]
)
  .slice()
  .sort((a, b) => b.date.localeCompare(a.date) || b.issue - a.issue);

export function getIssue(slug: string): NewsletterIssue | undefined {
  return newsletters.find((n) => n.slug === slug);
}

export function allIssueSlugs(): string[] {
  return newsletters.map((n) => n.slug);
}

/**
 * Everything in an issue a search should be able to find, flattened once.
 *
 * The whole issue, not just its title and topics: beehiiv's posts carry no
 * content tags at all right now, and "Thoreau" and "Liberty Biberty" are
 * both things a reader might go looking for while being nobody's idea of a
 * tag. Searching the writing means an issue is findable the day it lands,
 * with no tagging step to forget.
 */
export function haystack(n: NewsletterIssue): string {
  const parts = [n.title, n.blurb, n.dateLabel, `issue ${n.issue}`, ...n.topics];
  for (const b of n.blocks) {
    if (b.type === "heading" || b.type === "para") parts.push(b.text);
    if (b.type === "image" && b.caption) parts.push(b.caption);
    if (b.type === "embed") parts.push(b.title);
  }
  return parts.join(" · ").toLowerCase();
}
