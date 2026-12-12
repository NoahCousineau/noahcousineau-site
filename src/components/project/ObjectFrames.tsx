"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { seatFraction, type ProjectObject } from "@/lib/projectObjects";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { IMAGE_QUALITY } from "./ProjectGroup";
import {
  FINALES,
  FLOURISHES,
  STEP_MS,
  burnPattern,
  poseTransform,
  type Move,
} from "@/components/home/objectFlourishes";
import type { Ground } from "@/lib/useThrowable";
import { firstGroundedFrame, hullsFor } from "@/lib/frameGround";

/**
 * A project's own object, playing its frames, on the project's own page.
 *
 * 2026-11-27, Noah: "I want the little animations that we made, like the
 * apple being eaten or the heart growing, to be moved into the
 * corresponding project pages... They should replace the still versions."
 *
 * IT LOOPS, as it did in the home grid. Noah, having first seen it play
 * once and then wait for a click: "Instead of having these something the
 * user has to click on, let's make them repeat and loop how they did
 * before." So the cycle is the grid's: hold on frame 1, play through, rest
 * a good while on the finished object, rewind in quick steps, go again.
 *
 * IT HOLDS STILL WHILE IT IS BEING DRAGGED. "When someone clicks to drag,
 * pause the animation on the frame they are currently selecting and startup
 * the animation again when they release." The drop field reports the grab
 * through its `onHoldChange`; `paused` freezes the cursor wherever it got
 * to, and releasing carries on from the next step rather than restarting.
 *
 * AND IT NUDGES. "We're missing the little bits of extra motion that we
 * previously had... the sprouts apple should shake a bit when bitten just
 * like we had it previously." Those are the moves in objectFlourishes.ts,
 * reused here unchanged rather than rewritten: the apple shakes off a bite,
 * the heart hops, the sun turns and holds a last twist, the flame sways and
 * then keeps burning.
 *
 * WHY NOT ProjectFrameAnimation, which has all of this already: it owns a
 * full physics body through `useThrowable` so the object can be thrown
 * around a grid tile. Here the object is already a body in `useDropField`,
 * and mounting that one would put two systems on the same element's
 * transform, which the physics rewrites every frame. This plays frames.
 *
 * THE NUDGE GOES ON AN INNER WRAPPER, never on the element the physics
 * owns — the same rule ProjectFrameAnimation follows, for the same reason.
 *
 * ABOUT ITS OWN BASE. The home grid poses each object against the real
 * direction of gravity, because a thrown object can come to rest on its
 * side. `useDropField` publishes no such ground, so the poses here are
 * written in the object's OWN frame: it rocks about the bottom centre of
 * its artwork box. Inside a body the physics has already rotated, that is
 * the object's own down — right while it stands roughly upright, and off by
 * the body's lean when it does not. At two or three degrees of nudge that
 * is not a difference anyone can see, and it keeps `poseTransform` shared
 * rather than forked.
 */

/*
 * THE PEN MOVES AT ONE SPEED (2026-11-27), so a long stroke takes longer
 * than a short one and the strokes follow one another.
 *
 * The first pass gave every stroke the same 620ms reveal and then waited
 * out the object's `frameMs` before the next — measured on the built page,
 * strokes landed 1607ms apart and each took 620ms, so the pen drew for a
 * third of a second and then stopped dead for a second, six times. The
 * home grid never did that: it timed each stroke by its own length and
 * left only a pen-lift between. Same constants, same reason.
 *
 * QUICKLY (2026-12-12). Noah: "the house needs to be quickly sketched
 * around him." At 380px/s the six lines took 5.2 seconds with the lifts in,
 * which is a careful draughtsman, not a sketch. 900px/s is a hand moving:
 * for the measured strokes (392, 292, 261, 322, 346 and 59 canvas pixels)
 * that is 436, 324, 290, 358, 384 and 180ms, and the whole house arrives in
 * about 2.5 seconds including the lifts — fast enough to read as one
 * gesture, slow enough that you see each line go down in order.
 *
 * All four of these are read only when an object has `strokes`, and Valley
 * Strong is the only one that does, so this is its dial and nothing else's.
 */
