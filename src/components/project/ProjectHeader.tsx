"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ObjectFrames } from "./ObjectFrames";
import Image from "next/image";
import { ProjectIdBox, type Credit } from "./ProjectIdBox";
import { PROJECT_OBJECTS, seatFraction } from "@/lib/projectObjects";
import { HEADER_ICONS, type HeaderIcon } from "@/lib/headerIcons";
import { useDropField, type DropSpec } from "@/lib/useDropField";
import {
  isPageReady,
  pageReadyServerSnapshot,
  subscribePageReady,
} from "@/lib/pageReady";
import {
  HEADER_HEIGHT_CSS,
  HEADER_RULE_PCT,
  HEADER_RULE_UNITS,
  HEADER_INSET_UNITS,
} from "./headerLayout";
import { useIsPhone } from "@/lib/useIsPhone";

/*
 * PROJECT PAGE HEADER (2026-08-22, icons round 2026-08-23).
 *
 * Noah: "I want the background images at the top of the pages gone. These
 * will be empty space. There will then be a line that spans the entire width
 * of the browser... A few seconds after the page loads, several graphics
 * will fall from above... The objects will drop with real physics and will
 * be able to be moved around."
 *
 * THE RULE IS THE FLOOR. The falling objects are confined to an arena that
 * ends exactly at the rule's top edge, rather than to the section with the
 * floor pushed up by some offset. That is why they come to rest ON the line
 * with nothing hanging through it: the physics has no idea the line exists,
 * it just has a box, and the box stops where the ink starts.
 *
 * THE ICONS ARE REAL NOW. "These pngs are meant to replace the placeholder
 * circles that are in the project header areas... By the end of this, there
 * should no longer be any placeholder circles." Each project's own set —
 * pencil / clay / paper drawings, HEADER_ICONS in lib/headerIcons.ts — falls
 * in alongside its hero object (the same click-to-play mark used on the home
 * grid, see PROJECT_OBJECTS), which is always the largest and always the
 * last one released, arriving after the others have mostly settled.
 */

/** How long the page sits still before the first object is let go, measured
 *  from the moment the loading overlay lifts (see `revealed` below) rather
 *  than from mount. 2400 -> 1600 with that change: the original figure was
 *  chosen back when mount and reveal were the same instant, and re-anchoring
 *  it to the reveal would otherwise stack a full 2.4s of empty header on top
 *  of however long the loader took. Still a clear beat of stillness first —
 *  Noah's original brief was "a few seconds after the page loads, several
 *  graphics will fall from above" — just not a dead stare. */
const DROP_DELAY_MS = 1600;
/** Gap between one object being released and the next. */
const DROP_STAGGER_MS = 130;
/** How long after the FIRST object settles the mark will wait for the rest
 *  of the pile before starting anyway. See `onRest`. */
const SETTLE_GRACE_MS = 9000;
/**
 * How long the mark gets to itself before the first shape is let go.
 *
 * "Released first" has to mean LANDED first, or it buys nothing: the
 * shapes used to start 130ms behind it, which is less than the fall takes,
 * so one could arrive while the mark was still bouncing and the mark would
 * come to rest on top of it. Measured across six pages, four loads each,
 * the opening frame's ink sits 2px above the rule — the sampling floor —
 * everywhere except Valley Strong's 20px, which is `baseFrame` and by
 * design. The failures were the outliers: 41px up on /more-work, with
 * nothing but a clay shape under it.
 */
const MARK_HEAD_START_MS = 800;

/* The hero icon's rendered width, relative to what the same object is drawn
 * at in a home-grid tile. 0.637 -> 0.72 (2026-08-23, per Noah: "have these
 * slightly larger than they currently are as well" — this is also the size
 * every other icon on the page is measured against, since it "should always
 * be the largest icon"). */
const ICON_SCALE = 0.72;
/* 2026-08-25, phones: "Double the size of all the icons respectively." One
 * multiplier on the scale every icon is already measured against, so the
 * hero icon stays the largest and the relative sizes are untouched. */
/* 2 -> 4, 2026-08-25: "Please increase all icon sizes by 2x respectively" —
 * a second doubling on top of the first. One multiplier on the scale every
 * icon is measured against, so the hero icon stays the largest and the
 * relative sizes are untouched. */
