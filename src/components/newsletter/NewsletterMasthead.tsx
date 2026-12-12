"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import HeadWithEyes from "@/components/HeadWithEyes";
import TaglineBand from "./TaglineBand";

/*
 * THE NEWSLETTER'S OWN MASTHEAD (2026-12-07).
 *
 * Noah: "The very top header (the c logo and the switch) stay the same as we
 * have on the site. The main header is different for the newsletters and
 * stays the same both for the newsletter home and for the actual newsletter
 * articles."
 *
 * So this sits UNDER the site's own furniture — ThemeToggle and HomeLink are
 * rendered globally in layout.tsx and are untouched — and both /newsletter
 * and /newsletter/[slug] open with it.
 *
 * EVERY SIZE IS A PERCENTAGE OF THE LOCKUP'S OWN WIDTH, measured off the
 * Figma frame rather than guessed: the wordmark's ink runs 2.1% to 95.2%
 * across it, the head's 81.8% to 94.7%, the hand's turned box 16.6% to
 * 34.3%. Proportional, because the mobile frame is the same drawing at a
 * narrower measure — one layout, not two. `cqw` rather than `vw` so the
 * block answers to the column it is in and not to the window.
 *
 * 2026-12-08 the masthead went FULL BLEED on desktop — Noah: "let's try
 * making the 'cousineau's irregular' graphic 90% of the width of the page.
 * Extend the rules ... all the way across the screen. ... Do not do any of
 * this for mobile." That is three nested boxes rather than one, and each
 * earns its place:
 *
 *   .nl-masthead-inner  the page's measure on a phone, the whole window
 *                       from 768px up
 *   .nl-lockup          the query container for everything below — 100% of
 *                       that inner box on a phone, 90% of it on desktop
 *   TaglineBand         its own container, so the rules reach the screen
 *                       edge while the lockup stops at 90%
 *
 * The numbers below did not change, and that is the point of putting the
 * container on .nl-lockup: the head and the hand are placed against the
 * WORDMARK, so they have to scale with it and not with the window.
 * globals.css holds the two measures.
 */

/** Measured off "Desktop Newsletter Home", as percentages of the block. */
const WORDMARK_ASPECT = "1622 / 476";
/* The head is placed by its RIGHT edge, because that is the edge that lines
   up with the end of the wordmark.
   2026-12-08: these numbers shrank because the ASSET changed, not because
   the head did. The old file was Noah's email export, which carries a wide
   transparent margin — the face was 57.6% of the canvas's width and started
   21.6% down it — so the box had to be inflated to 23.3 and lifted to -10.8
   to put a 13.4-wide head where it belongs. head-newsletter.v2.png is
   cropped to its own ink, so the box IS the head and the numbers below are
   simply where the head goes. They were derived from the old geometry
   rather than re-judged (the ink's centre sat 11.62 in from the right and
   6.70 down, and still does), so the head is the same size in the same
   place, keeping its chin off the "a" in "irregular"; only the eyes are
   fixed. The 15-degree turn is about the box centre, which in the old
   padded file coincided with the ink's centre to within 0.02cqw — which is
   why swapping a padded canvas for a tight one does not shift it. */
const HEAD = { right: 4.91, width: 13.42, top: -3.12, rotate: 15 };
/** The hand is drawn upright and turned a quarter turn to point at the word,
 *  so its box carries the UNROTATED width and is placed by its centre. */
const HAND = { centreX: 25.45, centreY: 23.37, width: 9.5 };
const TAGLINE = { gapAbove: 3.6 };

/** Where the hand settles, and the swing it settles through.
 *
 *  Noah: "I want the hand to animate and tilt slightly like how it is
 *  animated in the footer." The footer's hand plays a decaying rotational
 *  wobble when it arrives, so these are FallenHand's own numbers rather than
 *  a second invention of the same gesture. */
const HAND_REST_DEG = 90;
const HAND_SWING = [-22, 11, -7.5, 4.5, -2, 0];
/* Longer than the footer's by half — 2026-12-07, Noah: "I would like the
   hand to roll just for slightly longer." The shape of the swing is the
   footer's; only the clock is slower, and there is one more small swing on
   the end of it. */
const HAND_SWING_SECONDS = [0.45, 0.54, 0.48, 0.42, 0.36];

