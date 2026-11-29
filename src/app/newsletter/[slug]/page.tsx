import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { getIssue, allIssueSlugs, type NewsletterBlock } from "@/lib/newsletters";

const EMAIL = "noah@noahcousineau.com";

/* Typed by hand rather than with Next's generated `PageProps<"...">`: that
   type is written during a build, so a route that has never been built does
   not have one yet and `tsc` fails on a page it cannot see. */
type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return allIssueSlugs().map((slug) => ({ slug }));
}

// Next.js 16: params is a Promise.
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params;
  const issue = getIssue(slug);
  if (!issue) return {};
  return {
    title: issue.title,
    description: issue.blurb,
    alternates: { canonical: `/newsletter/${issue.slug}` },
    // See the note on the index's metadata.
    robots: { index: false, follow: false },
  };
}

/*
 * ONE ISSUE, READ HERE (2026-11-29).
 *
 * Noah: "I want the web version to live on my portfolio site. I don't want
 * it linking elsewhere. I want the writing and links from the email to
 * directly populate and be reformatted for the portfolio site."
 *
 * So this renders the issue's blocks in this site's type rather than
 * dropping beehiiv's email HTML into the page — see the note at the top of
 * lib/newsletters for why that HTML is unusable here.
 */
function Block({ block }: { block: NewsletterBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2
          className="mt-[10vh] mb-6 tracking-tight leading-[1.05]"
          style={{ fontSize: "var(--text-title)" }}
        >
          {block.text}
        </h2>
      );
    case "para":
      return (
        <p className="mt-6 max-w-[62ch] leading-[1.5]" style={{ fontSize: "var(--text-body)" }}>
          {block.text}
        </p>
      );
    case "image": {
      /* An ornament is drawn at a fraction of the column: in the email these
         are section dividers a couple of hundred pixels wide, and running
         them full width turns a separator into a billboard. */
      const ornament = block.width === "ornament";
      return (
        <figure className={ornament ? "mt-[8vh] max-w-[14rem]" : "mt-[6vh] max-w-[46rem]"}>
          {/* Unsized remote art: `width`/`height` are the box this is drawn
              INTO, and the CSS below lets it keep its own proportions. */}
          <Image
            src={block.src}
            alt={block.caption ?? ""}
            width={1400}
            height={1000}
            sizes={ornament ? "14rem" : "(max-width: 900px) 100vw, 46rem"}
            className="w-full h-auto"
          />
          {block.caption ? (
            <figcaption
              className="mt-3 uppercase tracking-widest"
              style={{ fontSize: "var(--text-caption)", color: "var(--color-muted)" }}
            >
              {block.caption}
            </figcaption>
          ) : null}
        </figure>
      );
    }
    case "embed":
      /* A LINK, NOT AN IFRAME, for now. An embed loads TikTok's or YouTube's
         script into the page and tells them who is reading before anyone has
         pressed play. Worth doing properly when the design lands; not worth
         doing silently on a test page. */
      return (
        <a
          href={block.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-[6vh] block border border-current/25 p-6 transition-colors duration-(--dur-fast) hover:border-current"
        >
          <span
            className="uppercase tracking-widest block"
            style={{ fontSize: "var(--text-caption)", color: "var(--color-muted)" }}
          >
            Watch on {block.kind === "tiktok" ? "TikTok" : "YouTube"}
          </span>
          <span className="mt-2 block" style={{ fontSize: "var(--text-body)" }}>
            {block.title}
          </span>
        </a>
      );
    case "email":
      return (
        <p className="mt-6" style={{ fontSize: "var(--text-body)" }}>
          <a className="underline underline-offset-4" href={`mailto:${EMAIL}`}>
            {EMAIL}
          </a>
        </p>
      );
  }
}

export default async function NewsletterIssuePage(props: Props) {
  const { slug } = await props.params;
  const issue = getIssue(slug);
  if (!issue) notFound();

  return (
    <main className="px-(--gutter) py-[16vh] max-w-(--maxw) mx-auto">
      <Link
        href="/newsletter"
        className="uppercase tracking-widest underline underline-offset-4"
        style={{ fontSize: "var(--text-caption)" }}
      >
        ← All issues
      </Link>

      <header className="mt-[8vh] border-t border-current/25 pt-6">
        <p
          className="uppercase tracking-widest"
          style={{ fontSize: "var(--text-caption)", color: "var(--color-muted)" }}
        >
          Issue {String(issue.issue).padStart(2, "0")} · {issue.dateLabel}
        </p>
        <h1
          className="mt-4 tracking-tight leading-[0.95] max-w-[18ch]"
          style={{ fontSize: "var(--text-display)" }}
        >
          {issue.title}
        </h1>
      </header>

      <article className="mt-[6vh] max-w-[72rem]">
        {issue.blocks.map((b, i) => (
          <Block key={i} block={b} />
        ))}
      </article>

      <Link
        href="/newsletter"
        className="mt-[12vh] inline-block uppercase tracking-widest underline underline-offset-4"
        style={{ fontSize: "var(--text-caption)" }}
      >
        ← All issues
      </Link>
    </main>
  );
}