/* 4 -> 8, 2026-08-25: "On the project grid pages, please also make sure we
 * double the size of all the header icons." Read as phones, since it arrives
 * in the middle of a run of mobile notes and immediately after "for the
 * mobile project pages" — the desktop header has not been called too small.
 * Same single multiplier as the two doublings before it. */
/*
 * 2026-08-29: "on the mobile project pages, let's increase the size of the
 * header icon by 1.75x respectively."
 *
 * NOT 8 x 1.75, and the reason matters. This constant had never been applied
 * — see the note on getSnapshot below — so the 2, then 4, then 8 it has held
 * were all dead, and every phone icon has been rendering at its DESKTOP size
 * the whole time. There is no "current 8x" to multiply.
 *
 * So the multiplier is read against what Noah is actually looking at, which
 * is the desktop size: 1.75 makes the phone hero 1.75x the fraction of the
 * screen it occupies today. Measured, the hero goes from 32.0% of the arena
 * (125px on a 390px screen) to 56.0% (218px).
 */
const PHONE_ICON_SCALE = 1.75;
/* ...and "Move the title down as to not conflict with the 'C' logo." The
 * mark is fixed near the top-left; the header's own inset is 40 units, which
 * on a 390px screen is 8px and puts the title straight under it.
 *
 * 300 -> 345, 2026-08-25, because the C moved (--chrome-drop in globals.css,
 * "move the 'c' and toggle down by a small amount"). The mark now has to
 * thread between two things: the section-title rule, which sits at y27-28.6
 * whenever a section header is stuck to the top, and this title. Measured on
 * a 390px screen at the drop that clears the rule, the C's ring ended at
 * 63.3 against a title starting at 65 — 1.7px, which is a collision with a
 * rounding error in it. 45 units is 9.1px there, and puts the title at 74.1
 * so the mark has ~5px above it and ~11px below. */
const PHONE_TITLE_TOP_UNITS = 345;

/** Where the project's own icon comes down. */
const ICON_X = 0.807;

/** Stable reference for the "no icon set" fallback — `?? []` would hand
 *  every hook keyed off `icons` a brand-new array each render otherwise. */
const NO_ICONS: HeaderIcon[] = [];

/* Per-kind size ceiling, as a fraction of the HERO'S OWN SIZE — not of the
 * arena. 2026-08-23, Noah, after the first pass ran every icon off one flat
 * arena-width tier list regardless of kind or aspect: "the clay icons can
 * get up to 75% the size of the hero icon. The paper icons can get up to
 * 50%... the pencil icons can get up to 30%."
 *
 * Applied to WIDTH AND HEIGHT INDEPENDENTLY (see buildSpecs): the fraction
 * caps how much of the hero's width an icon may span AND how much of its
 * height, which is the only reading under which "smaller than the hero"
 * holds for two shapes of different proportions. Sizing by a single
 * dimension is what the first two attempts did, and both let a
 * differently-proportioned icon out-measure the hero on the other axis —
 * first by rendered width (more-work's 146x581 exclamation mark, nearly
 * 1:4, filled the header's height off an ordinary width allowance), then by
 * larger-dimension footprint (a tall clay piece out-topping Valley Strong's
 * wide hero). */
const KIND_MAX_FRACTION_OF_HERO: Record<HeaderIcon["kind"], number> = {
  clay: 0.75,
  paper: 0.5,
  /* 0.3 -> 0.4, 2026-08-29: "for all sizes, let's make the pencil header
   * icons a little larger." Only the pencil ceiling moves; clay and paper
   * keep the fractions Noah set, so the kinds still read in the order he
   * asked for (clay biggest, then paper, then pencil). */
  pencil: 0.4,
};

/* Three tiers per kind, each a fraction of THAT KIND'S OWN ceiling above —
 * "have them alternate in size" needs more than one value to alternate
 * between, and every tier still tops out at the kind's cap (the last tier is
 * exactly 1.0x the ceiling) rather than a fixed arena-width number that
 * could land above or below it depending on the hero's own footprint. */
const SIZE_TIERS_OF_KIND_MAX = [0.55, 0.75, 1.0];

