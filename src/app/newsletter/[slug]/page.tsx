import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Libre_Baskerville, Instrument_Sans } from "next/font/google";

import NewsletterMasthead from "@/components/newsletter/NewsletterMasthead";
import { getIssue, allIssueSlugs, type NewsletterBlock } from "@/lib/newsletters";

const EMAIL = "noah@noahcousineau.com";

/*
 * THE EMAIL'S OWN FACES, self-hosted.
 *
 * Noah: "I want the formatting used on this page to be EXACTLY THE SAME AS A
 * USER WOULD RECEIVE IN EMAIL. It needs to look identical with the exception
 * of leaving out the email header and blue background."
 *
 * These are the two families the beehiiv email actually asks for, read out of
 * the sent HTML rather than guessed at: headings in Instrument Sans 700, body
 * in Libre Baskerville. Loaded through next/font so they are served from this
 * domain — the email asks Google for them on open, and a page does not have
 * to repeat that.
 */
const bodyFace = Libre_Baskerville({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--nl-body",
});
const headingFace = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
  variable: "--nl-heading",
});

/*
 * EVERY NUMBER BELOW IS THE EMAIL'S, measured out of the HTML beehiiv sent
 * on 30 November rather than off a screenshot:
 *
 *   frame            670px, with the text cells padded 0 40px
 *   body             Libre Baskerville 16px/1.5, #374151, 12px above and below
 *   headings         Instrument Sans 700 24px/1.333, #111827, 16px above / 4px below
 *   links            #0C4A6E, underlined, italic
 *   ground           #FFFFFF
 *
 * The blue (#0D00BF) that surrounds all of this in the inbox is the one thing
 * deliberately dropped, along with the email's own header — his two
 * exceptions.
 */
const FRAME_PX = 670;
const SIDE_PAD_PX = 40;
/* The four colours live in globals.css under .nl-article, because dark mode
   needs the inverse of each and a stylesheet is where a theme belongs. */
const INK = "var(--nl-ink)";
const HEADING_INK = "var(--nl-head)";
const LINK_INK = "var(--nl-link)";
const PAPER = "var(--nl-paper)";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return allIssueSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params;
  const issue = getIssue(slug);
  if (!issue) return {};
  return {
    title: issue.title,
    description: issue.blurb,
    alternates: { canonical: `/newsletter/${issue.slug}` },
  };
}