const PEN_PX_PER_S = 900;
/** The smile is 59px; without a floor it would flash past in 65ms. */
const STROKE_MIN_MS = 180;
const STROKE_MAX_MS = 1200;
/** Between one stroke finishing and the next starting: the pen lifting. */
const PEN_LIFT_MS = 110;
/** Frame 1, whole, before the first change of each loop. */
const FIRST_HOLD_MS = 2600;
/** The finished object, before it goes round again. */
const LAST_HOLD_MS = 4200;
/** One step of the rewind. */
const REWIND_MS = 70;

/**
 * How far a frame's ink may sit above the body's own lowest point before it
 * counts as hanging in the air, as a fraction of the element's width.
 *
 * SET FROM THE MEASURED CURVE, not by eye. A mark that has just dropped
 * settles within about 20 degrees of upright — the flame came to rest at
 * -17.9 and at +1.3 on two loads — and across that range its opening frame
 * floats at most 10px, which is nothing. Past roughly 30 degrees the float
 * runs away: 18px at 30, 34px at 45, 233px upside down.
 *
 * 5.5% is about 13px on the flame's 237px box, which sits in the quiet part
 * of that curve. Tighter (2.5%, the first value tried) starts holding frames
 * back at 18 degrees and would have cost the small frames on an ordinary
 * page load — the very thing Noah asked for on 2026-11-28. Looser and a
 * thrown mark keeps a visible gap under it.
 *
 * It is deliberately not zero either: anti-aliasing, the rounding of the
 * published angle and the solver's own contact slack are each worth a pixel
 * or two, and zero would reject a frame that is in fact on the ground.
 */
const GROUNDED_TOLERANCE = 0.055;

/**
 * How far from upright a body has to be before the rule above applies at
 * all. Inside this band the frame the step asked for is the frame painted.
 *
 * Marks settle close to upright when they drop — measured over loads, the
 * flame at -1, 0, +1, +2, -13 and -17.9 degrees, the sun at +1, the apple
 * at -13, the ampersand at -5 — and across that band the opening frame
 * floats by single digits. 45 degrees leaves all of it alone and still
 * catches every pose that actually goes wrong: the flame on its tip at
 * -148, on its side at 90, upside down at 180.
 *
 * It exists because the rule without it reached into ordinary page loads.
 * The ampersand is the reason: it grows from its bottom-right corner, so
 * its opening frame is 0px off the ground at +20 degrees and 38px off at
 * -20, and holding it back at a lean that small cost most of its animation
 * on a plain load. qa:objects caught that, on a different page each run.
 */
const UPRIGHT_DEG = 45;
/** Between the object landing and its first cut. */
const ENTER_DELAY_MS = 250;
/**
 * The opening hold, on the first pass only.
 *
 * 2026-11-27, Noah: "let's make the icon animations start a little sooner
 * now." Measured on a production build, the first cut landed 13.7s after
 * the page began loading — and 3.5s of that was this component waiting
 * after the object had already come to rest: 900ms of ENTER_DELAY and then
 * the full 2600ms first hold. Shortening both takes that to 1.45s.
 *
 * Only the FIRST time round. `FIRST_HOLD_MS` is the loop's own rhythm —
 * the beat of the whole object standing there before it goes again — and
 * cutting that would speed up every cycle, which is not what was asked
 * for.
 */
const OPENING_HOLD_MS = 1200;

const stepped = (ms: number) => `steps(${Math.max(2, Math.round(ms / STEP_MS))}, end)`;

/**
 * A stroke's reveal disc, as a `clip-path: circle()`.
 *
 * `strokes` are measured in the ARTWORK's own canvas pixels (700 wide),
 * which are not the pixels this element is rendered at. Position is easy: a
 * percentage there resolves against the box's own width and height. A
 * percentage RADIUS does not; CSS resolves it against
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

/**
 * A stroke's reveal, as the pen actually moves: a straight edge square to
 * the stroke, travelling `len` canvas pixels from the stroke's start in the
 * direction `dir`. Everything ahead of the edge is clipped away, so the
 * line arrives end to end.
 *
 * 2026-11-27, Noah: "The valley strong icon still doesn't feel like it's
 * being drawn. Rather it looks like frames morphing into one another... we
 * had the icon look like each individual line around the house was being
 * drawn. Let's have it like this again." The disc below is why: growing a
 * circle out of one end of a 400-pixel floor opens the line in every
 * direction at once.
 *
 * Built in the ARTWORK's own pixels and converted per point, which is what
 * makes it exact: a percentage in `polygon()` resolves against the box's
 * width for x and its height for y, so a direction cannot be carried over
 * as an angle — but a point can, because the box always has the artwork's
 * aspect ratio. The quad is three canvas-widths deep on every side, so the
 * clip is a half-plane whatever the box is doing.
 */