/* Loosely spread starting x's across the arena — these are DROP positions,
 * not final resting places, so they only need to be a reasonable starting
 * spread rather than a precise layout. `jitter` is 0 for the deterministic
 * SSR/first-paint pass (see buildSpecs) and Math.random()-driven once the
 * client re-rolls after mount.
 *
 * IT STILL CLEARS THE HERO'S CORNER, and that is a deliberate no (tried
 * 2026-11-28, reverted the same day). With the mark now arriving first and
 * at its OPENING size — the flame's is a 40px sliver — the cleared corner
 * right of ICON_X is a hole beside a very small object, and widening this
 * to 0.96 does close some of it: on /cultural-olympiad-poster the mark's
 * median gap went from 56px to 33px over six loads. But the same nine
 * shapes then cover more width, so the whole pile loosens — that page went
 * from overlapping itself by a median of 21px to a median GAP of 4px, and
 * the shot of it had 300px of white in the middle. Trading a hole beside
 * the mark for holes all along the rule is not the fix Noah asked for. The
 * flame's remaining gap is his call, not a tuning job. */
function spreadX(n: number, jitter: () => number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const base = (i + 0.5) / n; // even slots across 0..1
    const j = (jitter() - 0.5) * (1 / n) * 0.8;
    out.push(Math.min(0.94, Math.max(0.02, base * 0.86 + j)));
  }
  return out;
}

/**
 * Builds the drop specs. `randomize=false` is deterministic (every icon at
 * the MIDDLE size tier, zero spread jitter) and must produce byte-identical
 * output on the server and on the client's first render — this is what
 * SSR's HTML and React's pre-hydration client render both use, so hydration
 * has nothing to diff. `randomize=true` is the real thing, called from a
 * `useEffect` (client-only, after hydration has already reconciled), which
 * is what actually satisfies "every time the site loads, the header icons
 * should be a different size."
 *
 * Getting this wrong doesn't crash anything — the physics still runs — but
 * it does print "A tree hydrated but some attributes of the server rendered
 * HTML didn't match" to the console on every single page load, because
 * calling Math.random() straight inside a useMemo (the first version of
 * this) runs during BOTH the server's render and the client's pre-hydration
 * render, and there is no reason those two calls return the same number.
 */
