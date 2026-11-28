"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useIsPhone } from "@/lib/useIsPhone";
import { CMark } from "@/components/CMark";
import ForceDarkTheme from "@/components/ForceDarkTheme";
import { ThrowableGlyph, stageBox, type GlyphSpec } from "./ThrowableGlyph";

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
 * ---------------------------------------------------------------------
 * EVERYTHING SITS ON A STAGE, AND THE STAGE SCALES WITH THE WINDOW.
 *
 * Noah, on the first version: "Have the elements on the 404 page scale
 * respective of the browser window size."
 *
 * That version sized each piece against the viewport and placed it at a
 * percentage of the viewport, which are two different things and come
 * apart the moment the window is not the reference's shape. At 1512x700
 * the numerals were capped by the height and the gaps were set by the
 * width, so they came out small and strewn across the screen; at 900x1000
 * the opposite, and the blue 4 overlapped the 0.
 *
 * So the lockup is laid out on a STAGE: the largest rectangle of the
 * reference's own proportions that fits the window, centred in it. Every
 * size and every position below is a fraction of that stage, which is what
 * makes the whole composition scale as one object — the numerals, the gaps
 * between them, the arrow, the mark and the float all together. On a window
 * the shape of the reference the stage IS the window.
 *
 * It is the same idea as the artboard the rest of the site is built on
 * (see the `--u` note in CLAUDE.md); it keeps both dimensions because this
 * composition is pinned vertically as well as horizontally.
 *
 * The numerals are still thrown around the WHOLE window, not the stage:
 * the stage decides where things start, gravity has the run of the screen.
 *
 * ---------------------------------------------------------------------
 * THE NUMBERS ARE MEASURED FROM NOAH'S REFERENCE FRAMES, NOT PLACED BY EYE.
 *
 * "404 Screen Desktop.png" (8000x4500) and "404 Screen Mobile.png"
 * (4500x8000). Each piece's ink box was found by colour and is written
 * below as a fraction of the frame: `cx`/`cy` is its centre, `fh` its
 * height against the frame's height.
 *
 * The three numerals do not share a centre line in either frame — 0.4361,
 * 0.4210, 0.4343 on the desktop — and that is kept. They are hand-made
 * objects placed by hand; levelling them would be tidier and more dead.
 *
 * THE ARTWORK IS TRIMMED TO ITS INK, so an element box IS the ink box and
 * these fractions land directly on height/left/top. The source PNGs carry
 * 20-60px of transparent margin, which would otherwise have to be unpicked
 * from every number here.
 */

/** Trimmed artwork, measured: see public/assets/404. */
const ART = {
  chalk: { src: "/assets/404/four-chalk.webp", w: 601, h: 746 },
  felt: { src: "/assets/404/zero-felt.webp", w: 717, h: 976 },
  clay: { src: "/assets/404/four-clay.webp", w: 803, h: 1100 },
  arrow: { src: "/assets/404/arrow-red.webp", w: 813, h: 958 },
};

/** The reference frames' own proportions — the stage's shape. */
const DESKTOP_AR = 1000 / 563;
const PHONE_AR = 1000 / 1778;

const DESKTOP_GLYPHS: GlyphSpec[] = [
  { id: "chalk", ...ART.chalk, alt: "4", fh: 0.3872, cx: 0.3085, cy: 0.4361 },
  { id: "felt", ...ART.felt, alt: "0", fh: 0.3961, cx: 0.4945, cy: 0.421 },
  { id: "clay", ...ART.clay, alt: "4", fh: 0.3908, cx: 0.6775, cy: 0.4343 },
];