function Block({ block }: { block: NewsletterBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2
          style={{
            fontFamily:
              block.face === "serif"
                ? "var(--nl-body), Georgia, serif"
                : "var(--nl-heading), Helvetica, Arial, sans-serif",
            fontWeight: 700,
            fontSize: 24,
            lineHeight: 1.333,
            color: HEADING_INK,
            margin: 0,
            paddingTop: 16,
            paddingBottom: 4,
          }}
        >
          {block.text}
        </h2>
      );
    case "para":
      return (
        <p
          style={{
            fontFamily: "var(--nl-body), Georgia, serif",
            fontSize: 16,
            lineHeight: 1.5,
            color: INK,
            margin: 0,
            padding: "12px 0",
          }}
        >
          {block.text}
        </p>
      );
    case "image": {
      /* An ornament is one of the little drawings that separate the sections
         — a star, a rule, the sign-off worm. The email centres them at their
         own size; a picture that belongs to the writing runs the measure. */
      /* A `rule` is one of the full-measure dividers — 5000x320 of hairline
         with a star at each end — or the sign-off worm, which is the same
         shape. 2026-12-07, Noah: "The lines/rules on the actual newsletter
         are too narrow, they should be the width of the newsletter like how
         I had in the email and figma." They had been capped at 220px, which
         turned a rule into a dash. */
      const rule = block.width === "rule";
      return (
        <figure
          style={{
            margin: rule ? "24px 0" : "16px 0",
            maxWidth: "100%",
            textAlign: "center",
          }}
        >
          {block.darkSrc ? (
            <>
              <Image
                src={block.src}
                alt={block.caption ?? ""}
                width={1400}
                height={1000}
                sizes={`${FRAME_PX - SIDE_PAD_PX * 2}px`}
                className="nl-light-only"
                style={{ width: "100%", height: "auto" }}
              />
              <Image
                src={block.darkSrc}
                alt=""
                width={1400}
                height={1000}
                sizes={`${FRAME_PX - SIDE_PAD_PX * 2}px`}
                className="nl-dark-only"
                style={{ width: "100%", height: "auto" }}
              />
            </>
          ) : (
            <Image
              src={block.src}
              alt={block.caption ?? ""}
              width={1400}
              height={1000}
              sizes={`${FRAME_PX - SIDE_PAD_PX * 2}px`}
              className={block.invertOnDark ? "invert-on-dark" : undefined}
              style={{ width: "100%", height: "auto" }}
            />
          )}
          {block.caption ? (
            <figcaption
              style={{
                fontFamily: "var(--nl-body), Georgia, serif",
                fontSize: 12,
                lineHeight: 1.5,
                color: INK,
                paddingTop: 8,
                textAlign: "left",
              }}
            >
              {block.caption}
            </figcaption>
          ) : null}
        </figure>
      );
    }
    case "embed": {
      /* REAL EMBEDS (2026-12-07, Noah: "Try real embeds"). The email shows a
         poster frame that opens the app; these play in place, which is what
         the Figma's screenshot of Gmail looks like anyway.

         YouTube goes through youtube-nocookie, which is the same player
         without the tracking cookie until someone presses play. TikTok has
         no such option — the moment this renders, TikTok knows a reader is
         here. That is the trade an embed is, and it is the one he asked
         for. `loading="lazy"` at least holds it back until it is scrolled
         to. */
      const youtubeId =
        block.kind === "youtube"
          ? (block.url.match(/[?&]v=([\w-]{6,})/) ?? [])[1]
          : undefined;
      const tiktokId =
        block.kind === "tiktok"
          ? (block.url.match(/\/video\/(\d+)/) ?? [])[1]
          : undefined;
      const src = youtubeId
        ? `https://www.youtube-nocookie.com/embed/${youtubeId}`
        : tiktokId
          ? `https://www.tiktok.com/embed/v2/${tiktokId}`
          : null;
      if (!src) {
        return (
          <p style={{ fontFamily: "var(--nl-body), Georgia, serif", fontSize: 16, lineHeight: 1.5, color: INK, margin: 0, padding: "12px 0" }}>
            <a href={block.url} target="_blank" rel="noopener noreferrer" style={{ color: LINK_INK, textDecoration: "underline", fontStyle: "italic" }}>
              {block.title}
            </a>
          </p>
        );
      }
      /* 325x578 is TikTok's OWN recommended size — asked of its oEmbed
         endpoint rather than guessed. The box was 325x740, and the 162px of
         nothing underneath is what Noah saw: "there's a large space below
         the TikTok." YouTube's is 16:9. */
      const portrait = block.kind === "tiktok";
      return (
        <div
          style={{
            margin: "16px auto",
            maxWidth: portrait ? 325 : "100%",
            aspectRatio: portrait ? "325 / 578" : "16 / 9",
          }}
        >
          <iframe
            src={src}
            title={block.title}
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ width: "100%", height: "100%", border: 0 }}
          />
        </div>
      );
    }
    case "email":
      return (
        <p
          style={{
            fontFamily: "var(--nl-body), Georgia, serif",
            fontSize: 16,
            lineHeight: 1.5,
            color: INK,
            margin: 0,
            padding: "12px 0",
          }}
        >
          <a
            href={`mailto:${EMAIL}`}
            style={{ color: LINK_INK, textDecoration: "underline", fontStyle: "italic" }}
          >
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
    <main
      className={`${bodyFace.variable} ${headingFace.variable} w-full pt-[14vh] md:pt-[9.5vh] pb-[12vh]`}
    >
      {/* Full-width main, so the masthead's rules can reach the screen edge
          on desktop; the issue itself keeps the page's measure below. */}
      <NewsletterMasthead />

      <div className="mx-auto w-full max-w-(--maxw) px-(--gutter)">

        {/* THE ISSUE, ON ITS OWN SHEET. The email's ground is white and its
            text is a warm near-black, and both stay that way here whatever the
            site's theme is doing around them — "it needs to look identical".
            The sheet is what makes that read as a choice rather than as a page
            that forgot to switch. */}
        <article
          style={{
            background: PAPER,
            maxWidth: FRAME_PX,
            margin: "7vh auto 0",
            padding: `40px ${SIDE_PAD_PX}px`,
          }}
        >
          {/* "Issue 01 / November 30th 2026", centred between two blue stars,
              exactly as the email opens. */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 24,
              paddingBottom: 8,
            }}
          >
            <Image src="/assets/newsletter/star-blue-6.png" alt="" width={400} height={425} style={{ width: 22, height: "auto" }} />
            <p
              style={{
                fontFamily: "var(--nl-body), Georgia, serif",
                fontSize: 16,
                lineHeight: 1.5,
                color: INK,
                margin: 0,
                textAlign: "center",
              }}
            >
              Issue {String(issue.issue).padStart(2, "0")}
              <br />
              <span style={{ fontSize: 12 }}>{issue.dateLabel}</span>
            </p>
            <Image src="/assets/newsletter/star-blue-5.png" alt="" width={400} height={428} style={{ width: 22, height: "auto" }} />
          </div>

          {issue.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </article>

        {/* 2026-12-07: "update the typeface to regular akzidenz grotesk, make
            it slightly larger, all lower case, and replace the arrow glyph
            with a yellow arrow clay pointing to the left." */}
        <div style={{ marginTop: "6vh", textAlign: "center" }}>
          <Link
            href="/newsletter"
            className="inline-flex items-center gap-3 no-underline"
            style={{ fontFamily: "var(--font-sans)", fontSize: "var(--text-body)" }}
          >
            <Image
              src="/assets/newsletter/arrow-yellow-left.png"
              alt=""
              width={360}
              height={257}
              style={{ width: "2.4em", height: "auto" }}
            />
            <span className="underline underline-offset-4">all issues</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