function buildSpecs(
  icons: HeaderIcon[],
  iconSrc: string | undefined,
  iconWidth: number,
  /* `style` is read for the hero's invert-on-dark — see the note where the
     hero spec is pushed below. */
  object: { width: number; height: number; style?: string } | undefined,
  randomize: boolean,
  /** Seating for the hero's own outline — see `iconPivotDy` below. */
  iconPivotDy = 0,
  /** The finished frame, which the sides and the mass measure. */
  iconGrownSrc?: string
): DropSpec[] {
  const rand = randomize ? Math.random : () => 0.5;
  const xs = spreadX(icons.length, rand);
  const midTierIdx = Math.floor(SIZE_TIERS_OF_KIND_MAX.length / 2);

  /* The hero's own width and height, both in "fraction of the arena's WIDTH"
   * units so everything below compares like with like. `iconWidth` is
   * already a width-fraction; the height is that over the hero's aspect. */
  const heroAspect = object ? object.width / object.height : 1;
  const heroW = iconWidth;
  const heroH = iconWidth / (heroAspect || 1);

  /* THE MARK GOES FIRST NOW (2026-11-28). It used to be released last, after
     the anonymous shapes had settled, and that is what made the hole Noah
     kept seeing: a body arriving on a finished pile has to shove its way in,
     so the mark reserved room for its FINISHED size and then painted its
     opening frame — a 78px dot — in the middle of it.

     Dropped first it lands on an empty floor, which also means it lands ON
     THE RULE rather than perched on whatever happened to be under it (a
     small outline does not bridge a gap the way a big one does — measured:
     with the outline following the picture and the mark still arriving last,
     the sun came to rest on top of the flower, 90px clear of the rule). The
     shapes then fall around whatever size it is showing and pack against it.

     The mark is still the LAST entry in the list — `heroIndex`, `onRest` and
     the hero's own rendering all key off that — only its release time
     changes. */
  const list: DropSpec[] = icons.map((icon, i) => {
    const aspect = icon.width / icon.height;
    const tier = randomize
      ? SIZE_TIERS_OF_KIND_MAX[Math.floor(rand() * SIZE_TIERS_OF_KIND_MAX.length)]
      : SIZE_TIERS_OF_KIND_MAX[midTierIdx];
    const kindMax = KIND_MAX_FRACTION_OF_HERO[icon.kind];

    /* CAPPED ON BOTH AXES, not on the larger dimension (2026-08-23, Noah:
     * "I still noticed that sometimes clay icons get as large or tall as the
     * hero icons. Please make sure this doesn't occur.")
     *
     * The previous version compared each icon's LARGER dimension against the
     * hero's larger dimension, and that is genuinely not the same as being
     * smaller than the hero. Valley Strong's hero is wide — 0.320 of the
     * arena across, but only 0.227 tall. A clay icon allowed 75% of the
     * hero's larger dimension gets a footprint of 0.240; if that icon is a
     * TALL one, 0.240 is its HEIGHT, which overtops the hero's own 0.227.
     * Exactly the "as tall as the hero" Noah saw, and only on the tall clay
     * pieces, which is why it looked intermittent.
     *
     * Capping width and height separately makes the rule mean what it says:
     * no icon exceeds `kindMax` of the hero in EITHER direction, whatever
     * the two aspect ratios happen to be. */
    const widthCap = Math.min(kindMax * heroW, kindMax * heroH * aspect);
    const width = widthCap * tier;
    return {
      x: xs[i],
      width,
      delay: MARK_HEAD_START_MS + i * DROP_STAGGER_MS,
      src: icon.src,
      aspect,
      invertOnDark: icon.kind === "pencil",
      /* LINE ART GOES BEHIND THE MARK (2026-12-11). Noah: "I noticed some
         issues with drawings overlapping with the project icon
         animations, let's look into that."

         The pile packs around the mark's OPENING frame and the mark then
         grows into its neighbours, which is a deliberate trade and the
         only alternative to the hole Noah reported three times — see "The
         pile packs around the mark it can see" in CLAUDE.md. It cannot be
         had both ways while the pile is static. What CAN be chosen is who
         is on top, and the answer is not the same for every neighbour:

           a clay or paper cut-out in front of the mark reads as collage.
           It is opaque, so the mark simply continues out the other side,
           and the note on `behind` below is right about it.

           a PENCIL drawing in front of the mark does not. It is line art
           on nothing, so its strokes cut across the mark while the mark
           shows through the gaps between them — the reader sees a mark
           with scratches on it rather than an object behind another one.
           Measured on /more-work, where the drawn laptop and paint bucket
           sit across the ampersand's lower loop, and on /socal-earth,
           where the drawn flower and the bird cross the sun.

         So there are three layers rather than two: drawings at the back,
         the mark in the middle, clay and paper in front. The cost is that
         a drawing can no longer stand in front of a clay shape either,
         which is the price of a single z-order — and in the six piles it
         reads as line art set behind the solids, which is where line art
         in a collage usually is. */
      layer: icon.kind === "pencil" ? 0 : 2,
    };
  });
  if (iconSrc) {
    list.push({
      x: ICON_X,
      width: iconWidth,
      delay: 0,
      src: iconSrc,
      pivotDy: iconPivotDy,
      grownSrc: iconGrownSrc,
      /* IT SHUFFLES UP TO THE PILE once everything has stopped. The mark is
         dropped on a fixed x while the shapes are spread at random, so how
         much daylight it ends up with either side is luck — and the unlucky
         loads are the ones Noah keeps being shown. See `tuck` in
         lib/useDropField for why this waits for the pile to settle rather
         than aiming the drop, and for how far it is allowed to move. */
      tuck: true,
      /* THE MARK IS BEHIND THE SHAPES (2026-11-28). It was the last element
         in the list, so it painted over everything, and once the pile was
         allowed to pack against the mark's opening frame instead of its
         finished one (see above) the grown mark covered what it had packed
         against — the sun rose and the flower and the bird vanished behind
         it. Underneath, the same overlap reads as depth: the shapes stand
         in front of a sun bigger than they are, which is what a collage of
         cut paper looks like anyway. Its own opening frame is not hidden by
         this, because the shapes fall AFTER it and come to rest against it
         rather than on top of it.

         The hook needs to know, not just the stylesheet: hit testing has to
         agree with paint order. See `behind` in lib/useDropField.

         SINCE 2026-12-11 THIS IS THE MIDDLE OF THREE LAYERS rather than
         the back of two: still behind every clay and paper shape, exactly
         as described above, but in front of the pencil drawings. See LINE
         ART GOES BEHIND THE MARK in buildSpecs. `behind` is kept because
         the rest of the file reads it as "is this the mark". */
      behind: true,
      layer: 1,
      aspect: object ? object.width / object.height : 1,
      /* THE HERO ICON INVERTS TOO (2026-08-29). Noah: "on mobile and
       * desktop, the Valley Strong Hero Icon isn't turning white in dark
       * mode."
       *
       * It never could: the falling icons above carry `invertOnDark` keyed on
       * their `kind`, and this spec simply had no such field, so the hero was
       * the one icon on the page that could not invert. Valley Strong's hero
       * is a chalk line drawing, so in dark mode it was dark ink on a dark
       * background — present and invisible.
       *
       * `style: "draw"` is the right signal rather than a new hand-kept list,
       * and it holds up when measured. Mean saturation of the ink in each
       * project's own hero frame:
       *
       *   valley-strong  style="draw"  0.115   <- the only line drawing
       *   sprouts                      0.562
       *   corita                       0.790
       *   socal earth                  0.861
       *   cultural olympiad            0.989
       *   more work                    0.895
       *
       * The one drawn hero is also the only near-greyscale one by a factor of
       * five, which is exactly the condition the falling icons' note gives for
       * when a plain CSS invert reads correctly. The photographic heroes are
       * full-colour objects and must not invert, and none of them will. */
      invertOnDark: object?.style === "draw",
    });
  }
  return list;
}