const PHONE_GLYPHS: GlyphSpec[] = [
  { id: "chalk", ...ART.chalk, alt: "4", fh: 0.167, cx: 0.481, cy: 0.2672 },
  { id: "felt", ...ART.felt, alt: "0", fh: 0.1715, cx: 0.5, cy: 0.4668 },
  { id: "clay", ...ART.clay, alt: "4", fh: 0.1682, cx: 0.494, cy: 0.6732 },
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
 * Which means `fh` below is the box of the TURNED arrow, not of the
 * element. An unrotated element of height H and aspect a occupies
 * (H + aH)·cos45 once turned, so the element is the measured box divided by
 * 1.849·cos45.
 */
const ARROW_DEG = -45;
const DESKTOP_ARROW = { fh: 0.0788, cx: 0.405, cy: 0.8339 };
const PHONE_ARROW = { fh: 0.0452, cx: 0.33, cy: 0.8763 };
const DESKTOP_MARK = { fh: 0.1776, cx: 0.4995, cy: 0.8552 };
const PHONE_MARK = { fh: 0.0996, cx: 0.4995, cy: 0.8909 };

/*
 * HOW FAR AND HOW SLOWLY THEY BOB.
 *
 * "slowly move up and down so they feel floaty, but aren't moving too fast"
 * — so the travel is small and the period long enough that no numeral ever
 * looks like it is bouncing. The three run at different periods and start
 * at different points in their cycle, because three objects rising and
 * falling together read as one object in three pieces.
 *
 * In stage units, like everything else here: 0.0165 of the stage's height
 * is 14px on a 1512-wide window and shrinks with it, where a fixed 14px
 * would have been a twitch on a large screen and a lurch on a small one.
 * The travel is measured from the middle, so a numeral covers twice it.
 *
 * The phone takes two thirds: "make it so that the numbers don't wiggle
 * around quite as much." The periods are the same — it is the distance he
 * was describing, and slowing them further would stop them reading as
 * motion at all on a screen that size.
 */
const BOB = [
  { fh: 0.0165, seconds: 5.2, delay: 0 },
  { fh: 0.0129, seconds: 6.4, delay: -2.1 },
  { fh: 0.0153, seconds: 5.8, delay: -3.6 },
];
const PHONE_BOB_SCALE = 0.65;

export default function FourOhFour() {
  const phone = useIsPhone();
  /* The box the numbers are thrown around in. It is this element rather
     than <main> because useThrowable reads offsetLeft/offsetTop and needs
     its container to be the offsetParent. */
  const fieldRef = useRef<HTMLDivElement>(null);

  const glyphs = phone ? PHONE_GLYPHS : DESKTOP_GLYPHS;
  const arrow = phone ? PHONE_ARROW : DESKTOP_ARROW;
  const mark = phone ? PHONE_MARK : DESKTOP_MARK;
  const ar = phone ? PHONE_AR : DESKTOP_AR;
  const bobScale = phone ? PHONE_BOB_SCALE : 1;

  return (
    <main
      data-not-found
      style={{
        position: "relative",
        height: "100dvh",
        overflow: "hidden",
        /* The stage below measures itself against this box with container
           units, which is the one way to get the window's own width and
           height without `100vw` quietly including the scrollbar. */
        containerType: "size",
        /* BLACK WHATEVER THE THEME IS, written out rather than taken from
           --color-ink. Those tokens trade places in dark mode, and this
           page cannot follow them: the 4 on the left is white chalk, and on
           a white ground it would simply not be there. ForceDarkTheme makes
           the rest of the page agree — see the note there. */
        background: "#0d0d0d",
        color: "#ffffff",
      }}
    >
      <ForceDarkTheme />

      {/* The page IS the words "404, page not found" — but it says them in
          clay, felt and chalk, which a screen reader cannot see. */}
      <h1 className="sr-only">404 — page not found</h1>

      <div
        ref={fieldRef}
        style={
          {
            position: "absolute",
            inset: 0,
            /* THE STAGE: the largest rectangle of the reference's shape
               that fits the window, centred. Everything below is placed and
               sized against these four. */
            "--stage-w": `min(100cqw, calc(100cqh * ${ar.toFixed(5)}))`,
            "--stage-h": `calc(var(--stage-w) / ${ar.toFixed(5)})`,
            "--stage-x": "calc((100cqw - var(--stage-w)) / 2)",
            "--stage-y": "calc((100cqh - var(--stage-h)) / 2)",
          } as React.CSSProperties
        }
      >
        {glyphs.map((spec, i) => (
          <ThrowableGlyph
            key={spec.id}
            spec={spec}
            containerRef={fieldRef}
            tilt={phone}
            bob={`calc(var(--stage-h) * ${(BOB[i].fh * bobScale).toFixed(5)})`}
            bobSeconds={BOB[i].seconds}
            bobDelay={BOB[i].delay}
          />
        ))}

        {/* The arrow. Not throwable — it belongs to the © beside it, and a
            pointer left hanging in the air points at nothing. The nudge is
            on the outer box so it travels in PAGE space, towards the mark;
            the rotation is on the wrapper inside it so the two never
            multiply out in the wrong order. */}
        <div data-404-arrow style={stageBox(arrow, ART.arrow.w / ART.arrow.h)} aria-hidden>
          <div className="nc-404-arrow" style={{ position: "absolute", inset: 0 }}>
            <div style={{ position: "absolute", inset: 0, transform: `rotate(${ARROW_DEG}deg)` }}>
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
          style={{ ...stageBox(mark, 1), color: "#ffffff" }}
        >
          <CMark />
        </Link>
      </div>
    </main>
  );
}