export default function NewsletterMasthead() {
  const handRef = useRef<HTMLDivElement>(null);
  /* Constant, but a ref because that is the shape HeadWithEyes reads — it
     expects a live angle from hosts that actually turn. */
  const headRotation = useRef(HEAD.rotate);

  useEffect(() => {
    const el = handRef.current;
    if (!el) return;
    /* A reader who has asked for less motion gets the pose and none of the
       swing — the same bargain the rest of the site strikes. */
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(el, { rotate: HAND_REST_DEG });
      return;
    }
    const tl = gsap.timeline();
    tl.set(el, { rotate: HAND_REST_DEG + HAND_SWING[0] });
    HAND_SWING.slice(1).forEach((deg, i) => {
      tl.to(el, {
        rotate: HAND_REST_DEG + deg,
        duration: HAND_SWING_SECONDS[i],
        ease: i === 0 ? "sine.out" : "sine.inOut",
      });
    });
    return () => {
      tl.kill();
    };
  }, []);

  return (
    <header className="relative w-full" aria-label="Cousineau's Irregular">
      <div className="nl-masthead-inner">
        {/* The lockup, and the query container every number below is a
            percentage of. The box takes the wordmark's own aspect, so the
            head and the hand can be placed against it in percentages and
            stay put at any width. */}
        <div className="nl-lockup">
          <div className="relative w-full" style={{ aspectRatio: WORDMARK_ASPECT }}>
            {/* 2026-12-08: "For both mobile and desktop, make the
                'cousineau's irregular' graphic link back to the newsletter
                homepage." Only the wordmark is the link — the head and the
                hand are drawn after it and sit on top, so a click on either
                of those is not a click on this. */}
            {/* THE PAGE'S H1 (2026-12-12). /newsletter exposed an <h2> per
                issue and no level-1 heading at all, so the page had no top
                to its outline — the same defect / and /about had. The
                wordmark is the masthead, so it becomes the heading rather
                than gaining a hidden copy, and the h1's accessible name
                comes from the image's alt.

                Wrapping the LINK and not the box around it is deliberate:
                that box also holds the head and the hand, which have no
                business inside a heading. Costs nothing in layout — the
                link is `absolute inset-0`, so this h1 is a static block
                with no in-flow children and zero height, and the link still
                positions against the `relative` box above. Verified
                identical at 390/768/1512/1920. */}
            <h1 className="m-0">
              <Link href="/newsletter" className="absolute inset-0 block">
                <Image
                  src="/assets/newsletter/wordmark.png"
                  alt="Cousineau's Irregular"
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 70vw"
                  /* Black type on nothing, so on black it is nothing. The
                     site's own utility turns it white in dark mode — the
                     same one the pencil icons use. */
                  className="object-contain invert-on-dark"
                />
              </Link>
            </h1>

            {/* HIS HEAD, AND IT WATCHES THE CURSOR. Noah: "I do not want my
                head to move, but I DO want the eyes to track the cursor like
                how we have on the 'about me' page."

                It is the same photograph as the about page's — the site's
                copy already has the sockets cut out of it and the pupils
                wired behind them — so this is that component rather than a
                second go at the same trick. The `rotationRef` is a constant
                here, because HeadWithEyes only wants one so it can
                counter-rotate against a host that actually turns. */}
            <div
              className="absolute"
              style={{
                right: `${HEAD.right}cqw`,
                top: `${HEAD.top}cqw`,
                width: `${HEAD.width}cqw`,
                rotate: `${HEAD.rotate}deg`,
              }}
            >
              <HeadWithEyes priority alt="" rotationRef={headRotation} variant="newsletter" />
            </div>

            {/* The pointing hand, a quarter turn onto its side so it points
                at the word. The rotation lives on the inner box so the
                wobble can run on it without fighting the placement on the
                outer one. */}
            <div
              className="absolute"
              style={{
                left: `${HAND.centreX}cqw`,
                top: `${HAND.centreY}cqw`,
                width: `${HAND.width}cqw`,
                translate: "-50% -50%",
              }}
            >
              <div
                ref={handRef}
                className="relative w-full"
                style={{ aspectRatio: "900 / 1532" }}
              >
                <Image
                  src="/assets/newsletter/pointing-hand.png"
                  alt=""
                  fill
                  priority
                  sizes="12vw"
                  className="object-contain"
                />
              </div>
            </div>
          </div>
        </div>

        {/* The line under the lockup — and on desktop it is wider than the
            lockup, running the full width of the window. See TaglineBand. */}
        <TaglineBand marginTop={TAGLINE.gapAbove}>
          irregular updates from an&nbsp;
          <span className="italic">irregular</span>&nbsp;designer
        </TaglineBand>
      </div>
    </header>
  );
}