function sweepFor(
  stroke: { x: number; y: number; r: number; dir?: number; len?: number },
  width: number,
  height: number,
  grown: number
) {
  if (stroke.dir === undefined || stroke.len === undefined)
    return discFor(stroke, width, height, grown);
  const th = (stroke.dir * Math.PI) / 180;
  const dx = Math.cos(th);
  const dy = Math.sin(th);
  const nx = -dy;
  const ny = dx;
  const BIG = Math.max(width, height) * 3;
  const ex = stroke.x + dx * stroke.len * grown;
  const ey = stroke.y + dy * stroke.len * grown;
  const quad: [number, number][] = [
    [ex + nx * BIG, ey + ny * BIG],
    [ex - nx * BIG, ey - ny * BIG],
    [ex - nx * BIG - dx * BIG, ey - ny * BIG - dy * BIG],
    [ex + nx * BIG - dx * BIG, ey + ny * BIG - dy * BIG],
  ];
  return `polygon(${quad
    .map(([px, py]) => `${((px / width) * 100).toFixed(2)}% ${((py / height) * 100).toFixed(2)}%`)
    .join(", ")})`;
}

/** How long the pen takes over the stroke that frame `i` adds. */
function strokeMs(strokes: ProjectObject["strokes"], i: number): number {
  const s = strokes?.[i];
  if (!s) return STROKE_MIN_MS;
  /* The distance the pen covers, which is `len` now that a stroke is swept
     rather than bloomed; `r` is what it was when the reveal was a disc. */
  const travel = s.len ?? s.r;
  return Math.min(STROKE_MAX_MS, Math.max(STROKE_MIN_MS, (travel / PEN_PX_PER_S) * 1000));
}

/** One step of the cycle: which frame to show, how long to hold it, and —
 *  for a drawn object — how long the pen takes to get there. */
type Step = { frame: number; hold: number; nudge: boolean; finale: boolean; draw: number };

function buildCycle(
  frameCount: number,
  frameMs: number,
  strokes: ProjectObject["strokes"],
  /** Index of the frame the cycle opens on and rewinds to — see `baseFrame`. */
  base = 0
): Step[] {
  const drawn = !!strokes;
  const steps: Step[] = [
    { frame: base, hold: FIRST_HOLD_MS, nudge: false, finale: false, draw: 0 },
  ];
  for (let i = base + 1; i < frameCount; i++) {
    const last = i === frameCount - 1;
    const draw = drawn ? strokeMs(strokes, i) : 0;
    steps.push({
      frame: i,
      /* A drawn frame holds for as long as its own stroke takes plus the
         pen lifting; everything else holds for the object's own pace. */
      hold: last ? LAST_HOLD_MS : drawn ? draw + PEN_LIFT_MS : frameMs,
      nudge: true,
      finale: last,
      draw,
    });
  }
  /* Backwards in quick whole steps — a rewind, like the grid's. It stops
     at the base frame, not at frame 0: rewinding past it would uncover the
     bare opening frame for a sixteenth of a second every loop, which is
     the thing `baseFrame` exists to keep off the screen. */
  for (let i = frameCount - 2; i >= base; i--)
    steps.push({ frame: i, hold: REWIND_MS, nudge: false, finale: false, draw: 0 });
  return steps;
}

