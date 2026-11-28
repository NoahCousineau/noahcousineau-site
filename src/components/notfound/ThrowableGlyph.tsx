"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useThrowable } from "@/lib/useThrowable";

/**
 * One piece of the 404's lockup: a numeral that bobs where it was placed
 * until somebody takes hold of it, and is a physics body from then on.
 *
 * 2026-11-27, Noah: "Have these letters slowly move up and down so they
 * feel floaty, but aren't moving too fast. Have it so the user can drag and
 * throw the numbers if they want to." And for a phone: "make it so that the
 * numbers don't wiggle around quite as much. Once a user clicks and throws
 * a number, they can have it move with the tilt of the phone."
 *
 * TWO THINGS OWN THIS ELEMENT, AND NEVER AT THE SAME TIME. `useThrowable`
 * writes the element's own transform every frame; the bob is a CSS
 * animation on an inner wrapper, which is the rule the rest of the site
 * follows for nudges (see ProjectFrameAnimation and ObjectFrames). The
 * physics stays asleep until the first grab — it has never been handed a
 * velocity, so gravity has no hold on it — which is what lets a numeral sit
 * in its authored place and bob there indefinitely.
 *
 * THE BOB STOPS AT THE FIRST TOUCH, and does not come back. From that
 * moment the transform belongs to the physics, and an inner wrapper still
 * sliding up and down would read as the numeral breathing while it lies on
 * the floor. It also keeps the grab honest: the physics starts a drag from
 * the element's LAYOUT position, so a bob left running would be an offset
 * the numeral never accounted for.
 *
 * AND SO DOES THE TILT (2026-11-27, second pass). Noah: "On the mobile 404,
 * I noticed that the 404 numbers drop immediately. I don't want this to
 * happen. I only want this on the 404 numbers to drop on mobile after a
 * user touches them." Turning a phone publishes a new direction for
 * gravity, and `useThrowable` wakes a sleeping body when that direction
 * moves — deliberately, because an object that has settled would otherwise
 * ignore the lean. Nothing has to be thrown for that to fire: carrying the
 * phone is enough, so the three numerals slid off their places on their
 * own before anyone had touched the screen. Tilt is now switched on by the
 * same touch that wakes the body.
 */

export type GlyphSpec = {
  id: string;
  src: string;
  /** Natural size of the TRIMMED artwork — so the element box is the ink. */
  w: number;
  h: number;
  alt: string;
  /** Height, as a share of the STAGE's height. See FourOhFour for the stage. */
  fh: number;
  /** Where its centre goes, as a share of the stage's width and height. */
  cx: number;
  cy: number;
};

/** The box a piece of the lockup occupies, in the stage's own terms. */
export function stageBox(
  p: { fh: number; cx: number; cy: number },
  aspect: number
): React.CSSProperties {
  const height = `calc(var(--stage-h) * ${p.fh})`;
  const width = `calc(${height} * ${aspect.toFixed(4)})`;
  return {
    position: "absolute",
    height,
    width,
    /* Centred on the reference's own centre. Written as a left/top offset
       rather than a translate, because the translate belongs to the
       physics. */
    left: `calc(var(--stage-x) + var(--stage-w) * ${p.cx} - ${width} / 2)`,
    top: `calc(var(--stage-y) + var(--stage-h) * ${p.cy} - ${height} / 2)`,
  };
}

export function ThrowableGlyph({
  spec,
  containerRef,
  tilt,
  /** How far the bob travels from the middle, as a CSS length. It is given
   *  in stage units so the float scales with the lockup rather than
   *  staying 14px while the numerals shrink. */
  bob,
  /** Seconds for one up-and-down, and where in that it starts. */
  bobSeconds,
  bobDelay,
}: {
  spec: GlyphSpec;
  containerRef: React.RefObject<HTMLElement | null>;
  tilt: boolean;
  bob: string;
  bobSeconds: number;
  bobDelay: number;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState(false);

  useThrowable({
    elementRef: elRef,
    containerRef,
    imageSrcs: [spec.src],
    enabled: true,
    draggable: true,
    /* Only once it has been picked up — see the note at the top. There is
       nothing to scroll on this page, so claiming the touch costs nothing
       here; on the home grid it was the whole reason `draggable` and `tilt`
       are separate switches. */
    tilt: tilt && touched,
  });

  return (
    <div
      ref={elRef}
      /* Named for qa/not-found.mjs, which has to find each numeral to
         check that it bobs, that it can be thrown, and that it stops. */
      data-404-glyph={spec.id}
      aria-hidden
      style={{
        ...stageBox(spec, spec.w / spec.h),
        touchAction: "none",
        cursor: "grab",
        WebkitUserSelect: "none",
        userSelect: "none",
        WebkitTouchCallout: "none",
      }}
      onPointerDown={() => setTouched(true)}
    >
      <div
        className={touched ? undefined : "nc-404-bob"}
        style={
          {
            position: "absolute",
            inset: 0,
            "--nc-bob": bob,
            animationDuration: `${bobSeconds}s`,
            animationDelay: `${bobDelay}s`,
          } as React.CSSProperties
        }
      >
        <Image
          src={spec.src}
          alt={spec.alt}
          fill
          /* The numerals are the page. Nothing else competes for the
             connection and there is nothing below the fold to wait for. */
          priority
          sizes="(max-width: 767px) 40vw, 25vw"
          draggable={false}
          className="object-contain pointer-events-none select-none"
        />
      </div>
    </div>
  );
}

export default ThrowableGlyph;
