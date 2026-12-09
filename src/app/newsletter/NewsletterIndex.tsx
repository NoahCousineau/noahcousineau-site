import Link from "next/link";
import Image from "next/image";
import NewsletterMasthead from "@/components/newsletter/NewsletterMasthead";
import TaglineBand from "@/components/newsletter/TaglineBand";
import DraggableSpinCard from "@/components/DraggableSpinCard";

/** Where "subscribe" goes. beehiiv's own sign-up page for the publication —
 *  the about page's envelope points at the publication's front door, and
 *  Noah asked for this one to go straight to the form: "I want the letter
 *  animation to link to the email subscribe page with beehiiv." */
const SUBSCRIBE_URL = "https://noahs-newsletter-4eac34.beehiiv.com/subscribe";

export type IndexItem = {
  slug: string;
  issue: number;
  dateLabel: string;
  title: string;
  illustration: string | null;
};

/*
 * THE NEWSLETTER'S FRONT PAGE (2026-12-07, built to Noah's Figma).
 *
 * "Below that, stories are organized on a 3 column grid. We don't need a
 * search bar yet nor do we need page numbers as I can't imagine I'll be
 * writing TONS of stories and newsletters. The newsletters are organized
 * chronologically so that the top left is the most recent. For now we only
 * have one newsletter live, so we will only see one on the actual site."
 *
 * The search field that stood here is gone — it was built from his first
 * brief, the design that followed has no room for one, and a field that
 * filters one card is furniture pretending to be a tool. `haystack` stays in
 * lib/newsletters for when there is an archive worth searching.
 *
 * "For the mobile version, everything is the same except that the 3 column
 * grid becomes just one column." Nothing else changes, so nothing else is
 * written twice.
 */
