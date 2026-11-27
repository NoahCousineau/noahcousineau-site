"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { ProjectObject } from "@/lib/projectObjects";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { IMAGE_QUALITY } from "./ProjectGroup";

/**
 * A project's own object, playing its frames, on the project's own page.
 *
 * 2026-11-27, Noah: "I want the little animations that we made, like the
 * apple being eaten or the heart growing, to be moved into the
 * corresponding project pages... They should replace the still versions."
 * And on how it should behave: "have it play when landing, then have it
 * loop again if the user clicks on it."
 *
 * WHY NOT ProjectFrameAnimation. That component owns a full physics body
 * through `useThrowable` so the object can be thrown around its grid tile.
 * Both places this one is used already have their own arrangement — the
 * header's object is a body in `useDropField`, and the bar's symbol does
 * not move at all — so mounting that one would put two systems on the same
 * element's transform, and the physics rewrites it every frame. This plays
 * frames and nothing else.
 *
 * WHERE IT COMES TO REST is `heroFrame`, which already means "the frame
 * where the object is finished rather than mid-draw". For five of the six
 * objects that is the last frame, so the run simply ends there. Sprouts is
 * the one set that SHRINKS — the apple is eaten from whole (frame 1) down
 * to a core — so its `heroFrame` is 1 and the run ends by snapping back to
 * the whole apple, which is the stop-motion reset the home grid does too,
 * and leaves the page's mark looking like an apple rather than a core.
 *
 * DRAWN, NOT STAGED, where the artwork is a line. Valley Strong's house is
 * built stroke by stroke and Noah rejected it appearing in stages, so each
 * new frame of an object with `strokes` is uncovered through a disc growing
 * from the point that stroke starts — the same measured reveal the home
 * grid uses (tools/project-animations/stroke_reveals.py), done here with a
 * plain `clip-path: circle()` since there is no throw to work around.
 *
 * EVERY FRAME IS IN THE DOM AT ONCE, stacked and all but one transparent,
 * for the reason the grid does it: a frame that is fetched when it is due
 * arrives late, and an animation that stalls reads as broken.
 */

/** A frame of a `strokes` object is drawn on over this long, at most. */
const STROKE_MS = 620;

/**
 * A stroke's reveal disc, as a `clip-path: circle()`.
 *
 * `strokes` are measured in the ARTWORK's own canvas pixels (700 wide),
 * which are not the pixels this element is rendered at — the header draws
 * the object at whatever fraction of the arena its spec asks for. Position
 * is easy: a percentage there resolves against the box's own width and
 * height. A percentage RADIUS does not; CSS resolves it against
 * `sqrt(w² + h²) / sqrt(2)`. Since the box always has the artwork's own
 * aspect ratio, that factor is a constant of the artwork and the radius can
 * be converted here, once, with no measuring at runtime.
 */
function discFor(
  stroke: { x: number; y: number; r: number },
  width: number,
  height: number,
  grown: number
) {
  const aspect = width / height;
  const pctPerCanvasPx = (100 / width) * (Math.SQRT2 / Math.sqrt(1 + 1 / (aspect * aspect)));
  return `circle(${(stroke.r * grown * pctPerCanvasPx).toFixed(2)}% at ${(
    (stroke.x / width) *
    100
  ).toFixed(2)}% ${((stroke.y / height) * 100).toFixed(2)}%)`;
}