export function ObjectFrames({
  object,
  /** Hold still on the current frame — the reader is dragging it. */
  paused = false,
  /** Nothing runs until this is true (the object has landed, the bar has
   *  arrived). Frame 1 shows in the meantime. */
  playing = true,
  openAt,
  onFrame,
  className = "",
  style,
}: {
  object: ProjectObject;
  paused?: boolean;
  playing?: boolean;
  /** Override where the loop opens, 1-based. The bar passes `barFrame`. */
  openAt?: number;
  /**
   * The frame now on screen, 0-based, whenever it changes and once on
   * mount. The header gives the physics body the outline of the frame it is
   * actually showing — see `setShape` in lib/useDropField. The bar passes
   * nothing: it has no physics and no floor.
   */
  onFrame?: (index: number) => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { frames, width, height, heroFrame, strokes, inkBottom } = object;
  const drawn = !!strokes;
  /* WHAT GETS PAINTED, which is not always what gets measured. `frames` are
     whole pictures and stay the source for the physics outline and the
     still mark; `layers`, where an object has them, are the ink each stage
     ADDS, so stacking them draws every line exactly once. Same length and
     same order, so every index, stroke and timing below is unchanged.
     See `layers` in projectObjects for why a drawn object needs them. */
  const painted = object.layers ?? frames;
  /** Where the cycle opens and rewinds to. See `baseFrame` in projectObjects. */
  const base = Math.min(
    Math.max((openAt ?? object.baseFrame ?? 1) - 1, 0),
    frames.length - 1
  );

  /* SEAT EVERY FRAME ON THE SAME LINE (2026-11-27). Noah: "the small flame
     should be on the bottom like the rest of the icons. As it animates and
     grows, there shouldn't be any blank empty space around it."
     `inkBottom` is where each frame's artwork actually ends down the shared
     canvas (measured — see projectObjects.ts), so shifting a frame by the
     difference from the finished frame's puts them all on one line. The
     element box does not change, so the physics body is untouched; only the
     picture inside it moves.

     Never for a drawn object: its frames stack, and the differences between
     their ink bottoms are new strokes lower down the drawing, not drift. */
  const seat = (i: number) => {
    const f = seatFraction(object, i);
    if (!f) return undefined;
    return `translateY(${(f * 100).toFixed(3)}%)`;
  };
  const frameMs = object.frameMs ?? 1600;
  const nudgeKind = drawn || object.flourish === "none" ? null : (object.flourish ?? "rock");
  const reduced = useReducedMotion();

  const [shown, setShown] = useState(base);
  /** How far the current frame has been drawn on, 0..1. Only for `strokes`. */
  const [reveal, setReveal] = useState(1);

  /* In a ref so the report below depends on the FRAME and not on the
     caller's inline function, which is new every render. */
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);
  useEffect(() => {
    onFrameRef.current?.(shown);
  }, [shown]);

  const rockRef = useRef<HTMLDivElement>(null);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const timer = useRef(0);
  const raf = useRef(0);
  const anims = useRef<Animation[]>([]);
  /** Where we are in the cycle. Survives a pause. */
  const cursor = useRef(0);
  /** Has the opening frame been held once? See OPENING_HOLD_MS. */
  const opened = useRef(false);
  const pausedRef = useRef(paused);
  const cycle = useRef<Step[]>(buildCycle(frames.length, frameMs, strokes, base));

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    cycle.current = buildCycle(frames.length, frameMs, strokes, base);
  }, [base, frames.length, frameMs, strokes]);

  const stopAnims = useCallback(() => {
    anims.current.forEach((a) => a.cancel());
    anims.current = [];
  }, []);

  /* The object's own ground: it rocks about the bottom centre of its box,
     with gravity straight down in its own frame. See the note at the top. */
  const groundOf = (el: HTMLElement): Ground => ({
    pivot: { x: el.offsetWidth / 2, y: el.offsetHeight / 2 },
    contact: { x: el.offsetWidth / 2, y: el.offsetHeight },
    downDeg: 90,
  });

  const runMove = useCallback((move: Move, hold: boolean, dir: number) => {
    const el = rockRef.current;
    if (!el || typeof el.animate !== "function") return;
    const w = el.offsetWidth;
    if (!w) return;
    const g = groundOf(el);
    el.style.transformOrigin = `${g.contact.x}px ${g.contact.y}px`;
    anims.current.push(
      el.animate(
        move.poses.map((p) => ({
          transform: poseTransform(p, g, w, dir),
          offset: p.offset ?? null,
          easing: "ease-in-out",
        })),
        { duration: move.ms, easing: stepped(move.ms), fill: hold ? "forwards" : "none" }
      )
    );
  }, []);

  /* The finished flame, kept alive: a stepped boil on the wrapper plus
     flares that swap the previous photograph in for a step or two. Both on
     one timing so they stay in step, repeating until the rewind. */
  const burn = useCallback(() => {
    const el = rockRef.current;
    const top = imgRefs.current[frames.length - 1];
    const under = imgRefs.current[frames.length - 2];
    if (!el || !top || typeof el.animate !== "function") return;
    const w = el.offsetWidth;
    if (!w) return;
    const g = groundOf(el);
    const { poses, flares } = burnPattern();
    const n = poses.length - 1;
    const timing = { duration: n * STEP_MS, iterations: Infinity, easing: `steps(${n}, end)` };
    el.style.transformOrigin = `${g.contact.x}px ${g.contact.y}px`;
    anims.current.push(
      el.animate(poses.map((p) => ({ transform: poseTransform(p, g, w, 1) })), timing),
      top.animate(flares.map((f) => ({ opacity: f ? 0 : 1 })), timing),
      ...(under ? [under.animate(flares.map((f) => ({ opacity: f ? 1 : 0 })), timing)] : [])
    );
  }, [frames.length]);

  /* The cycle, one step at a time. A self-rescheduling timer rather than a
     list booked up front, so a pause simply stops booking the next one.

     It books the next step through a ref rather than naming itself: a
     useCallback cannot reference the const it is being assigned to, and
     reaching for it anyway is a use-before-declaration that lint rejects
     and that would capture a stale closure the first time the deps
     changed. */
  /* NEVER PAINT A FRAME THAT HAS NOTHING UNDER IT (2026-11-28). Noah:
     "Still some floating issues with the cultural olympiad flame icon."

     The body is built from the FINISHED frame and never changes, so it
     settles on whatever part of the finished shape is lowest. Upright that
     part is the base, which every frame shares — the flame measured 0px of
     float on a freshly loaded page. Thrown, it can settle on a part the
     early frames do not have: at -148deg the flame balanced on its tip, and
     the loop painted frame 1, the flame's BASE, 440px up in the air. Over
     all 360 rest angles the opening frame hangs more than 20px clear at 79%
     of them, worst case 233px.

     So the step still decides WHEN to change frame; this decides whether
     the frame it asked for is one the body could actually be resting on,
     and holds at the first one that is. Upright that is frame 1 and nothing
     changes, which is what keeps "the header plays every frame, however
     small" true for the page as it loads. See lib/frameGround for why the
     frames are not simply re-seated onto the contact instead.

     NOT FOR A DRAWN OBJECT. Valley Strong's frames are strokes of one
     drawing, uncovered by `reveal` in step with `step.frame`; showing a
     different frame than the one being drawn would tear the two apart. It
     floats by the same mechanism and is not fixed here. */
  const hulls = drawn ? undefined : hullsFor(frames[0]);
  const heroIndex = heroFrame - 1;
  const seatDy = useCallback(
    (i: number) =>
      drawn || !inkBottom ? 0 : (inkBottom[heroIndex] ?? 0) - (inkBottom[i] ?? 0),
    [drawn, inkBottom, heroIndex]
  );
  const grounded = useCallback(
    (frame: number) => {
      const el = rockRef.current;
      if (!el || !hulls) return frame;
      /* Published by useDropField on the body it owns; it INHERITS down to
         here. Absent in the sticky bar, which has no physics and no floor,
         so the bar keeps playing every frame. */
      const raw = getComputedStyle(el).getPropertyValue("--nc-body-rot");
      const rot = parseFloat(raw);
      if (!Number.isFinite(rot)) return frame;
      return Math.max(
        frame,
        firstGroundedFrame(
          hulls,
          heroIndex,
          rot,
          seatDy,
          GROUNDED_TOLERANCE * width,
          UPRIGHT_DEG
        )
      );
    },
    [hulls, heroIndex, seatDy, width]
  );

  const advanceRef = useRef<() => void>(() => {});
  const advance = useCallback(() => {
    if (pausedRef.current) return;
    const steps = cycle.current;
    const step = steps[cursor.current % steps.length];
    setShown(grounded(step.frame));

    stopAnims();
    if (drawn && step.nudge && strokes?.[step.frame]) {
      /* Uncover this stroke rather than cutting to it. */
      setReveal(0);
      const start = performance.now();
      const over = step.draw || STROKE_MIN_MS;
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / over);
        setReveal(p);
        if (p < 1 && !pausedRef.current) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    } else {
      setReveal(1);
      if (step.nudge && nudgeKind) {
        const finale = step.finale ? FINALES[nudgeKind] : undefined;
        if (finale === "burn") {
          runMove(FLOURISHES[nudgeKind], false, 1);
          burn();
        } else if (finale) {
          runMove(finale, true, 1);
        } else {
          /* Mirrored on alternate frames so it is not the same twitch every
             time — the grid's own trick. */
          runMove(FLOURISHES[nudgeKind], false, step.frame % 2 ? -1 : 1);
        }
      }
    }

    /* The opening frame is held briefly the first time and for the full
       beat on every pass after it — see OPENING_HOLD_MS. */
    let hold = step.hold;
    if (cursor.current % steps.length === 0) {
      if (!opened.current) hold = OPENING_HOLD_MS;
      opened.current = true;
    }

    cursor.current = (cursor.current + 1) % steps.length;
    timer.current = window.setTimeout(() => advanceRef.current(), hold);
  }, [burn, drawn, grounded, nudgeKind, runMove, stopAnims, strokes]);

  useEffect(() => {
    advanceRef.current = advance;
  }, [advance]);

  const halt = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, []);

  /* Start, stop, resume.
     - Reduced motion: stand on the finished frame, never animate.
     - Paused: leave the frame where it is and pause the nudges too, so the
       object freezes rather than drifting on under the reader's hand.
     - Otherwise: run the cycle from wherever the cursor got to.
     Kicked off from a timer so the first frame is not written to state
     synchronously inside the effect (react-hooks, cascading renders). */
  useEffect(() => {
    if (reduced) {
      halt();
      stopAnims();
      const id = window.setTimeout(() => {
        setShown(heroFrame - 1);
        setReveal(1);
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (!playing) return;
    if (paused) {
      halt();
      anims.current.forEach((a) => a.pause());
      return;
    }
    anims.current.forEach((a) => a.play());
    const id = window.setTimeout(advance, cursor.current === 0 ? ENTER_DELAY_MS : 0);
    return () => {
      window.clearTimeout(id);
      halt();
    };
  }, [advance, halt, heroFrame, paused, playing, reduced, stopAnims]);

  useEffect(
    () => () => {
      halt();
      stopAnims();
    },
    [halt, stopAnims]
  );

  return (
    <div
      className={`relative ${className}`}
      style={{ aspectRatio: `${width}/${height}`, ...style }}
      aria-hidden
    >
      {/* The nudge lives here, inside whatever the physics is doing to the
          element above. */}
      <div ref={rockRef} className="absolute inset-0">
        {painted.map((src, i) => (
          <Image
            key={src}
            ref={(el) => {
              imgRefs.current[i] = el;
            }}
            src={src}
            alt=""
            fill
            /* THE MARK IS HALF A PHONE WIDE (2026-12-11). This said a flat
               `30vw`, which is the desktop figure: measured across the six
               pages at 390, the header marks paint at 16.5 to 43.7vw, so
               the widest of them were asking the optimiser for a 256px
               picture and painting 340 device pixels of it. 48vw covers the
               largest tier (SIZE_TIERS_OF_KIND_MAX tops out at the kind's
               cap) with air, and still lands on the 384 candidate at 2x
               rather than jumping to 640. 26vw on a desktop is the same
               measurement from the other end — the marks reach 24.9vw at
               1512, and 30vw was buying the 1080 candidate where 828 is
               already sharp. */
            sizes="(max-width: 767px) 48vw, 26vw"
            quality={IMAGE_QUALITY}
            draggable={false}
            className="object-contain pointer-events-none select-none"
            style={{
              /* A DRAWN object stacks: every frame so far stays on screen
                 and the newest is uncovered through its growing disc, so
                 the line appears to be drawn onto the picture already
                 there. Everything else CUTS: exactly one frame is visible.
                 Stacking those would ruin the one set that shrinks — the
                 whole apple of frame 1 would show around the edges of the
                 eaten one and it would never read as bitten. */
              opacity: (drawn ? i <= shown : i === shown) ? 1 : 0,
              transform: seat(i),
              clipPath:
                drawn && i === shown && reveal < 1 && strokes?.[i]
                  ? sweepFor(strokes[i]!, width, height, reveal)
                  : undefined,
            }}
            /* The pictures that are on screen before anything animates:
               the one the cycle opens on, every one stacked under it, and
               the finished drawing the object rests on.

               A DRAWN object wants all of them. Its layers do not replace
               one another, they accumulate — so one arriving late is a
               line of the house popping in rather than being drawn, which
               is the thing this whole mechanism is for. They are cheap
               enough to ask for outright: all seven of Valley Strong's are
               33KB together, against 214KB for the seven full frames. */
            priority={drawn || i <= base || i === heroFrame - 1}
          />
        ))}
      </div>
    </div>
  );
}
