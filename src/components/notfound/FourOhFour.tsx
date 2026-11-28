"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useIsPhone } from "@/lib/useIsPhone";
import { CMark } from "@/components/CMark";
import { ThrowableGlyph, type GlyphSpec } from "./ThrowableGlyph";

/*
 * THE 404 (rebuilt 2026-11-27 around Noah's own artwork).
 *
 * Noah: "I want the 404 page to be very simple. On desktop, I want the 404
 * to be written horizontally with the attached images. Try to match the size
 * in the reference image. Have these letters slowly move up and down so they
 * feel floaty, but aren't moving too fast. Have it so the user can drag and
 * throw the numbers if they want to. Below is a red arrow pointing at the C
 * logo. The C logo stays still and brings the user back to the home page.
 * The red arrow is pointing at the c and is animated slightly."
 *
 * And the phone: "Have the mobile version operate the same, but make it so
 * that the numbers don't wiggle around quite as much. Once a user clicks and
 * throws a number, they can have it move with the tilt of the phone."
 *
 * This replaces the clock lockup that used to be here. That page was built
 * when the 404 had no artwork of its own and borrowed the away screen's.
 *
 * ---------------------------------------------------------------------
 * THE NUMBERS ARE SIZED AND PLACED FROM THE REFERENCE, NOT BY EYE.
 *
 * Noah supplied two mock frames — "404 Screen Desktop.png" (8000x4500) and
 * "404 Screen Mobile.png" (4500x8000). Each piece's ink box was measured off
 * those frames by colour, and the numbers below are those boxes as a share
 * of the frame:
 *
 *   DESKTOP (16:9)          centre x, y        ink height
 *     chalk 4               30.85%, 43.61%       38.72%
 *     felt 0                49.45%, 42.10%       39.61%
 *     clay 4                67.75%, 43.43%       39.08%
 *     red arrow             40.50%, 83.39%       10.30%  (rotated — see below)
 *     © mark                49.95%, 85.52%       17.76%
 *
 *   MOBILE (9:16)
 *     chalk 4               48.10%, 26.72%       16.70%
 *     felt 0                50.00%, 46.68%       17.15%
 *     clay 4                49.40%, 67.32%       16.82%
 *     red arrow             33.00%, 87.63%        5.91%
 *     © mark                49.95%, 89.09%        9.96%
 *
 * The three numerals do not share a centre line in either frame — 43.61,
 * 42.10, 43.43 on the desktop — and that is kept. They are hand-made
 * objects placed by hand; levelling them would be tidier and more dead.
 *
 * THE ARTWORK IS TRIMMED TO ITS INK, so an element box IS the ink box and
 * these percentages land directly on `height` and `left`/`top`. The source
 * PNGs carry 20-60px of transparent margin, which would otherwise have to
 * be unpicked from every number here.
 *
 * TWO UNITS PER SIZE, and the smaller wins. A height written only in `dvh`
 * holds the reference exactly on a 16:9 window and runs the numerals off
 * the sides of a short wide one; the `vw` twin is the same size expressed
 * against width, so at the reference's own proportions they are equal and
 * anywhere else the lockup shrinks to fit rather than overflowing.
 */

/** Trimmed artwork, measured: see public/assets/404. */
const ART = {
  chalk: { src: "/assets/404/four-chalk.webp", w: 601, h: 746 },
  felt: { src: "/assets/404/zero-felt.webp", w: 717, h: 976 },
  clay: { src: "/assets/404/four-clay.webp", w: 803, h: 1100 },
  arrow: { src: "/assets/404/arrow-red.webp", w: 813, h: 958 },
};

/* The reference frames' own proportions, used to convert each height into
   its width-based twin: desktop 563/1000, mobile 1778/1000. */
const DESKTOP_GLYPHS: GlyphSpec[] = [
  { id: "chalk", ...ART.chalk, alt: "4", vh: 38.72, vw: 21.8, cx: 30.85, cy: 43.61 },
  { id: "felt", ...ART.felt, alt: "0", vh: 39.61, vw: 22.3, cx: 49.45, cy: 42.1 },
  { id: "clay", ...ART.clay, alt: "4", vh: 39.08, vw: 22.0, cx: 67.75, cy: 43.43 },
];

const PHONE_GLYPHS: GlyphSpec[] = [
  { id: "chalk", ...ART.chalk, alt: "4", vh: 16.7, vw: 29.69, cx: 48.1, cy: 26.72 },
  { id: "felt", ...ART.felt, alt: "0", vh: 17.15, vw: 30.49, cx: 50.0, cy: 46.68 },
  { id: "clay", ...ART.clay, alt: "4", vh: 16.82, vw: 29.9, cx: 49.4, cy: 67.32 },
];