export function ObjectFrames({
  object,
  /** Changes to this value play the sequence. Starts unplayed at 0. */
  playToken,
  className = "",
  style,
  /** Replay when pressed. */
  interactive = true,
  /**
   * Announce it to assistive tech and put it in the tab order.
   *
   * Separate from `interactive` because of where this gets mounted. The
   * header's drop field is decorative and every body in it sits inside an
   * `aria-hidden` wrapper; a focusable `role="button"` in there would be
   * reachable by keyboard yet invisible to a screen reader, which is worse
   * than not being focusable at all. A mouse can still replay it.
   */
  focusable = true,
  label = "Play this project's animation again",
}: {
  object: ProjectObject;
  playToken: number;
  className?: string;
  style?: React.CSSProperties;
  interactive?: boolean;
  focusable?: boolean;
  label?: string;
}) {
  const { frames, width, height, heroFrame, strokes } = object;
  const drawn = !!strokes;
  const frameMs = object.frameMs ?? 420;
  const reduced = useReducedMotion();

  /** Index of the frame on show. */
  const [shown, setShown] = useState(0);
  /** How far the current frame has been drawn on, 0..1. Only for `strokes`. */
  const [reveal, setReveal] = useState(1);
  const timers = useRef<number[]>([]);
  const raf = useRef(0);

  const clear = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, []);

  const play = useCallback(() => {
    clear();
    /* Reduced motion keeps the object but not the performance: it stands
       on its finished frame, whole, and never animates itself there. */
    if (reduced) {
      setShown(heroFrame - 1);
      setReveal(1);
      return;
    }
    setShown(0);
    setReveal(1);

    let t = 0;
    for (let i = 1; i < frames.length; i++) {
      t += frameMs;
      timers.current.push(
        window.setTimeout(() => {
          setShown(i);
          if (!drawn) return;
          /* Grow the disc over this frame's own stroke rather than cutting
             to it. */
          setReveal(0);
          const start = performance.now();
          const tick = (now: number) => {
            const p = Math.min(1, (now - start) / STROKE_MS);
            setReveal(p);
            if (p < 1) raf.current = requestAnimationFrame(tick);
          };
          raf.current = requestAnimationFrame(tick);
        }, t)
      );
    }
    /* Settle on the finished frame. A no-op for the five objects that grow
       into their last frame; the rewind to a whole apple for Sprouts. */
    if (heroFrame - 1 !== frames.length - 1) {
      t += frameMs;
      timers.current.push(
        window.setTimeout(() => {
          setShown(heroFrame - 1);
          setReveal(1);
        }, t)
      );
    }
  }, [clear, drawn, frameMs, frames.length, heroFrame, reduced]);

  /* `playToken` of 0 means nothing has asked yet — the object sits on its
     first frame while it is still falling.

     Started from a timer rather than called straight from the effect:
     `play` writes state on its first line to reset to frame 1, and setting
     state synchronously inside an effect is what this project's lint config
     rejects (react-hooks, cascading renders). The run is timer-driven from
     its second frame onwards regardless, so starting it on one costs
     nothing and the reset lands in its own commit. */
  useEffect(() => {
    if (playToken <= 0) return;
    const id = window.setTimeout(play, 0);
    return () => window.clearTimeout(id);
  }, [playToken, play]);

  useEffect(() => clear, [clear]);

  /* A press replays it, but this element is also the thing being dragged
     around the header. A drag ends in a click too, so the press is only a
     press if the pointer barely moved. */
  const down = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    down.current = { x: e.clientX, y: e.clientY };
  };
  const onClick = (e: React.MouseEvent) => {
    if (!interactive) return;
    const from = down.current;
    down.current = null;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
    e.preventDefault();
    e.stopPropagation();
    play();
  };

  const pressProps = interactive ? { onPointerDown, onClick } : {};
  const a11yProps =
    interactive && focusable
      ? {
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              play();
            }
          },
          role: "button" as const,
          tabIndex: 0,
          "aria-label": label,
        }
      : { "aria-hidden": true as const };

  return (
    <div
      className={`relative ${className}`}
      style={{ aspectRatio: `${width}/${height}`, ...style }}
      {...pressProps}
      {...a11yProps}
    >
      {frames.map((src, i) => (
        <Image
          key={src}
          src={src}
          alt=""
          fill
          sizes="30vw"
          quality={IMAGE_QUALITY}
          draggable={false}
          className="object-contain pointer-events-none select-none"
          style={{
            /* A DRAWN object stacks: every frame so far stays on screen and
               the newest is uncovered through its growing disc, so the line
               appears to be drawn onto the picture already there.
               Everything else CUTS: exactly one frame is visible. Stacking
               those would ruin the one set that shrinks — the whole apple
               of frame 1 would show around the edges of the eaten one and
               it would never read as bitten. */
            opacity: (drawn ? i <= shown : i === shown) ? 1 : 0,
            clipPath:
              drawn && i === shown && reveal < 1 && strokes?.[i]
                ? discFor(strokes[i]!, width, height, reveal)
                : undefined,
          }}
          priority={i === 0 || i === heroFrame - 1}
        />
      ))}
    </div>
  );
}