export default function NewsletterIndex({ items }: { items: IndexItem[] }) {
  /* The masthead is a direct child of a FULL-WIDTH main so that it can run
     its rules to the screen edge on desktop without 100vw, which would have
     overhung by a scrollbar's width. Everything after it keeps the page's
     own measure, in the div below. */
  return (
    <main className="w-full pt-[14vh] md:pt-[9.5vh] pb-[12vh]">
      <NewsletterMasthead />

      <div className="mx-auto w-full max-w-(--maxw) px-(--gutter)">
        <ul className="mt-[7vh] grid list-none grid-cols-1 gap-x-(--gutter) gap-y-[6vh] p-0 md:grid-cols-3">
          {items.map((n) => (
            /* 2026-12-08, Noah: "the story slot on the newsletter home page
               on mobile is too large. Let's have it take up 60% of the
               screen." 60vw, so it is 60% of the SCREEN rather than 60% of
               the page's measure — the two differ by the gutter, and a
               phone's gutter is 24px. The whole slot travels together:
               frame, date and title are one card and one link, and a
               229px drawing with a 327px title under it would read as two
               separate things.

               CENTRED IN THE SCREEN (2026-12-08: "the size is good but
               let's make sure it's centered on the page"). `margin-inline:
               auto` on a grid item centres it in its own track, and the
               track is the full column, so the 20% left over lands as 10%
               either side. The type inside stays ranged left — the card is
               centred, not the writing.

               Mobile only. The desktop grid is three columns of the page
               measure and is untouched; there the slot fills its track, so
               the auto margins would have nothing to share out anyway. */
            <li key={n.slug} className="mx-auto w-[60vw] md:mx-0 md:w-full">
              <Link href={`/newsletter/${n.slug}`} className="group block no-underline">
                {/* THE BOX IS THE STORY. Noah draws one illustration per issue
                    and it stands in the keyline frame; until there is one, the
                    issue number stands in its place, which is the whole reason
                    the number is data and not part of a picture. */}
                <div className="relative aspect-[4/3] overflow-hidden border-2 border-current transition-transform duration-(--dur-fast) ease-(--ease-out-expo) group-hover:-translate-y-1">
                  {n.illustration ? (
                    <Image
                      src={n.illustration}
                      alt=""
                      fill
                      sizes="(max-width: 768px) 100vw, 33vw"
                      /* 2026-12-08, Noah: "The drawing used on the site is
                         coming out strange. On light mode, make this have a
                         white background. On dark mode, inverse it."
                         His pencil drawing was authored white-on-black, and
                         it was being shown as drawn in BOTH themes — a black
                         box on a white page. The asset is now the light form
                         (black on white, built by
                         tools/newsletter-assets/build_issue01_assets.py) and
                         the site's own utility turns it back over for dark
                         mode, which is one file instead of two. */
                      className="object-cover invert-on-dark"
                    />
                  ) : (
                    <span
                      className="absolute inset-0 grid place-items-center leading-none opacity-15"
                      style={{ fontSize: "var(--text-display)" }}
                      aria-hidden
                    >
                      {String(n.issue).padStart(2, "0")}
                    </span>
                  )}
                </div>
                <p
                  className="mt-3 mb-0"
                  style={{ fontSize: "var(--text-caption)", color: "var(--color-muted)" }}
                >
                  Issue {String(n.issue).padStart(2, "0")} &middot; {n.dateLabel}
                </p>
                {/* 2026-12-07: "tighten the leading used in the article
                    title" — it wrapped to two lines at the browser's default
                    1.5. */}
                <h2
                  className="mt-1 mb-0 font-normal tracking-tight"
                  style={{ fontSize: "var(--text-heading)", lineHeight: 1.05 }}
                >
                  {n.title}
                </h2>
              </Link>
            </li>
          ))}
        </ul>

      </div>

      {/* THE ENVELOPE COMES BACK (2026-12-07). Noah: "I would like the
          spinning envelope to return to this page, just underneath the
          oldest story. This will be between the oldest story and the
          footer."

          It is the about page's envelope — the same component, the same
          artwork, the same backwards spin — rather than a second one that
          merely looks like it. No clay arrows aimed at it: "I DO NOT want
          the arrows pointing to the letter." The line above it is the
          masthead's own band, which is what "formatted the same way as
          'irregular updates from an irregular designer'" asks for.

          The card sizes itself in artboard units, so the box around it
          declares one — twice the size on a phone, which is what the about
          page does with the same card and for the same reason: a 26%-wide
          envelope on a 390px screen is a stamp. */}

      {/* 2026-12-08, Noah: "make the rule that is directly above 'subscribe
          to the newsletter' also extend across the whole screen." It is the
          masthead's own band, so it now gets the masthead's own box —
          `nl-masthead-inner`, which is the page measure on a phone and the
          whole window from 768px up. That is one class rather than a
          second full-bleed rule, and it means the two lines cannot drift
          apart: the type between them is the same size on both, which is
          what "formatted the same way" asked for in the first place.

          THE ENVELOPE STAYS ON THE PAGE'S MEASURE, in its own padded box
          below. It is sized in artboard units off its container, so letting
          it inherit a full-window container would have grown the card by
          the same fifth the rule just gained. */}
      <section className="mt-[12vh] w-full" aria-label="Subscribe">
        <div className="nl-masthead-inner">
          <TaglineBand arrows={false} ruleBelow={false}>
            Subscribe to the newsletter
          </TaglineBand>
        </div>

        <div className="mx-auto w-full max-w-(--maxw) px-(--gutter)">
          <div className="nl-u w-full" style={{ containerType: "inline-size" }}>
            <a
              href={SUBSCRIBE_URL}
              target="_blank"
              rel="noreferrer"
              className="mx-auto mt-[4cqw] block w-fit no-underline"
            >
              <DraggableSpinCard
                frontSrc="/assets/about/envelope-front.webp"
                backSrc="/assets/about/envelope-back.webp"
                rotationSpeedDegPerSec={-75}
                widthUnits={504}
                alt="Subscribe to Cousineau's Irregular"
                invertOnDark
                edge={false}
              />
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