/*
 * THE ARROW IS ROTATED, and by a measured amount rather than a guessed one.
 *
 * In the artwork the two prongs point up; in both of Noah's frames they
 * trail to the upper and lower left with the join aimed at the ©. The angle
 * from each shape's ink centroid to its farthest point — the end of the long
 * prong — is -99.3 degrees in the file and -144.1 in the frame, so the frame
 * turns it 45 degrees anticlockwise. Confirmed against the other
 * measurement that angle has to satisfy: a 0.849-wide shape turned 45
 * degrees has a square bounding box, and the arrow's box in the frame is
 * 59x58.
 *
 * Which means the HEIGHT above is the box of the TURNED arrow, not of the
 * element. An unrotated element of height H and aspect a occupies
 * (H + aH)·cos45 once turned, so the element is the measured box divided by
 * 1.849·cos45 — 7.88% of the frame's height on the desktop, 4.52 on the
 * phone.
 */
const ARROW_DEG = -45;
const DESKTOP_ARROW = { vh: 7.88, vw: 4.44, cx: 40.5, cy: 83.39 };
const PHONE_ARROW = { vh: 4.52, vw: 8.03, cx: 33.0, cy: 87.63 };
const DESKTOP_MARK = { vh: 17.76, vw: 10.0, cx: 49.95, cy: 85.52 };
const PHONE_MARK = { vh: 9.96, vw: 17.71, cx: 49.95, cy: 89.09 };

/*
 * HOW FAR AND HOW SLOWLY THEY BOB.
 *
 * "slowly move up and down so they feel floaty, but aren't moving too fast"
 * — so the amplitude is small and the period long enough that no numeral
 * ever looks like it is bouncing. The three run at different periods and
 * start at different points in their cycle, because three objects rising and
 * falling together read as one object in three pieces.
 *
 * The phone takes two thirds the travel: "make it so that the numbers don't
 * wiggle around quite as much." The periods are the same — it is the
 * distance he was describing, and slowing them further would stop them
 * reading as motion at all on a screen that size.
 *
 * The travel is the distance from the middle, so a numeral covers twice
 * this. 14px against a 350px numeral is 4% of its own height.
 */
const BOB = [
  { px: 14, seconds: 5.2, delay: 0 },
  { px: 11, seconds: 6.4, delay: -2.1 },
  { px: 13, seconds: 5.8, delay: -3.6 },
];
const PHONE_BOB_SCALE = 0.65;

function box(p: { vh: number; vw: number; cx: number; cy: number }, aspect: number) {
  const height = `min(${p.vh}dvh, ${p.vw}vw)`;
  const width = `calc(${height} * ${aspect.toFixed(4)})`;
  return {
    position: "absolute" as const,
    height,
    width,
    left: `calc(${p.cx}% - ${width} / 2)`,
    top: `calc(${p.cy}% - ${height} / 2)`,
  };
}

export default function FourOhFour() {
  const phone = useIsPhone();
  /* The box the numbers are thrown around in. It is this element rather
     than <main> because useThrowable reads offsetLeft/offsetTop and needs
     its container to be the offsetParent. */
  const fieldRef = useRef<HTMLDivElement>(null);

  const glyphs = phone ? PHONE_GLYPHS : DESKTOP_GLYPHS;
  const arrow = phone ? PHONE_ARROW : DESKTOP_ARROW;
  const mark = phone ? PHONE_MARK : DESKTOP_MARK;

  return (
    <main
      data-not-found
      style={{
        position: "relative",
        height: "100dvh",
        overflow: "hidden",
        /* BLACK WHATEVER THE THEME IS, written out rather than taken from
           --color-ink. Those tokens trade places in dark mode, and this
           page cannot follow them: the 4 on the left is white chalk, and on
           a white ground it would simply not be there. */
        background: "#0d0d0d",
        color: "#ffffff",
      }}
    >
      {/* The page IS the words "404, page not found" — but it says them in
          clay, felt and chalk, which a screen reader cannot see. */}
      <h1 className="sr-only">404 — page not found</h1>

      <div ref={fieldRef} style={{ position: "absolute", inset: 0 }}>
        {glyphs.map((spec, i) => (
          <ThrowableGlyph
            key={spec.id}
            spec={spec}
            containerRef={fieldRef}
            tilt={phone}
            bob={BOB[i].px * (phone ? PHONE_BOB_SCALE : 1)}
            bobSeconds={BOB[i].seconds}
            bobDelay={BOB[i].delay}
          />
        ))}
      </div>

      {/* The arrow. Not throwable — it belongs to the © beside it, and a
          pointer left hanging in the air points at nothing. The nudge is on
          the outer box so it travels in PAGE space, towards the mark; the
          rotation is on the wrapper inside it so the two never multiply out
          in the wrong order. */}
      <div data-404-arrow style={box(arrow, ART.arrow.w / ART.arrow.h)} aria-hidden>
        <div className="nc-404-arrow" style={{ position: "absolute", inset: 0 }}>
          <div
            style={{ position: "absolute", inset: 0, transform: `rotate(${ARROW_DEG}deg)` }}
          >
            <Image
              src={ART.arrow.src}
              alt=""
              fill
              priority
              sizes="(max-width: 767px) 20vw, 10vw"
              draggable={false}
              className="object-contain pointer-events-none select-none"
            />
          </div>
        </div>
      </div>

      {/* The way out. */}
      <Link
        href="/"
        data-return-home
        aria-label="Back to the home page"
        style={{ ...box(mark, 1), color: "#ffffff" }}
      >
        <CMark />
      </Link>
    </main>
  );
}