export default function ProjectHeader({
  slug,
  title,
  credits,
}: {
  slug: string;
  title: string[];
  credits: Credit[];
}) {
  const phone = useIsPhone();
  const arenaRef = useRef<HTMLDivElement>(null);
  const object = PROJECT_OBJECTS[slug];
  const icons = HEADER_ICONS[slug] ?? NO_ICONS;

  /* The icon is the LAST body in the list so it is the last one released —
   * the project's own mark arriving after the anonymous shapes have settled.
   * Its frame is the largest in its sequence, standing still: "I don't want
   * these hero icons to animate as they do on the homepage." That is about
   * FRAME PLAYBACK only — this header never mounts ProjectFrameAnimation, so
   * there is no click-through sequence to hold back regardless. The icon
   * DOES tumble and lean like every other body here — "The objects will
   * drop with real physics and will be able to be moved around" names no
   * exception. */
  /* THE OUTLINE IS THE FRAME IT FALLS PAINTING, NOT THE FINISHED ONE
     (2026-11-28). Noah: "There is still empty floating space around icons
     like the soCal Earth sun when it's at it's smallest."

     ObjectFrames opens on `baseFrame` and stays there until the body lands
     (`playing={landed}`), so the mark falls, bounces and settles as its
     SMALLEST picture. Its outline was the finished frame's, and the mark is
     the last body released onto a pile that has already settled, so the
     sun arrived as a 78px dot wearing a 331px collider and wedged a
     sun-sized hole into the pile around itself. Measured over five loads of
     /socal-earth: every other pair along the rule overlapped by a median of
     10px; the mark stood a median of 43px clear and up to 208px.

     Starting from the opening frame means the pile closes around the dot.
     `setShape` below then keeps the outline on whatever frame is showing,
     so the mark grows over its neighbours rather than reserving room it is
     not using yet. */
  const openIndex = object
    ? Math.min(Math.max((object.baseFrame ?? 1) - 1, 0), object.frames.length - 1)
    : 0;
  const iconSrc = object ? object.frames[openIndex] : undefined;
  const iconPivotDy = object ? seatFraction(object, openIndex) : 0;
  /** What the mark grows into: the header's sides and the pile's sense of
   *  how heavy the mark is both measure this, never the frame of the
   *  moment. See `grownSrc` in lib/useDropField. */
  const iconGrownSrc = object ? object.frames[object.heroFrame - 1] : undefined;
  const iconScale = phone ? ICON_SCALE * PHONE_ICON_SCALE : ICON_SCALE;
  const iconWidth = object
    ? iconScale * ((object.heightFraction * object.width) / object.height)
    : 0;

  /* RANDOMISED ONCE PER PAGE LOAD, per Noah: "Everytime the site loads, the
   * header icons should be a different size (excluding the hero icon, which
   * should always be the same size)... there might need to be a random seed
   * generated each time a project is loaded."
   *
   * useSyncExternalStore, not useState+useEffect — this project's own
   * ThemeProvider hit the identical shape of problem (a value that has to
   * differ between server and client) and settled on this same hook for it.
   * React calls `getServerSnapshot` for BOTH the server render and the
   * client's pre-hydration render, so those two agree and hydration has
   * nothing to diff; only once hydration has finished does it call
   * `getSnapshot` and swap to the real, random value — automatically, with
   * no setState of ours in the loop (which is what a plain
   * useEffect-calls-setState version needs, and which this codebase's own
   * lint config specifically flags: react-hooks/set-state-in-effect). The
   * random value is cached in a ref the first time getSnapshot runs, so
   * repeated calls before anything actually changes return the same
   * reference — required by useSyncExternalStore, and also what keeps this
   * from re-rolling on every unrelated re-render. `subscribe` never fires:
   * there is nothing to resubscribe to after the one hydration-time swap. */
  const randomizedRef = useRef<DropSpec[] | null>(null);
  // useMemo, not useCallback wrapping a fresh call: useSyncExternalStore
  // invokes getServerSnapshot on every render to check for a change, and a
  // function that computes a NEW array each time it runs looks like a
  // change on every single call — React warns "should be cached" and can
  // loop. Memoizing the ARRAY itself (not just the function) is what
  // actually caches it.
  const deterministicSpecs = useMemo(
    () => buildSpecs(icons, iconSrc, iconWidth, object, false, iconPivotDy, iconGrownSrc),
    [icons, iconSrc, iconWidth, object, iconPivotDy, iconGrownSrc]
  );
  const getServerSnapshot = useCallback(() => deterministicSpecs, [deterministicSpecs]);
  /* What the cached specs above were built for; see getSnapshot. */
  const randomKeyRef = useRef("");
  /* REBUILT WHEN THE SIZES CHANGE, and until 2026-08-29 it was not — which
   * is why Noah asked for bigger phone icons three times and got nothing.
   *
   * The cache was `if (!randomizedRef.current)`, so the specs were built the
   * first time getSnapshot ran and kept forever. On a phone that first run is
   * right after hydration, while `useIsPhone` still answers false — so
   * `iconWidth` was the DESKTOP width, and it stayed the desktop width after
   * the hook flipped. Measured on a 390px screen: the hero rendered at
   * 32.0081% of the arena, which is exactly ICON_SCALE with no phone
   * multiplier applied at all. PHONE_ICON_SCALE has been dead code through
   * three rounds of "double the icons".
   *
   * Keyed on the inputs rather than cleared on every render: the array's
   * identity has to stay stable while they do, or useSyncExternalStore sees a
   * new value on every call and React warns (or loops) — which is the same
   * trap the useMemo above exists to avoid. The sizes do re-randomise if the
   * layout tier changes under the reader, which is not a promise anything
   * makes; "different each page load" is. */
  const sizingKey = `${iconWidth}|${iconSrc ?? ""}|${icons.length}`;
  const getSnapshot = useCallback(() => {
    if (!randomizedRef.current || randomKeyRef.current !== sizingKey) {
      randomKeyRef.current = sizingKey;
      randomizedRef.current = buildSpecs(icons, iconSrc, iconWidth, object, true, iconPivotDy, iconGrownSrc);
    }
    return randomizedRef.current;
  }, [icons, iconSrc, iconWidth, object, iconPivotDy, iconGrownSrc, sizingKey]);
  const subscribe = useCallback(() => () => {}, []);
  const liveSpecs = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  /* Reduced motion keeps the objects — they are part of the composition, not
   * decoration — but drops them from just above where they land, so there is
   * nothing to watch fall. */
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  /* WAIT FOR THE CURTAIN (2026-08-23, Noah: "Please also make sure we see the
   * dropping down animation each time"). The field used to arm itself the
   * moment this component mounted, which on a project page is roughly eight
   * seconds before anyone can see it: PageLoader holds an opaque sheet over
   * the viewport until every full-resolution image has decoded. Measured on
   * /work/more-work — overlay lifted at 8443ms, first object visible at 4ms,
   * so the whole fall happened behind it and the reader only ever met the
   * settled pile. See lib/pageReady.ts. */
  const revealed = useSyncExternalStore(
    subscribePageReady,
    isPageReady,
    pageReadyServerSnapshot
  );

  /* THE MARK STARTS WHEN IT LANDS, THEN LOOPS (2026-11-27). Noah moved the
   * home grid's frame animations onto the project pages — "the animated
   * green apple should replace the static green apple" — and, after seeing
   * a first pass that played once and then waited for a click: "let's make
   * them repeat and loop how they did before. When someone clicks to drag,
   * pause the animation on the frame they are currently selecting and
   * startup the animation again when they release."
   *
   * So there are two signals, and the drop field is the only thing that
   * knows either. Landing is a physics event, not a schedule — how long a
   * body takes to settle depends on where it bounced — and the grab is the
   * field's own pointer handling. The hero is the last spec in the list
   * (see buildSpecs), so both watch that one index. */
  const heroIndex = iconSrc ? liveSpecs.length - 1 : -1;
  const [landed, setLanded] = useState(false);
  const [heldByReader, setHeldByReader] = useState(false);
  /* WHEN THE WHOLE PILE HAS SETTLED, not just the mark. The mark is now
     released FIRST (see buildSpecs), so its own landing is no longer the
     end of the drop — waiting on it alone would start the growth while the
     shapes were still coming down, and a mark that grows into a pile that
     is still awake shoves it apart, which is the hole this all exists to
     close. The beat the reader sees is unchanged: the loop still opens the
     moment the header stops moving.

     WITH A FLOOR UNDER IT, because "every body has rested" is a promise
     this component cannot keep. `onRest` fires once per body, on its FIRST
     settle, so a single object that never settles once would hold the mark
     on its opening frame for ever — which is exactly what happened on
     Valley Strong: "only reached frame 2 of 7", "not looping", a dead
     header. The grace period is longer than a drop has ever taken
     (qa:settle measures the pile at 0.00 px/s about six seconds in), so
     the normal path is still "the pile stopped moving"; this only decides
     it when something has gone wrong, and a mark that animates into a
     still-moving pile is a far smaller fault than one that never animates
     at all. */
  const restedRef = useRef<Set<number>>(new Set());
  const graceRef = useRef(0);
  const onRest = useCallback(
    (i: number) => {
      restedRef.current.add(i);
      if (restedRef.current.size >= liveSpecs.length) {
        window.clearTimeout(graceRef.current);
        setLanded(true);
        return;
      }
      if (!graceRef.current)
        graceRef.current = window.setTimeout(() => setLanded(true), SETTLE_GRACE_MS);
    },
    [liveSpecs.length]
  );
  useEffect(() => () => window.clearTimeout(graceRef.current), []);
  const onHoldChange = useCallback(
    (i: number, held: boolean) => {
      if (i === heroIndex) setHeldByReader(held);
    },
    [heroIndex]
  );

  const { register, setShape } = useDropField({
    arenaRef,
    specs: liveSpecs,
    onRest,
    onHoldChange,
    armDelay: reduced ? 0 : DROP_DELAY_MS,
    dropFrom: reduced ? 0.02 : 0.45,
    enabled: revealed,
    /* 2026-08-25, phones: "Instead of being able to click and drag the icons,
     * the mobile version will have them react to the orientation of the
     * phone... similar to how the Wii motion control worked." */
    tilt: phone,
    /* DRAGGABLE EVERYWHERE (2026-08-30). Noah: "if the user can't have tilt
     * on mobile, then have the icons draggable and throwable like they are
     * on desktop."
     *
     * Tilt is not something the site can guarantee: iOS will not deliver
     * orientation events until the reader has tapped once AND accepted a
     * permission dialog, and if they ever dismissed it the browser will not
     * ask again. That is a real chance of a header that simply never moves.
     * Dragging always works, costs nothing when tilt is granted, and the two
     * coexist — a held body is excluded from the tilt wake-up, so picking one
     * up while the phone moves does what you would expect. */
    draggable: true,
  });

  /* THE OUTLINE FOLLOWS THE PICTURE, loop after loop. See `setShape` in
     lib/useDropField for why a mark growing in a parked pile never shoves
     its neighbours aside. */
  const onHeroFrame = useCallback(
    (i: number) => {
      if (!object || heroIndex < 0) return;
      setShape(heroIndex, object.frames[i], seatFraction(object, i));
    },
    [object, heroIndex, setShape]
  );

  return (
    <section
      className="relative w-full overflow-hidden"
      style={{ height: HEADER_HEIGHT_CSS }}
    >
      {/* The objects' box. It ends at the rule, which is what makes them rest
          on it. `pointer-events-none` so the empty space above the pile never
          swallows a click; each object turns them back on for itself. */}
      <div
        ref={arenaRef}
        className="absolute inset-x-0 top-0 pointer-events-none"
        style={{ height: HEADER_RULE_PCT }}
      >
        {liveSpecs.map((spec, i) => (
          <div
            key={i}
            ref={(el) => register(i, el)}
            className="absolute left-0 top-0 pointer-events-auto cursor-grab active:cursor-grabbing select-none"
            style={{
              width: `${spec.width * 100}%`,
              aspectRatio: `${spec.aspect ?? 1}`,
              /* Paint order, from the spec rather than from `heroIndex`, so
                 it cannot drift out of step with the hit testing the hook
                 does off the same flag. See `behind` in buildSpecs. */
              zIndex: spec.layer ?? (spec.behind ? 0 : 2),
              // Nothing is visible until the physics has placed it; without
              // this every object paints for one frame at the arena's
              // top-left corner before the first step runs.
              visibility: "hidden",
            }}
            aria-hidden
          >
            {/* The project's own mark plays its frames; the anonymous
                shapes around it are stills. The physics is unaffected
                either way — `spec.src` is still the finished frame, which
                is what the silhouette and the collision outline are built
                from, so the object keeps one steady shape to bump into
                while the picture inside it changes. */}
            {i === heroIndex && object ? (
              <ObjectFrames
                object={object}
                playing={landed}
                paused={heldByReader}
                onFrame={onHeroFrame}
                className={`w-full h-full${spec.invertOnDark ? " invert-on-dark" : ""}`}
              />
            ) : (
              spec.src && (
                <Image
                  src={spec.src}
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
                  className={`object-contain pointer-events-none${
                    spec.invertOnDark ? " invert-on-dark" : ""
                  }`}
                  draggable={false}
                  priority
                />
              )
            )}
          </div>
        ))}
      </div>

      {/* The rule, full width of the WINDOW. It used to be `inset-x-0`, which
          is the artboard's width — the same thing at every size up to the
          1920 cap, and 320px short of each edge on a 2560 monitor. See
          .rule-bleed in globals.css. */}
      <div
        className="absolute rule-bleed z-10"
        style={{
          top: HEADER_RULE_PCT,
          height: `calc(var(--u) * ${HEADER_RULE_UNITS})`,
          background: "var(--color-ink)",
        }}
      />

      {/* Title and credits, in the place they have always been. */}
      <div
        className="absolute z-20 pointer-events-none"
        style={{
          /* FOLLOW THE CHROME DOWN (2026-08-31). Between 768 and 1439 the C
             mark and the theme toggle are pushed down by `--chrome-drop`, so
             that further down the page they clear the rule under a sticky
             section title. Both are fixed to the viewport corners, and this
             block puts the project title and its credits in those same two
             corners — so the drop landed the C on the first letter of the
             title and the toggle on the credits. Measured on
             /work/socal-earth: clear at 1512, overlapping at every width from
             1400 down to 768.

             Moving this block by the same amount keeps the spacing the
             desktop layout already had, instead of a second number to keep in
             step. Outside the band the variable is undefined and the fallback
             is 0, so desktop is untouched. The falling objects and the rule
             they land on are NOT moved — they are positioned separately, and
             the drop was calculated against that rule in the first place. */
          top: `calc(var(--u) * ${
            phone ? PHONE_TITLE_TOP_UNITS : HEADER_INSET_UNITS
          } + var(--chrome-drop-compensate, 0px))`,
          /* With a floor that keeps the title's first letter clear of the
             fixed C mark, which is a constant 30px of ink at every width
             while this inset shrinks with the window. See
             --header-title-left-floor in globals.css. Zero on a phone and
             at 1520 and above, so only the widths that were crowding move. */
          left: `max(calc(var(--u) * ${HEADER_INSET_UNITS}), var(--header-title-left-floor, 0px))`,
          right: `calc(var(--u) * ${HEADER_INSET_UNITS})`,
        }}
      >
        <ProjectIdBox title={title} credits={credits} bare />
      </div>
    </section>
  );
}
