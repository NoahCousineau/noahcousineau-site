"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  discSilhouette,
  measureSilhouette,
  radiusAt,
  supportAt,
  type Silhouette,
} from "./silhouette";
import { subscribeTilt } from "./deviceTilt";

/**
 * Several objects falling into a box, piling up, and staying draggable.
 *
 * 2026-08-22, per Noah, on the new project-page header: "A few seconds after
 * the page loads, several graphics will fall from above... The objects will
 * drop with real physics and will be able to be moved around."
 *
 * The single-object version of this is useThrowable, and the tuning constants
 * below are deliberately its constants — a heart thrown around a grid tile
 * and a circle dropped into a header should feel like the same world. What is
 * genuinely new is that the objects have to collide with EACH OTHER, which
 * changes the shape of the solver: one loop owning every body, fixed
 * substeps, and several relaxation passes per step so a stack settles instead
 * of jittering itself apart. One deliberate DIVERGENCE from useThrowable:
 * there is no roll-lock (spin tied to floor-slide speed) here — see the note
 * at the floor-contact branch below for why it destabilises specifically
 * when several irregular shapes are touching each other, which a single
 * object never encounters.
 *
 * EVERY CONTACT GOES THROUGH THE SUPPORT FUNCTION — the same one the head and
 * the grid objects use, see silhouette.ts. Against the floor and the sides
 * that is exact, so every object comes to rest with its lowest visible pixel
 * on the rule and none of them can cross it.
 *
 * Between two bodies it asks each shape how far it reaches TOWARD the other
 * and compares that against the distance between them. The obvious cheaper
 * thing — give each body the circle that encloses it — was what this did
 * first, and on the ampersand it left a hand's width of empty page on either
 * side, because the circle enclosing an ampersand is mostly not ampersand.
 * A directional reach costs one table lookup per pair and closes that gap.
 * It is exact for a disc in every direction, exact for a convex shape along
 * the line of centres, and generous for a concave one — the last of which
 * only ever means two objects stop a little short of touching, never that
 * they overlap.
 */

/* --- shared with useThrowable; see the note there on why these values --- */
const GRAVITY_PER_HEIGHT = 6.2; // arena heights per second squared
const RESTITUTION = 0.3;
const AIR_DRAG = 0.2;
/* 0.22 -> 1.5. Only diverges from useThrowable's own ANGULAR_DRAG because
 * removing the roll-lock (see the note at the floor-contact branch below)
 * traded a chaotic settle for a stable-but-slow one: a long trace on
 * cultural-olympiad-poster with roll-lock gone but drag left at 0.22 was
 * still genuinely converging at 147px->34px->28px->15px->12px->4px->3px
 * across 8s-32s — technically settled, but reads as restlessness on a page
 * that's supposed to be at rest. Raising drag alone (no other constant
 * touched) brings every project's pile under ~2px within about 11s, without
 * reintroducing the roll-lock instability, because it only damps spin that's
 * already there rather than driving new spin from floor-slide.
 */
const ANGULAR_DRAG = 1.5;
/* 1.4 -> 3 (2026-09-01). A thrown object was still sliding seconds after it
 * had visibly landed — see FLOOR_SPIN_FRICTION_PER_SEC below for how this was
 * measured. Sliding, not turning, was what took longest: across three project
 * pages, every object flicked in turn, the last thing to stop was translation
 * on all thirty of them. Friction against a floor at 1.4 per second is closer
 * to ice than to paper. */
const FLOOR_FRICTION_PER_SEC = 3;

/*
 * A LANDED OBJECT STOPS TURNING (2026-09-01).
 *
 * Noah, with a screen recording of the cultural olympiad header: "when I
 * throw an objects, icons like the red wine glass or the yellow oscar statue
 * will jitter and not fully settle for some time."
 *
 * Traced the wine glass through a mouse flick, sampling its rotation every
 * frame. It spins fast, lands, and then keeps creeping: -136, -132, -129,
 * -127, -125, -124, -123, -122, -121.2 ... it is still turning three and a
 * half seconds after the throw, and the last fifteen degrees take over a
 * second. It is not oscillating — it is coasting, slowly, in one direction,
 * long after it has visibly come to rest.
 *
 * The reason is that a body's spin was only ever damped by ANGULAR_DRAG,
 * which is AIR drag, at 1.5 per second. Sideways velocity gets
 * FLOOR_FRICTION_PER_SEC on top of it the moment a body touches the floor,
 * but its rotation got nothing — so an object lying on the ground kept
 * turning as though it were still in flight. Anything actually resting on a
 * surface loses spin to it almost at once, which is why a dropped coin stops
 * rather than gliding round.
 *
 * Deliberately NOT roll-lock (spin tied to slide speed), which is what
 * useThrowable does and what the long note at the floor branch below explains
 * was removed from here: coupling spin to vx feeds a loop through the support
 * function that irregular shapes never settle out of. This only ever REMOVES
 * angular energy, and cannot feed anything.
 *
 * MEASURED, with qa/throw-settle.mjs — flick every object on three project
 * pages with the mouse and record the last frame each one moves on, 60
 * throws per configuration:
 *
 *                                    median   p90    mean
 *   before                            3705   6536    4004
 *   with friction + watchdog + this   3133   3869    2955
 *   the same, without this line       3235   4688    3411
 *
 * The p90 is the number that matters: it is the long tail Noah is describing,
 * and it comes down by 41%. This line is worth a fifth of that on its own,
 * which is why it stayed after the third run — the same test that took a
 * rocking-damping term OUT of this file the day before for failing it.
 */
const FLOOR_SPIN_FRICTION_PER_SEC = 6;
/* 9/5 -> 18/9, alongside OVERLAP_SLOP below, in the same "excess energy when
 * objects collide" pass. A body creeping at 18px/s still has to hold that for
 * REST_TIME before it parks, so nothing genuinely moving is frozen; what it
 * removes is the long tail where a pile is technically still resolving but
 * has nothing left to show for it. RagdollHead has run at 16/8 all along. */
const SLEEP_SPEED = 18;
const SLEEP_SPIN = 9;
/** How long a body must stay continuously under the sleep thresholds before
 *  it's actually put to sleep. See the note at REST_TIME's use site for why
 *  sleep can't just be an instant floor-contact check. */
const REST_TIME = 0.15;
const WALL_REST_SPEED = 18;
const MAX_THROW_SPEED = 2400;
const THROW_SPIN = 0.42;
const DRAG_THRESHOLD_PX = 3;
/** How far a dragged object leans into the direction it's being hauled,
 *  matching useThrowable's feel — Noah, on these objects specifically:
 *  "please make sure these can rotate." They already tumble on release (see
 *  THROW_SPIN below) and roll on the floor; what was missing was that a
 *  drag itself never fed any rotation in, so an object mid-carry looked like
 *  a sticker sliding around rather than a thing with weight. Skipped for a
 *  spin:false body (the header's static hero icon), which must stay upright
 *  even while it's being moved. */
const DRAG_LEAN_DEG_PER_SPEED = 0.016;
const MAX_DRAG_LEAN_DEG = 22;

/** Bounce between two objects. Lower than against a wall: a pile should
 *  settle, and every bit of restitution here is energy fed back into a stack
 *  that is trying to come to rest.
 *
 *  0.2 -> 0.06, with PAIR_REST_SPEED 15 -> 45 and the wall/floor RESTITUTION
 *  0.42 -> 0.3 (2026-08-23: "There's still sometimes a bit of jumpiness or
 *  excess energy when some of the header objects collide"). Measured over the
 *  settle window on four project pages — count of frames moving more than 6px
 *  after the drop is done, and how long until the pile goes quiet:
 *
 *      before   more-work 32 spikes, quiet 7.6s | valley-strong 44, NEVER
 *      after    more-work  5 spikes, quiet 6.6s | valley-strong  1, 4.7s
 *
 *  Damping the CONTACT rather than the motion is what keeps the fall itself
 *  feeling the same: gravity, air drag and the drop height are untouched, so
 *  only what happens at the moment two objects meet is quieter.
 *
 *  SEPARATION was tried at 0.55 in the same pass and put back: a gentler
 *  positional push leaves overlaps unresolved for longer, so bodies keep
 *  being nudged, and both of those pages stopped settling at all. */
const PAIR_RESTITUTION = 0.06;
/** Below this relative approach speed, a body-body contact is fully
 *  inelastic instead of bouncing PAIR_RESTITUTION of it back — the
 *  body-body equivalent of WALL_REST_SPEED. See the note at its use site. */
const PAIR_REST_SPEED = 45;
/** How much of an overlap is pushed out per relaxation pass. Under 1 so the
 *  passes converge rather than overshooting and ringing. */
const SEPARATION = 0.7;
/** Relaxation passes per substep. Three is enough for the depth of pile this
 *  field ever builds; more only costs time. */
const PASSES = 3;
/** Physics substeps per animation frame. Two keeps a fast-falling object from
 *  tunnelling past a thin neighbour between frames. */
const SUBSTEPS = 2;

/* --- balance and toppling; see topple() for the whole argument --- */
/** How close to the lowest hull point still counts as touching the floor, in
 *  WIDTH FRACTIONS (every hull measurement here is). Small enough that a
 *  corner-stand is read as a corner-stand, big enough that a flat edge a
 *  fraction of a degree off level still reads as flat. */
const CONTACT_BAND = 0.012;
/** Moment arm below which a body is treated as balanced and given no torque
 *  at all. THE ANTI-JITTER TERM: without a deadband a settled pile keeps
 *  being nudged by an imperceptible imbalance forever, which is precisely
 *  the "still trying to move or adjust slightly" Noah reported. */
const TOPPLE_DEADBAND = 0.02;
/** Angular acceleration per unit moment arm, deg/s².
 *
 *  Scaled from the real thing rather than dialled in by eye: for a flat body
 *  of width w, alpha = g*d/k^2 with d the moment arm and k ~= 0.4w the radius
 *  of gyration. At this arena's gravity (~2500 px/s^2) and a typical icon
 *  around 100px wide that comes out near 900 deg/s^2 per unit of moment arm,
 *  where the arm is measured — as everything hull-derived here is — as a
 *  fraction of the body's own width.
 *
 *  The first attempt used 2600 with a lever ceiling of 6, i.e. up to 16x
 *  this, and it did not merely topple things: bodies span continuously,
 *  turning 160+ degrees between samples five seconds apart and never
 *  settling, because each frame added far more angular velocity than the
 *  drag could take out and the body sailed straight past the flat pose it
 *  was supposed to fall into. */
const TOPPLE_GAIN = 900;
/** Ceiling on the narrow-base amplification, so a body standing on a true
 *  point (where the foot's half-width tends to zero) gets a strong shove
 *  rather than an unbounded one. */
const MAX_TOPPLE_LEVER = 3;
/** Topple torque stops adding once the body is already turning this fast
 *  (deg/s). Gravity tipping something over is a release of stored height, not
 *  an engine — without a ceiling the torque kept accelerating a body that was
 *  already rotating freely, which is what turned a topple into a spin. */
const TOPPLE_MAX_SPIN = 80;

/* ROCKING WAS SEEN ONCE AND NOT REPRODUCED (2026-08-31).
 *
 * A trace on /work/more-work caught an icon four seconds after everything had
 * gone quiet, rotation stepping 25 24 23 29 34 26 30 32 27 22 31 16 11 16 23
 * 32 — swinging about eleven degrees either way with its y frozen. The torque
 * above is a restoring spring (as the body rocks, the foot changes, `nearest`
 * flips sign, the push reverses) against an angular drag of only 1.5/s, so a
 * sustained rock is a plausible thing for it to do.
 *
 * A contact damping term was tried here — physically the right idea, since a
 * dropped coin rings down rather than rocking forever. Across a matched
 * 72-phase comparison it changed nothing that could be told from noise:
 * never-settled 10 -> 8, restless 54 -> 55, vibrating 24 -> 28. The rocking
 * case did not reproduce at its own seed either, so there was nothing to hold
 * the term against. It was removed rather than shipped on the strength of a
 * good story, and the `rocking` metric in qa/header-jitter.mjs stays so the
 * next occurrence is caught with numbers attached.
 */
/** How close to the floor still counts as standing on it, in px. The wall
 *  pass clamps a resting body to exactly the floor, so this only has to
 *  absorb the sub-pixel drift between that clamp and this check. */
const CONTACT_EPS = 0.75;
/** Slack on the "is a neighbour holding me up?" test, in px — a body leaning
 *  on another rests a hair short of touching (SEPARATION never closes an
 *  overlap completely, and OVERLAP_SLOP deliberately leaves a little more).
 *  See propped(). */
const PROP_TOLERANCE = 3;

/** Penetration ignored outright, in px — the standard "linear slop". Contacts
 *  are never resolved to exactly zero overlap (SEPARATION is under 1 by
 *  design, so each pass only removes part of what is left), which means a
 *  settled pile always carries a sub-pixel residue. Correcting that residue
 *  every frame forever is motion with no visible cause: 2026-08-23, Noah:
 *  "usually this is when the items settle and it looks like some of the items
 *  are still trying to move or adjust slightly." Below this, a contact is
 *  simply considered resolved and left alone. Under half a device pixel, so
 *  nothing that is ignored here can be seen.
 *
 *  0.4 -> 1.6 (2026-08-23). Widening the band a contact is allowed to sit in
 *  without being corrected is the single most effective lever on settling —
 *  measured across 9 runs, mean time to a quiet pile fell from 47.6s to
 *  26.9s and the runs that never went quiet inside the sample window from
 *  four to two. Still under two pixels, so a pair resting this close reads
 *  as touching. */
const OVERLAP_SLOP = 1.6;

/*
 * LETTING THINGS SIT ON TOP OF EACH OTHER (2026-08-29).
 *
 * Noah: "make sure that they come to an eventual rest AND they can sit on top
 * of one another without feeling the need to be forced off."
 *
 * The second half is the interesting one, and the solver genuinely could not
 * do it. The separation push runs along the line between two centres, so a
 * body resting on another whose centre is offset sideways — which is every
 * real pile — gets a push with a large HORIZONTAL component, every frame,
 * until it has slid off. Stacking was only ever a transient on the way to
 * being flattened.
 *
 * TWO THINGS THAT DID NOT WORK, recorded because both are the obvious move:
 *
 *   Skipping the push entirely for a shallow overlap between two slow bodies.
 *   The push is also what SUPPORTS the upper body, so without it gravity pulls
 *   it down into its neighbour until it breaks the speed threshold, the push
 *   returns, it slows, and the skip re-engages. Measured, that version never
 *   reached rest at all: 19.5, 11.2, 14.9, 14.2px/s at seconds 7-10 against a
 *   baseline that was at 0.00 by then.
 *
 *   Suppressing the push's wake-up below a sub-pixel threshold. A body that
 *   stays flagged asleep is not damped, so the small pushes accumulate
 *   unopposed into visible drift — 18-24px/s, worse again.
 *
 * What works is to keep the whole push but take the SIDEWAYS half out of it
 * once a contact has come to rest. The vertical component still supports the
 * pile, so it still settles; the horizontal one is the part that was sliding
 * things off each other, and a resting contact has no reason to be resolved
 * sideways at all.
 */
const RESTING_OVERLAP = 14;
/** How much of the sideways push survives once a contact is at rest.
 *
 *  ZERO, after measuring. 0.12 was tried first on the reasoning that a little
 *  sideways resolution would keep piles tidy without the slide being visible;
 *  it left 2-7px/s still running at seconds 7-11 in two runs out of three,
 *  all of it sideways. At zero, most drops reach a true 0.00 and the worst
 *  measured across three project pages is 0.4px/s spread over ten bodies —
 *  0.04px each, which is nothing. A resting contact simply has no sideways
 *  correction left to make. */
const RESTING_SLIDE = 0;

/**
 * Friction BETWEEN TWO BODIES, as a fraction of the normal impulse
 * (2026-08-31). Noah: "getting the header icons able to move and rest on top
 * of one another and reduce fidgeting."
 *
 * Until now there was no tangential response between bodies at all. Every
 * body-body contact applied an impulse along the normal and nothing across
 * it, so two objects in contact could slide past each other freely: the only
 * thing slowing a sideways slide was AIR_DRAG, at 0.2 per second, and the
 * floor's own friction, which a body resting on another body never touches.
 * An icon that landed on top of another kept whatever sideways speed it
 * arrived with and crept off the side of it.
 *
 * RESTING_SLIDE above solved the POSITIONAL half of the same problem — the
 * separation push no longer shoves a settled pair apart sideways. This is the
 * velocity half, and the two are complementary: one stops a resting contact
 * being resolved sideways, the other stops a moving one sliding.
 *
 * Coulomb-style, so it scales with how hard the two are pressed together: the
 * tangential impulse is clamped to this fraction of the normal impulse, which
 * means a light touch barely grips and a body with real weight on it holds
 * firm. 0.5 is a middling, sticky-but-not-glued value.
 */
const PAIR_FRICTION = 0.5;

/*
 * STATIC FRICTION, WHICH IS THE HALF THAT WAS MISSING (2026-08-31).
 *
 * PAIR_FRICTION above is a tangential impulse clamped to the NORMAL impulse —
 * so it only exists where there is a normal impulse, which means only where
 * two bodies are actively closing on each other. A body that has come to rest
 * on another generates no normal impulse at all, and therefore had no
 * tangential resistance of any kind: not from this, not from the floor (it is
 * not touching the floor), and not from the separation push, which is
 * deliberately suppressed sideways for a resting pair.
 *
 * With gravity straight down that is invisible, because nothing is pulling it
 * sideways. Tilt the phone and there is a permanent lateral force on every
 * object in the pile with nothing whatsoever opposing it, so the pile creeps —
 * and the old code only stopped the creep by letting it build up until it
 * tripped a threshold and got kicked back, which is the oscillation this work
 * started from.
 *
 * A resting contact instead damps the tangential velocity BETWEEN the pair
 * directly, in proportion to how firmly at rest it is (`grip` below is the
 * complement of the same ramp that governs the positional push, so the two
 * always agree about what "resting" means). That is what a real contact does,
 * and it holds a stack against a tilt without any threshold to bounce off.
 *
 * Applied per relaxation pass, so the per-frame effect is roughly
 * (1 - this)^(PASSES * SUBSTEPS) — 0.22 leaves about a fifth of a sideways
 * slip after one frame, which reads as grip rather than as glue.
 */
const RESTING_GRIP = 0.22;

/** Smoothstep between two bounds. Hoisted out of the pair loop, which runs
 *  PASSES x SUBSTEPS times per frame for every pair — about sixteen thousand
 *  closures a second on a ten-object pile if it is declared in there. */
function ramp(v: number, lo: number, hi: number): number {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}



/**
 * THE SETTLE WATCHDOG (2026-08-31). Seconds a body may sit essentially still
 * before it is parked outright, and how far "essentially still" is allowed to
 * wander, as a fraction of the body's own width.
 *
 * Every other quiet-detection term in this file is a SPEED in px/s, and speed
 * is the wrong unit for the question Noah is actually asking — "reduce
 * fidgeting" is about whether anything appears to move, which is a question
 * about DISPLACEMENT. A body can sit under every speed threshold and still
 * creep, and worse, those thresholds are absolute pixels while the arena is
 * sized in --u: at a 900px window the whole field is about two-thirds the
 * size it was tuned at, so the same numbers mean something different. Two of
 * four project pages were still moving at 36-158px/s a full twelve seconds
 * after their drop, and which two depended on the window width.
 *
 * This closes it from the other end and is scale-free by construction:
 * measured against the body's own width, so it means the same thing at 390px
 * as at 1920px. If a body has not moved 2% of its own width in a second and a
 * half, whatever it is doing is not visible, and it is stopped.
 *
 * It cannot freeze anything real. A body in flight covers its own width many
 * times over in this window, and a dragged body is `held`, which is excluded.
 * Waking works exactly as before — a neighbour arriving, a drag, a resize.
 */
/*
 * HOW A HELD PHONE KEPT THE PILE AWAKE FOREVER (2026-08-31).
 *
 * Noah: "the jitter or vibration or restlessness of the header icons in
 * mobile... I'm seeing more of the jitter on mobile rather than desktop."
 *
 * Desktop was innocent, and measurably so: with tilt switched off the pile
 * settles in 2.5-7s and then moves 0.0px with zero direction reversals. With
 * tilt on it never settles at all, in twelve seconds of complete silence.
 *
 * The reason was the wake test, which compared each orientation reading with
 * the one BEFORE it and woke every body when they differed by 0.02 of a unit
 * vector — about 1.1 degrees. No hand holds a phone to a degree. So every
 * reading, sixty times a second, woke all ten objects and reset the `calm`
 * timer each of them has to fill for REST_TIME (0.15s) before it may sleep.
 * A body could not physically accumulate that. The pile was not failing to
 * settle; it was being forbidden to.
 *
 * Two changes, and the difference between them matters:
 *
 *   SLEW  the physics no longer reads the sensor directly. Gravity eases
 *         toward the reported direction, so hand tremor — small, fast, and
 *         self-cancelling — is filtered out before it reaches a body, while
 *         a real tilt arrives essentially intact because it lasts.
 *
 *   WAKE  the comparison is against the direction the pile last woke FOR,
 *         not against the previous sample. Noise oscillates around a mean and
 *         so never accumulates against a fixed reference, whereas genuinely
 *         turning the phone does, and crosses the threshold once — which is
 *         all it takes, since the objects then have gravity's new direction
 *         and a full REST_TIME of quiet in which to use it.
 */
const TILT_SLEW_PER_SEC = 6;
/** ~3.4 degrees: past a hand's tremor, well under a deliberate tilt. */
const TILT_WAKE = 0.06;

/* 1.5 -> 0.9 (2026-09-01). This is what parks a body that is twitching but
 * going nowhere, and the traces behind the change are full of exactly that:
 * an object at rest, then a sudden 1-2px step, then rest again. Every one of
 * those steps restarted the old 1.5s clock, so the twitching outlived it. The
 * test is unchanged and still strict — the body must stay within about a
 * pixel of where it was for the WHOLE window, and never stray past `escape`
 * inside it — so nothing that is actually travelling can be caught by it;
 * gravity here would carry a moving body across the arena in this time.
 *
 * 0.9 -> 0.55 (2026-11-27). Noah: "work on making all the shapes in the page
 * headers not jittery." Measured from before page load, the pile is
 * perfectly still once it is down — zero movement over 26 to 37 seconds on
 * every page — so there is no buzz at rest to remove. What there is is a
 * long tail: bodies land, appear to stop, and then shuffle again, and on
 * Valley Strong (eleven bodies, and a wide flat house landing last on top
 * of them) the whole pile was still resolving nearly five seconds after the
 * first one was released. This window is what ends that tail, and the same
 * argument that took it from 1.5 to 0.9 takes it here: the test itself is
 * unchanged and still strict, and half a second is still an age for
 * anything actually travelling. */
const SETTLE_WATCHDOG_S = 0.55;
const SETTLE_DRIFT_FRACTION = 0.02;
/** How far a body may WANDER inside a watchdog window and still count as
 *  having stayed put. Generous next to a buzz (a few px) and tiny next to
 *  anything genuinely in motion, which crosses the arena in this time. */
const SETTLE_ESCAPE_FRACTION = 0.12;

export type DropSpec = {
  /** Rendered width, as a fraction of the ARENA's width. */
  width: number;
  /** Where it is dropped from, as a fraction of the arena's width. */
  x: number;
  /** ms after the field is armed before this one is let go. */
  delay: number;
  /** Artwork whose alpha channel is the collision outline. Omit for a disc. */
  src?: string;
  /**
   * Slide the measured outline DOWN its own box by this fraction of the box
   * height, to match a picture that is itself drawn lower than the raw
   * artwork — see `seatFraction` in lib/projectObjects. Without it the
   * outline of a growing mark's opening frame sits a third of a canvas
   * above the dot you can actually see, and the mark rests on nothing.
   */
  pivotDy?: number;
  /**
   * The artwork this body will GROW INTO, when `src` is only the frame it
   * happens to start on. The walls and the mass are taken from this rather
   * than from the frame of the moment: a mark that is momentarily drawn
   * small must not be punted across the arena by something landing on it,
   * and must not come to rest somewhere its finished self would be cut off
   * by the edge of the header. What it is STANDING on is still the frame
   * you can see — that is the whole point of the outline following the
   * picture.
   */
  grownSrc?: string;
  /**
   * ONCE THE PILE HAS STOPPED, SLIDE THIS BODY UNTIL IT TOUCHES ONE.
   *
   * 2026-11-29, Noah: "there's still strange floating ... I just want each
   * frame to have essentially its own bounding box and act like its own
   * shape. Hopefully this will cause the floating to go away when the shape
   * is small."
   *
   * Each frame already IS its own shape — the outline, the floor and the
   * pointer mask have followed the painted frame since `setShape`, and a
   * photograph of the sun at its smallest shows it packed against the
   * mountain with nothing reserved around it. What was left is not the
   * mark's shape at all: it is that nothing in a pile standing on a flat
   * floor ever moves sideways once it has landed. Every object comes down
   * on the x it was dealt, so whether one of them finishes up against a
   * mark the size of a thumbnail is luck. Six loads of
   * /cultural-olympiad-poster, each photographed on the opening frame: two
   * tucked in, four with daylight on at least one side, one with the flame
   * alone in the middle of 300px of white. The median said 56px and the
   * median was never what Noah was looking at.
   *
   * Aiming the DROP was tried first and does not work — eight more shapes
   * fall afterwards and rearrange whatever was aimed (measured: it made the
   * flame's left gap worse, 56px to 168px). The arrangement is only
   * knowable once it has stopped. So this waits until it has, then closes
   * the daylight with at most two moves: the mark slides to the nearer
   * neighbour, and the neighbour on its far side follows it in. Both are
   * measured slides that stop at contact, not impulses, so nothing is
   * shoved and nothing wakes. See `planTuck` for the distances and the
   * bounds on them.
   */
  tuck?: boolean;
  /** Aspect (w/h) of the rendered box. Discs are square. */
  aspect?: number;
  /** May it tumble as it falls? Off for the hero icon, which reads as the
   *  project's mark and has to stay the right way up. */
  spin?: boolean;
  /**
   * Paint this body BEHIND the others. Used for the project's own mark,
   * which grows over whatever it packed against — see the note on the
   * mark's z-index in ProjectHeader. Not cosmetic to this hook: hit
   * testing has to agree with paint order, or the reader grabs the thing
   * in front when they meant the thing they can see.
   */
  behind?: boolean;
  /** Which of the three paint layers this body belongs to: 0 back, 1
   *  middle, 2 front. Defaults to `behind ? 0 : 2`, so a spec that only
   *  sets `behind` keeps the two-layer behaviour it has always had. See
   *  LINE ART GOES BEHIND THE MARK in ProjectHeader. */
  layer?: number;
  /** Flip pure-black artwork to white in dark mode — see .invert-on-dark
   *  in globals.css. For the header's pencil-drawing icons. Physics-neutral:
   *  read only by the caller's own rendering, not by this hook. */
  invertOnDark?: boolean;
};

/** A coarse alpha bitmap of one piece of artwork. See `buildMask`. */
type InkMask = { w: number; h: number; bits: Uint8Array };

type Body = {
  spec: DropSpec;
  shape: Silhouette;
  /** Pivot position in arena px. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  released: boolean;
  asleep: boolean;
  held: boolean;
  /** Set once the body has fully entered the arena; gates the ceiling, which
   *  must not exist while it is still dropping in. See the wall pass. */
  inside: boolean;
  /** Seconds this body has spent continuously under the sleep thresholds.
   *  See REST_TIME. */
  calm: number;
  /** The last `transform` and `transform-origin` actually written to the
   *  element, so an unchanged pose costs nothing. See `write`. */
  wrotePose?: string;
  wroteOrigin?: string;
  /** Has this body settled once since it was let go? Gates `onRest`, which
   *  fires for a body ARRIVING and not every time it is put down again. */
  rested: boolean;
  /** Rendered size in px, refreshed each frame from layout. */
  w: number;
  h: number;
  /** Where this body was when the settle watchdog last saw it move, and for
   *  how long it has stayed near that spot. See SETTLE_WATCHDOG_S. */
  anchorX: number;
  anchorY: number;
  anchorT: number;
  /** Furthest the body has strayed from its anchor during this window. */
  anchorMax: number;
  /* PUT DOWN, as opposed to merely asleep (2026-11-27). Noah: "In general
     make sure things come to a rest after being thrown."

     The watchdog below could park a body and `topple` would start it again
     on the very next frame, because the pose it is parked in is the same
     precarious pose that made it topple in the first place. So a body that
     rocked without getting anywhere rocked for ever: measured on Valley
     Strong, one body of eleven still moving 461 frames out of the last
     eight seconds of a twenty-five second watch, after being thrown.
     Intermittent — thirty of thirty-one bodies across three pages stopped
     inside four seconds — which is why a seven-second watch (qa:throws)
     never caught it.

     Parked says the watchdog has had the last word, and only a disturbance
     from OUTSIDE lifts it: a grab, a release, a neighbour arriving at
     speed, a tilting phone. Ordinary contact does not, and did not before —
     see the static-sleeper note in the pair pass. */
  parked: boolean;
  /** Outline of `spec.grownSrc`, once measured. See that field. */
  grown?: Silhouette;
  /** Where this body's ink actually is — see `buildMask`. */
  mask?: InkMask;
  /** The seating baked into `shape.pivot`, which `mask` does NOT carry. */
  maskDy?: number;
  /** Last rotation written to the element as `--nc-body-rot`, in whole
   *  degrees, so the property is only touched when it actually changes. */
  publishedRot?: number;
};

export function useDropField({
  arenaRef,
  specs,
  /** ms from mount before the first object is let go. */
  armDelay = 0,
  /** How far above the arena an object starts, in arena heights. Near zero
   *  makes everything appear essentially at rest — which is how the reduced-
   *  motion path keeps the objects without animating them in. */
  dropFrom = 0.45,
  enabled = true,
  tilt = false,
  draggable = true,
  onRest,
  onHoldChange,
}: {
  arenaRef: React.RefObject<HTMLElement | null>;
  specs: DropSpec[];
  armDelay?: number;
  dropFrom?: number;
  enabled?: boolean;
  /**
   * Fired once per body, the first time it settles after being let go.
   *
   * Added 2026-11-27 for the project header, where the project's own mark
   * now plays its frame animation as it lands — Noah: "have it play when
   * landing, then have it loop again if the user clicks on it." The timing
   * cannot be guessed from the drop delay: how long a body takes to come
   * to rest depends on where it bounced and what it hit on the way.
   *
   * Only the FIRST rest. A body knocked loose later and settling again
   * does not fire, because the animation is about the object arriving, not
   * about it being tidy.
   */
  onRest?: (index: number) => void;
  /**
   * Fired when a body is picked up (true) and put down again (false).
   *
   * Added 2026-11-27 so the project header's mark can hold still while it
   * is being dragged — Noah: "When someone clicks to drag, pause the
   * animation on the frame they are currently selecting and startup the
   * animation again when they release." Only fires where dragging is on;
   * on a phone the tilt is the interaction and nothing is ever held.
   */
  onHoldChange?: (index: number, held: boolean) => void;
  /** Take the gravity direction from the device's own orientation — see
   *  the TILT note below. Phones only. */
  tilt?: boolean;
  /** Whether objects can be picked up and thrown. Off on phones, where the
   *  tilt IS the interaction. */
  draggable?: boolean;
}) {
  /* WHICH WAY IS DOWN (2026-08-25).
   *
   * Noah, for phones: "Instead of being able to click and drag the icons,
   * the mobile version will have them react to the orientation of the phone.
   * If the phone is held vertically, they'll fall straight down. If the phone
   * is tilted to the right, they'll fall along the right side of the screen.
   * If the phone is tilted to the left, then they'll fall to the left side of
   * the screen. If the phone is titled up, they'll hit the top of the screen.
   * If the phone is held level, there's no movement."
   *
   * All five cases fall out of one mapping, which is why it is worth writing
   * rather than a table of conditions. `gamma` is the device's left-right
   * tilt and is positive with the right edge down; `beta` is front-back and
   * is +90 when the phone is upright facing you, 0 lying flat, -90 tilted
   * away. So the gravity vector in SCREEN space is just
   *
   *     (sin gamma, sin beta)
   *
   * — upright gives (0, 1), straight down; right edge down gives (+1, 0);
   * left edge down (-1, 0); tilted away (0, -1), up into the top of the
   * screen; and flat gives (0, 0), no movement at all, because a phone lying
   * on a table has no gravity in the plane of its own screen. Exactly his
   * five cases and everything in between them.
   *
   * A ref rather than state: the integrator reads it every substep and must
   * not restart when it changes.
   */
  const gravityDir = useRef({ x: 0, y: 1 });
  /** The latest raw reading. `gravityDir` eases toward this — see TILT_SLEW. */
  const gravityTarget = useRef({ x: 0, y: 1 });
  /** The direction the pile was last deliberately woken for. */
  const gravityWake = useRef({ x: 0, y: 1 });
  const els = useRef<(HTMLElement | null)[]>([]);
  const bodies = useRef<Body[]>([]);
  const arena = useRef({ w: 0, h: 0 });

  /** Outlines already measured, by artwork URL. A growing mark asks for a
   *  different frame's outline several times a loop, for ever. */
  const shapeCache = useRef(new Map<string, Silhouette>());
  /** Ink masks, by artwork URL. See `buildMask`. */
  const maskCache = useRef(new Map<string, InkMask>());

  /**
   * WHERE THE INK ACTUALLY IS, as a coarse bitmap of the artwork's alpha.
   *
   * Only used to decide what the reader is pointing at. The outline in
   * `Silhouette.radius` is the distance to the edge per bearing, which is a
   * star-shaped approximation and so cannot have a hole in it: a ray cast
   * through the middle of a pencil-drawn laptop leaves by the far edge, so
   * every point inside the drawing reads as solid. That is tolerable for
   * collisions (see "Why the icons can rest on air" in CLAUDE.md) and not
   * tolerable for a pointer, which is asking a question the reader answers
   * with their eyes: the laptop is a line drawing you can see straight
   * through, and it was stealing presses meant for the mark behind it.
   *
   * 96 cells across is about 4px per cell at the sizes these render at —
   * finer than a pointer is accurate anyway, and the lookup allows a cell
   * either way so a press on a thin pencil line still lands.
   */
  const buildMask = (img: HTMLImageElement, src: string): InkMask | undefined => {
    const had = maskCache.current.get(src);
    if (had) return had;
    const W = 96;
    const H = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * W));
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, W, H);
    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(0, 0, W, H).data;
    } catch {
      return undefined; // tainted canvas — picking falls back to the outline
    }
    const bits = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) bits[i] = data[i * 4 + 3] > 40 ? 1 : 0;
    const m = { w: W, h: H, bits };
    maskCache.current.set(src, m);
    return m;
  };

  const register = useCallback((i: number, el: HTMLElement | null) => {
    els.current[i] = el;
    /* A body's state survives a re-render that hands it a NEW element (see
       the specKey effect), and `--nc-body-rot` lives on the element, not on
       the body. Forgetting what was published means the next paint writes
       it to the element that is actually on the page, rather than leaving
       the fresh one without a pose until the body happens to turn. */
    const b = bodies.current[i];
    if (b) b.publishedRot = undefined;
  }, []);

  /** The measured outline, slid down the box to where the picture is. */
  const seated = (sil: Silhouette, pivotDy: number): Silhouette =>
    pivotDy
      ? { ...sil, pivot: { x: sil.pivot.x, y: sil.pivot.y + pivotDy } }
      : sil;

  /**
   * SWAP A BODY'S OUTLINE FOR THE ONE IT IS ACTUALLY SHOWING.
   *
   * 2026-11-28, Noah: "There is still empty floating space around icons like
   * the soCal Earth sun when it's at it's smallest."
   *
   * A growing mark is ONE element whose picture changes. Its outline was
   * measured once, from the finished frame, so while the mark painted a
   * 78px dot it collided as a 331px sun. The mark is also the last body
   * released, arriving on a pile that has already settled, so that outline
   * did not merely sit unused — it wedged a sun-sized hole into the pile
   * and then the dot was painted in the middle of it. Measured across five
   * loads of /socal-earth: every other pair of objects along the rule
   * overlapped by a median of 10px, while the mark stood a median of 43px
   * clear of its neighbours and as much as 208px.
   *
   * So the outline follows the picture. The mark arrives as a dot, the pile
   * closes around the dot, and the mark then grows over its neighbours the
   * way everything else in this collage already overlaps.
   *
   * IT DOES NOT SHOVE ANYTHING. Growing would otherwise push the pile apart
   * again, one object at a time, and the hole would be back within a cycle.
   * Nothing here wakes a body, and the contact pass already skips a pair
   * that is asleep on both sides (see the note above RESTING_OVERLAP), so a
   * mark growing in a parked pile is simply drawn over it. A drag or a
   * throw wakes the pile and the overlap resolves normally, which is the
   * behaviour that pass was written for.
   *
   * `pivotDy` is the same seating the picture gets (see `seatFraction`),
   * and the body is moved by the pivot's own shift so the PICTURE does not
   * jump when the outline under it changes. The shift is rotated because
   * the pivot is also the point the element turns about.
   */
  const setShape = useCallback((i: number, src: string, pivotDy = 0) => {
    const apply = (sil: Silhouette) => {
      const b = bodies.current[i];
      if (!b) return;
      const next = seated(sil, pivotDy);
      const prev = b.shape;
      if (prev === next) return;
      const rad = (b.rot * Math.PI) / 180;
      /* WHERE IS THE BOTTOM OF THE DRAWING? Asked BEFORE the swap, of the
         shape it is standing on. */
      const floor = arena.current.h;
      const bottom = b.released
        ? b.y + supportAt(prev.support, 90 - b.rot) * b.w
        : null;
      const dx = (next.pivot.x - prev.pivot.x) * b.w;
      const dy = (next.pivot.y - prev.pivot.y) * b.h;
      b.x += dx * Math.cos(rad) - dy * Math.sin(rad);
      b.y += dx * Math.sin(rad) + dy * Math.cos(rad);
      b.shape = next;
      /* AND THERE IT STAYS.
       *
       * 2026-11-29, Noah: "The heart and other icons are still floating at
       * times ... make sure icons never appear floating during an animation
       * sequence."
       *
       * The two lines above hold the PICTURE still across a frame change,
       * which is right, and then nothing puts the new frame back on the
       * ground. The solver's floor clamp only runs for bodies that are
       * awake, and a mark that has finished settling is asleep for the whole
       * rest of the page — so every frame simply inherited the last one's y.
       *
       * That is invisible while a mark sits upright, because every frame of
       * a mark is drawn with its ink on the same row of its canvas, so the
       * lowest pixel is in the same place in all of them. It stops being
       * invisible the moment the mark comes to rest at an angle, which they
       * all do: the lowest point of a shape ROTATED 23 degrees depends on
       * the whole outline, not on the bottom row, and a frame four times the
       * size reaches lower by a different amount. Measured across a full
       * loop at rest, before this: the ampersand up to 66px clear of the
       * rule depending on the frame, the flame 13, the heart and the sun 11.
       *
       * THE BOTTOM EDGE IS PINNED, not snapped to the floor. The first
       * version of this asked "is it on the rule?" and put it back on the
       * rule if so, and left the Corita heart floating by 8px because the
       * heart is not standing on the rule — it is standing on the nun, a
       * couple of pixels clear, which failed the test. What a reader sees is
       * the bottom edge of the drawing moving, whatever it happens to be
       * resting on, so that edge is the thing to hold still. The hull is
       * convex, so its lowest point IS the lowest painted pixel.
       *
       * Clamped at the floor so a frame can never pin itself below the rule. */
      if (bottom != null) {
        const target = floor > 0 ? Math.min(bottom, floor) : bottom;
        b.y = target - supportAt(next.support, 90 - b.rot) * b.w;
      }
    };
    const cached = shapeCache.current.get(src);
    if (cached) {
      apply(cached);
      const b = bodies.current[i];
      if (b) {
        b.mask = maskCache.current.get(src);
        b.maskDy = pivotDy;
      }
      return;
    }
    const img = new window.Image();
    img.src = src;
    img.onload = () => {
      const sil = measureSilhouette(img);
      if (!sil) return;
      shapeCache.current.set(src, sil);
      const m = buildMask(img, src);
      apply(sil);
      const b = bodies.current[i];
      if (b) {
        b.mask = m;
        b.maskDy = pivotDy;
      }
    };
  }, []);

  /* Outlines are measured off the decoded artwork, exactly as the grid
   * objects do it. A disc needs no measuring: its support is its radius in
   * every direction, which is what defaultSilhouette already describes once
   * the constant is set to half the box. */
  /* In a ref, not a dependency: the caller re-creates this function on
     every render, and the effect below rebuilds the whole field when its
     deps change.

     Kept current from an effect rather than assigned during render, which
     the lint config rejects (react-hooks/refs) and which is genuinely
     unsafe under a re-render React throws away. `useRef(onRest)` already
     seeds it, so the first value is right before any effect runs. */
  const onRestRef = useRef(onRest);
  const onHoldRef = useRef(onHoldChange);
  useEffect(() => {
    onRestRef.current = onRest;
    onHoldRef.current = onHoldChange;
  }, [onRest, onHoldChange]);

  const specKey = specs.map((s) => `${s.src ?? "disc"}:${s.width}:${s.x}`).join("|");
  useEffect(() => {
    let cancelled = false;
    /*
     * KEEP THE PILE WHERE IT IS WHEN THE SPECS CHANGE (2026-08-30). Noah:
     * "when I adjust the browser width, sometimes the header icons will bunch
     * up in the top left corner."
     *
     * This effect used to build every body from scratch, at x:0, y:0, with
     * released:false. That is the arena's top-left corner, and it is exactly
     * where the icons were piling up.
     *
     * It fires on a resize because `specKey` contains each object's width,
     * and `iconWidth` in ProjectHeader is tier-dependent — so crossing the
     * phone breakpoint rebuilds the specs. The bodies then reset to the
     * origin, while the ELEMENTS were still visible from the previous drop:
     * `write` only ever turns visibility on, never back off, and it writes a
     * transform for an unreleased body just the same. So every object jumped
     * to the top-left and sat there in a heap until its release timer came
     * round again.
     *
     * Carrying the physical state across fixes it at the source. Nothing
     * about a width change invalidates where an object has come to rest —
     * the resize handler in `step` already rescales positions to the new
     * arena — so the pile simply stays put and takes its new size. Only a
     * body that has no predecessor (first mount, or the object list actually
     * changing) starts at the origin, and it starts hidden and unreleased,
     * which is the case the origin was always meant for.
     *
     * State is matched by index AND by src, so a genuinely different object
     * arriving at a given slot gets a fresh body rather than inheriting the
     * previous one's position and rotation.
     */
    const prev = bodies.current;
    bodies.current = specs.map((spec, i) => {
      const old = prev[i];
      if (old && (old.spec.src ?? null) === (spec.src ?? null)) {
        return { ...old, spec };
      }
      return {
        spec,
        shape: discSilhouette(),
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        spin: 0,
        released: false,
        inside: false,
        asleep: false,
        held: false,
        rested: false,
        calm: 0,
        w: 0,
        h: 0,
        anchorX: 0,
        anchorY: 0,
        anchorT: 0,
        anchorMax: 0,
        parked: false,
        publishedRot: undefined,
      };
    });
    specs.forEach((spec, i) => {
      if (spec.grownSrc) {
        const g = new window.Image();
        g.src = spec.grownSrc;
        g.onload = () => {
          if (cancelled) return;
          const sil = measureSilhouette(g);
          if (sil && bodies.current[i]) bodies.current[i].grown = sil;
        };
      }
      if (!spec.src) return;
      const img = new window.Image();
      img.src = spec.src;
      img.onload = () => {
        if (cancelled) return;
        const s = measureSilhouette(img);
        if (!s || !bodies.current[i]) return;
        shapeCache.current.set(spec.src!, s);
        bodies.current[i].shape = seated(s, spec.pivotDy ?? 0);
        bodies.current[i].mask = buildMask(img, spec.src!);
        bodies.current[i].maskDy = spec.pivotDy ?? 0;
      };
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specKey]);

  useEffect(() => {
    const box = arenaRef.current;
    if (!box || !enabled) return;

    const armedAt = performance.now() + armDelay;
    let raf: number | null = null;
    let lastTs: number | null = null;
    /* See the note in `step`. Seeded synchronously so the first frame has a
       size to work with however the observer is scheduled. */
    let pendingRect: { width: number; height: number } | null =
      box.getBoundingClientRect();
    let needMeasure = true;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        const bb = e.borderBoxSize?.[0];
        pendingRect = bb
          ? { width: bb.inlineSize, height: bb.blockSize }
          : { width: e.contentRect.width, height: e.contentRect.height };
      }
      needMeasure = true;
    });
    ro.observe(box);
    /* See `tuck` in DropSpec. */
    let tuck:
      | { moves: { i: number; from: number; to: number }[]; t: number; ms: number }
      | null = null;
    let tuckDone = false;

    /** Layout-derived size of one body. Transform-independent. */
    const measure = (b: Body, i: number) => {
      const el = els.current[i];
      if (!el) return;
      b.w = el.offsetWidth;
      b.h = el.offsetHeight;
    };

    /* Screen-space extents from the pivot, in the silhouette's own frame.
     * There is no `up`: the arena has no ceiling, because an object still
     * falling in is legitimately above it. */
    const extents = (b: Body) => {
      /* THE SIDES HOLD IT BY THE SIZE IT WILL GROW TO, the floor by the
         size it is. A mark whose outline follows its picture (see
         `setShape`) spends the drop as its opening frame, and with the
         walls measuring that frame the sun rolled on until its 78px dot
         met the edge — leaving its finished self, four times as wide, 108px
         over the side of the header. What it is RESTING on has to stay the
         frame you can actually see, or it would hang above the rule by the
         difference. */
      const g = b.grown ?? b.shape;
      /* The grown outline is measured about its own pivot, which is not
         where this body is being held. Carry the offset across, turned into
         screen space with the body. */
      const rad = (b.rot * Math.PI) / 180;
      const ox = (g.pivot.x - b.shape.pivot.x) * b.w;
      const oy = (g.pivot.y - b.shape.pivot.y) * b.h;
      const sx = ox * Math.cos(rad) - oy * Math.sin(rad);
      return {
        right: supportAt(g.support, 0 - b.rot) * b.w + sx,
        down: supportAt(b.shape.support, 90 - b.rot) * b.w,
        left: supportAt(g.support, 180 - b.rot) * b.w - sx,
        // Only the ceiling asks for this — see the note there.
        up: supportAt(b.shape.support, 270 - b.rot) * b.w,
      };
    };

    /* How far the body reaches toward ANOTHER BODY in a screen-space
     * direction, in px. This is the OUTLINE distance (radius), not the
     * support function — 2026-08-23, Noah: "it would be good if the bounding
     * area for each shape was closer to its actual perimeter." Support is
     * the convex hull's reach, so the empty middle of the ampersand and the
     * notch under the hammer's head both behaved as solid, holding every
     * neighbour off at arm's length. Deliberately NOT used against the floor
     * or the walls, which still ask `extents()` for the support function:
     * there, the extreme point is the whole question, and erring short would
     * drop an object through the rule. */
    const reach = (b: Body, deg: number) => radiusAt(b.shape.radius, deg - b.rot) * b.w;

    /** How long the tuck takes PER PIXEL of the longest move in it, and the
     *  floor and ceiling on that. A fixed duration made a long slide streak
     *  and a short one twitch; holding the SPEED roughly constant makes both
     *  read as the same gesture. And how far the tuck may ever move a body,
     *  as a fraction of the arena's width. A mark with nothing within a seventh
     *  of the header of it is not beside a pile at all, and walking it
     *  across open floor to find company would be a bigger lie than the
     *  gap. See `tuck` in DropSpec. */
    const TUCK_MS_PER_PX = 2.4;
    const TUCK_MS_MIN = 220;
    const TUCK_MS_MAX = 700;
    const TUCK_MAX_FRACTION = 0.14;
    /** How far a body may be pushed into the one behind it to close the gap
     *  in front of it, as a fraction of its own width. The shapes in this
     *  pile already overlap each other by a median of 16 to 24px, so a
     *  little more reads as the same pile — but without a ceiling the hole
     *  would just move one place along the row. */
    const TUCK_OVERLAP_LICENCE = 0.22;

    /** Everything let go, and everything asleep. */
    const everyBodyParked = () => {
      const list = bodies.current;
      if (!list.length) return false;
      for (const b of list) if (!b.released || b.held || !b.asleep) return false;
      return true;
    };

    /**
     * The moves that close the daylight around the tucking body, or null if
     * there is none to close.
     *
     * Two moves at most, and in this order: the mark slides until it touches
     * whichever neighbour is nearer, and then the neighbour on its FAR side
     * slides up to meet it. The second move is what the first round of this
     * was missing — tucking the mark alone buys contact on one side and
     * widens the other by the same distance, which is still a mark with a
     * hole beside it. Measured over five loads each, mark tucked and nothing
     * else moved: the sun had 114px of open floor on its far side, the heart
     * 89 and 191.
     *
     * DISTANCE HERE IS THE DISTANCE THE PHYSICS USES — outline to outline
     * along the line between the two bodies, the same quantity the contact
     * pass resolves — and not the gap between their ink COLUMNS. The column
     * measure is what the QA scripts print and it lies about exactly the
     * case being complained about: a tree whose canopy overhangs the sun
     * shares columns with it while leaving plain white at the sun's own
     * level, and the first version of this read that as "touching" and left
     * it alone. There is no closed form for how far to slide, because reach
     * changes with the angle as the body moves, so each move is found by
     * bisection on the real clearance.
     */
    const planTuck = () => {
      const list = bodies.current;
      const me = list.findIndex((b) => b.spec.tuck);
      if (me < 0 || arena.current.w <= 0) return null;
      const mark = list[me];
      if (mark.w <= 0) return null;
      const others = list.filter((c, i) => i !== me && c.released && c.w > 0);
      if (!others.length) return null;

      /** Outline-to-outline clearance between a body placed at (x,y) and c. */
      const clear = (b: Body, x: number, y: number, c: Body, cx: number) => {
        const dx = cx - x;
        const dy = c.y - y;
        const d = Math.hypot(dx, dy);
        if (d < 1e-3) return -Infinity;
        const towards = (Math.atan2(dy, dx) * 180) / Math.PI;
        return d - reach(b, towards) - reach(c, towards + 180);
      };
      /** ...against everything, or against everything but one. */
      const nearest = (b: Body, x: number, y: number, skip?: Body) => {
        let m = Infinity;
        for (const c of others) {
          if (c === skip || c === b) continue;
          const g = clear(b, x, y, c, c.x);
          if (g < m) m = g;
        }
        return m;
      };
      /** The largest step in `dir` that keeps `f` at or above `floor`. */
      const travel = (f: (t: number) => number, cap: number, floor: number) => {
        if (f(0) <= floor) return 0;
        if (f(cap) > floor) return cap;
        let lo = 0;
        let hi = cap;
        for (let k = 0; k < 24; k++) {
          const mid = (lo + hi) / 2;
          if (f(mid) > floor) lo = mid;
          else hi = mid;
        }
        return lo;
      };

      const cap = TUCK_MAX_FRACTION * arena.current.w;
      const stepFor = (dir: -1 | 1) =>
        travel((t) => nearest(mark, mark.x + dir * t, mark.y), cap, 0);
      const stepL = stepFor(-1);
      const stepR = stepFor(1);
      /* Nothing within reach on either side: it is standing on its own in
         the open and dragging it across the floor to find company would be a
         bigger lie than the gap. */
      if (stepL >= cap && stepR >= cap) return null;

      const moves: { i: number; from: number; to: number }[] = [];
      const dir: -1 | 1 = stepL <= stepR ? -1 : 1;
      const step = dir < 0 ? stepL : stepR;
      const markX = mark.x + dir * step;
      if (step >= 2) moves.push({ i: me, from: mark.x, to: markX });

      /* THE FAR SIDE CLOSES UP BEHIND IT. The nearest body the other way,
         brought in until it touches the mark where it now stands. It is
         allowed to end up deeper into whatever is behind IT — the shapes in
         this pile already overlap each other — but only so far, or the hole
         would simply move one place along the row. */
      let far: Body | null = null;
      let farGap = Infinity;
      for (const c of others) {
        if ((c.x - mark.x) * dir >= 0) continue; // on the side we came from
        const g = clear(mark, markX, mark.y, c, c.x);
        if (g < farGap) {
          farGap = g;
          far = c;
        }
      }
      if (far && farGap > 2) {
        const back: -1 | 1 = dir < 0 ? 1 : -1; // toward the mark
        const f = far;
        const toMark = travel(
          (t) => clear(f, f.x + back * t, f.y, mark, markX),
          cap,
          0
        );
        const licence = f.w * TUCK_OVERLAP_LICENCE;
        const toRest = travel((t) => nearest(f, f.x + back * t, f.y, mark), cap, -licence);
        const u = Math.min(toMark, toRest);
        if (u >= 2) moves.push({ i: list.indexOf(f), from: f.x, to: f.x + back * u });
      }
      return moves.length ? moves : null;
    };

    /** The circle that encloses the body. Used only to weigh one body against
     *  another, where all that matters is that a big thing outranks a small
     *  one — not for deciding whether they are touching. */
    const bound = (b: Body) => {
      /* OF THE GROWN OUTLINE. A mark being drawn is one object throughout;
         it does not get lighter because less of it has been drawn yet. Mass
         here is area, so without this the sun weighed a twentieth of itself
         while it was a dot and the first clay shape to land near it shoved
         it across the header. */
      const sup = (b.grown ?? b.shape).support;
      let m = 0;
      for (let i = 0; i < sup.length; i++) {
        if (sup[i] > m) m = sup[i];
      }
      return m * b.w;
    };

    /**
     * GRAVITY ACTUALLY PULLS ON THE SHAPE NOW, not just on its position.
     *
     * 2026-08-23, Noah: "there isn't a proper sense of gravity or balance.
     * For example, some objects can stand straight up when real life physics
     * would dictate them to roll on their side."
     *
     * He was describing a real gap rather than a tuning problem: nothing in
     * this solver ever applied TORQUE. `rot` only ever integrated `spin`,
     * and `spin` only came from the random kick at release and whatever the
     * angular drag had not yet removed. So however a body happened to be
     * oriented when its downward motion stopped was simply how it stayed —
     * balanced on one corner of a hammer head, an exclamation mark stood on
     * end. Landing upright was as likely as landing any other way, which is
     * exactly what "no sense of gravity or balance" looks like.
     *
     * The physics of it is the support-polygon test, and it needs the
     * contact to be a REGION, not a distance — which is what the hull is
     * carried for (see silhouette.ts). Rotate the hull into screen space,
     * take the points sitting on the floor, and their horizontal span is
     * what the body is standing on. The centre of mass is the pivot, i.e.
     * the origin of this frame. If the CoM's x falls inside that span the
     * body is genuinely stable and gets NO torque — a hammer lying on its
     * side stays lying on its side. If it falls outside, gravity has a
     * moment arm about the nearest contact and the body tips that way,
     * which is the whole "roll onto its side" behaviour.
     *
     * `-nearest` is the signed moment arm: with the screen's y pointing down
     * a positive `rot` is clockwise, and a CoM to the LEFT of its support
     * (nearest > 0) has to fall counter-clockwise, hence the negation.
     *
     * NARROW BASES GIVE WAY FASTER (the `lever` term). A tall thing balanced
     * on a small foot is only technically stable — any disturbance at all
     * topples it, and a reader expects it to have fallen already. Scaling
     * the torque by how tall the CoM stands relative to the width of the
     * foot reproduces that without special-casing anything: a wide, flat
     * object barely responds, a tall one on a point goes over decisively.
     *
     * TOPPLE_DEADBAND is what keeps this from becoming the next source of
     * "some of the items are still trying to move or adjust slightly": below
     * a moment arm of a couple of percent of the body's width, the body is
     * balanced as far as anyone can see and the torque is simply not
     * applied, so a settled pile has nothing left driving it.
     */
    /**
     * Is something holding this body up on the side it wants to fall toward?
     *
     * `dirX` is where the TOP of the body is heading: -1 for a fall to the
     * left, +1 to the right. A neighbour it is already touching on that side
     * — or the arena wall — is carrying part of its weight, and the body is
     * genuinely stable leaning on it, exactly as a plank propped against a
     * crate is.
     *
     * This has to exist because topple() reads the support span off the
     * FLOOR contact alone, which is only the whole story for a body standing
     * by itself. Without it, anything resting against a neighbour has a
     * centre of mass sitting outside its own little footprint — correctly,
     * because the neighbour is holding the rest — and the torque drove it
     * into the thing propping it, forever: the contact pushed back, the
     * torque re-applied next frame, and the body could never sleep because
     * applying torque un-sleeps it. Measured on valley-strong before this
     * check existed: one body oscillated 2-5px and up to 2.9deg indefinitely,
     * still going at 46 seconds, while every other page had settled to
     * 0.00px. That is precisely Noah's "items are still trying to move or
     * adjust slightly."
     */
    const propped = (b: Body, dirX: number, list: Body[]) => {
      for (const c of list) {
        if (c === b || !c.released) continue;
        const dx = c.x - b.x;
        const dy = c.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < 1e-4) continue;
        if (Math.sign(dx) !== dirX) continue; // not on the side it's falling
        if (dy < -b.h * 0.25) continue; // hanging above: not holding anything up
        const towards = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (d <= reach(b, towards) + reach(c, towards + 180) + PROP_TOLERANCE) return true;
      }
      const { left, right } = extents(b);
      if (dirX < 0 && b.x - left <= PROP_TOLERANCE) return true;
      if (dirX > 0 && b.x + right >= arena.current.w - PROP_TOLERANCE) return true;
      return false;
    };

    const topple = (b: Body, h: number, list: Body[]) => {
      if (b.spec.spin === false) return; // the hero icon stays upright
      /* NOT ONCE THE WATCHDOG HAS PUT IT DOWN — see `parked`. This is the
         same shape of problem propped() was written for, one step further
         out: there, the torque fought a neighbour for ever; here it fights
         the watchdog, winning the frame after every park. A body that is
         rocking and getting nowhere has to be allowed to stop. */
      if (b.parked) return;
      const hull = b.shape.hull;
      if (hull.length < 6) return;
      const rad = (b.rot * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      let lowest = -Infinity;
      for (let i = 0; i < hull.length; i += 2) {
        const sy = hull[i] * sin + hull[i + 1] * cos;
        if (sy > lowest) lowest = sy;
      }
      // Everything within a hair of the lowest point is "on the floor".
      const band = CONTACT_BAND;
      let minX = Infinity;
      let maxX = -Infinity;
      for (let i = 0; i < hull.length; i += 2) {
        const sx = hull[i] * cos - hull[i + 1] * sin;
        const sy = hull[i] * sin + hull[i + 1] * cos;
        if (sy >= lowest - band) {
          if (sx < minX) minX = sx;
          if (sx > maxX) maxX = sx;
        }
      }
      if (!isFinite(minX)) return;

      // Nearest point of the support span to the centre of mass (at x=0).
      const nearest = minX > 0 ? minX : maxX < 0 ? maxX : 0;
      if (nearest === 0) return; // balanced: nothing to do
      if (Math.abs(nearest) < TOPPLE_DEADBAND) return;

      // Leaning on a neighbour or a wall is a stable pose, not an unbalanced
      // one — see propped(). `nearest > 0` means the centre of mass hangs off
      // to the LEFT of the foot, so that is the way it goes over.
      if (propped(b, nearest > 0 ? -1 : 1, list)) return;

      // How precarious the pose is: CoM height over half the foot's width.
      const half = Math.max((maxX - minX) / 2, TOPPLE_DEADBAND);
      const lever = Math.min(MAX_TOPPLE_LEVER, Math.max(lowest, 0) / half);
      const dir = -Math.sign(nearest);
      // Already going over fast enough — let it fall, don't drive it.
      if (b.spin * dir >= TOPPLE_MAX_SPIN) return;
      b.spin += -nearest * lever * TOPPLE_GAIN * h;
      b.asleep = false;
      b.calm = 0;
    };

    /* A body has come to rest for the first time since it was released.
       Called from both places sleep is granted — the speed test and the
       settle watchdog — because either can be the one that catches a given
       object, and the caller wants the moment it stops moving however it
       got there. */
    const settled = (b: Body) => {
      if (b.rested || !b.released) return;
      b.rested = true;
      const i = bodies.current.indexOf(b);
      if (i >= 0) onRestRef.current?.(i);
    };

    const write = (b: Body, i: number) => {
      const el = els.current[i];
      if (!el) return;
      // Nothing paints until the physics has placed it; the markup starts
      // hidden so an object can't flash at the arena's top-left corner for
      // the frame before its first step.
      //
      // And nothing MOVES until then either. Writing a transform for a body
      // the physics has not placed yet puts it at the arena's origin, which
      // is only invisible while the element still happens to be hidden — the
      // line below turns visibility on and never turns it back off, so once
      // an object has dropped, any later unreleased frame would park it in
      // the top-left corner in plain sight. That was the resize bug; the
      // state now carries across (see the specKey effect), and this makes
      // the corner unreachable rather than merely unvisited.
      if (!b.released) return;
      if (el.style.visibility !== "visible") el.style.visibility = "visible";
      /* A SLEEPING BODY WRITES NOTHING. Assigning the same string to
         `style.transform` still invalidates the element, and most of the
         life of this page is ten bodies asleep in a row. See the note on
         the observer in `step`. */
      const origin = `${(b.shape.pivot.x * 100).toFixed(2)}% ${(
        b.shape.pivot.y * 100
      ).toFixed(2)}%`;
      const pose = `translate(${b.x - b.shape.pivot.x * b.w}px, ${
        b.y - b.shape.pivot.y * b.h
      }px) rotate(${b.rot}deg)`;
      if (origin !== b.wroteOrigin) {
        b.wroteOrigin = origin;
        el.style.transformOrigin = origin;
      }
      if (pose !== b.wrotePose) {
        b.wrotePose = pose;
        el.style.transform = pose;
      }
      /* The pose, for the picture inside to read. A custom property because
         it INHERITS: whatever is rendered in this body sees it without
         having to walk up the DOM looking for the element the physics owns.
         Only the mark uses it — see firstGroundedFrame in lib/frameGround,
         which needs the angle to tell whether the frame it is about to paint
         has anything under it. Rounded to a degree: this runs every step of
         every body, and the reader of it buckets far more coarsely than
         that. */
      const rot = Math.round(b.rot);
      if (rot !== b.publishedRot) {
        b.publishedRot = rot;
        el.style.setProperty("--nc-body-rot", String(rot));
      }
    };

    /* Start ABOVE the arena, high enough that the drop reads as a fall from
     * off-screen rather than as an object popping in just over the rule. */
    const release = (b: Body) => {
      b.released = true;
      b.asleep = false;
      b.x = b.spec.x * arena.current.w;
      b.y = -arena.current.h * dropFrom - Math.random() * arena.current.h * dropFrom * 0.45;
      b.vx = 0;
      b.vy = 0;
      b.rot = 0;
      b.spin = b.spec.spin === false ? 0 : (Math.random() - 0.5) * 90;
      // Start the watchdog from where the body actually is, not from (0,0),
      // which would read as a huge jump on its first frame and is also the
      // corner this field spent a while learning not to put things in.
      b.anchorX = b.x;
      b.anchorY = b.y;
      b.anchorT = 0;
      b.anchorMax = 0;
      b.parked = false;
    };

    const substep = (h: number) => {
      const list = bodies.current;
      const g = arena.current.h * GRAVITY_PER_HEIGHT;
      const { x: gx, y: gy } = gravityDir.current;

      for (const b of list) {
        if (!b.released || b.held || b.asleep) continue;
        b.vx += g * gx * h;
        b.vy += g * gy * h;
        const drag = Math.max(0, 1 - AIR_DRAG * h);
        b.vx *= drag;
        b.vy *= drag;
        b.spin *= Math.max(0, 1 - ANGULAR_DRAG * h);
        b.x += b.vx * h;
        b.y += b.vy * h;
        if (b.spec.spin !== false) b.rot += b.spin * h;
      }

      for (let pass = 0; pass < PASSES; pass++) {
        /* Bodies first, then walls: the walls get the last word, so an
         * object shoved sideways by a neighbour can never be left resting
         * outside the arena at the end of a step. */
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          if (!a.released) continue;
          for (let j = i + 1; j < list.length; j++) {
            const c = list[j];
            if (!c.released) continue;
            // Once a PAIR has both settled, leave their positions alone.
            // Noah: "there can sometimes be a jittering or restlessness to
            // the icons in the header... ensure there's not a glitchy
            // jitter when the objects come to rest." The overlap push below
            // only removes SEPARATION (0.7) of an overlap per pass, by
            // design, so a resting pile — which always carries a residual
            // sub-pixel overlap the walk never quite zeroes — got that same
            // small correction reapplied forever, every frame, with nothing
            // ever damping it (the push writes straight to position, not
            // velocity). Two bodies that are each already asleep and not
            // being dragged have nothing left to resolve; skipping them is
            // what makes a settled pile actually stop, rather than
            // perpetually re-settling by an imperceptible amount forever. A
            // pair where EITHER side is still moving, newly landing, or
            // held is unaffected — it keeps pushing a sleeping neighbour
            // exactly as before.
            if (a.asleep && !a.held && c.asleep && !c.held) continue;
            let dx = c.x - a.x;
            let dy = c.y - a.y;
            let d = Math.hypot(dx, dy);
            if (d < 1e-4) {
              dx = 0;
              dy = -1;
              d = 1;
            }
            // Each shape's own outline toward the other, not a circle round
            // it — see reach().
            const towards = (Math.atan2(dy, dx) * 180) / Math.PI;
            const overlap = reach(a, towards) + reach(c, towards + 180) - d - OVERLAP_SLOP;
            if (overlap <= 0) continue;

            /* A CONTACT BETWEEN TWO SLEEPING BODIES IS FINISHED WITH
             * (2026-08-31). Noah: "reduce fidgeting."
             *
             * This is what kept a pile alive indefinitely. The resolution
             * below wakes both bodies for ANY overlap at all, and a stack
             * always has one: SEPARATION is under 1, so the push never fully
             * closes the gap it is correcting. So a settled body would sleep,
             * be woken by its neighbour's contact on the very next substep,
             * spend REST_TIME accumulating calm, sleep again, and be woken
             * again — and every one of those waking intervals is another dose
             * of gravity integrated and then corrected away. Measured on
             * /work/sprouts-farmers-market, that cycle never stopped: about
             * 47px of total travel per second, still going twelve seconds
             * after the drop, while pages whose objects happen to rest
             * directly on the floor reached a true 0.00.
             *
             * Skipping the whole contact is safe here in a way it was NOT in
             * the version recorded above RESTING_OVERLAP, which skipped for
             * any shallow overlap between two SLOW bodies and made piles
             * sink: a slow body is still awake, still integrating gravity,
             * so removing its support let it fall. An ASLEEP body does not
             * integrate anything. There is nothing to support and nothing to
             * correct, so leaving the pair completely alone is exactly right,
             * and it costs the drift the other attempt hit — a sleeping body
             * receiving a push it can never counteract.
             *
             * Anything that disturbs the pile — a drag, a resize, a late
             * arrival landing on it — wakes a body by another route, and the
             * moment either side is awake this contact resolves normally
             * again and wakes its neighbour with it. */
            if (!a.held && !c.held && a.asleep && c.asleep) continue;
            const nx = dx / d;
            const ny = dy / d;
            /* A SLEEPING BODY IS GROUND, NOT A PARTICIPANT (2026-08-31).
             *
             * This is what finally stopped the fidgeting, and the reason the
             * earlier attempts above could not. A settled body would be
             * parked, its still-awake neighbour's contact would wake it on
             * the very next substep, the two would shove each other a pixel
             * or two, and it would park again — a cycle with no end. Traced
             * on /work/corita-art-center: one icon oscillating between
             * x=631.3 and x=633.3, y and rotation frozen, still going twelve
             * seconds after the drop.
             *
             * Every real solver treats a sleeping body as static, and that is
             * all this does. When one side is asleep the whole correction is
             * applied to the other one and the sleeper is neither moved nor
             * woken, so the awake body resolves against it exactly as it
             * would against the floor, comes to rest, and is parked by the
             * watchdog in turn. Then both are asleep, the contact is skipped
             * outright, and the pile is genuinely finished.
             *
             * Note this is NOT the same as skipping the push, which was tried
             * and made piles sink: the correction is still applied at full
             * strength, just all of it to the body that can still move. */
            /* Two things must still be able to disturb a settled pile, or
             * "static" would mean "frozen for good":
             *
             *   A DRAG. Noah can pick these up and move them, and shoving one
             *   into a pile has to shove the pile. A held body's position is
             *   overwritten by the pointer every frame, so if its sleeping
             *   neighbour were static the whole correction would go to the
             *   held body and be immediately discarded — the pile would sit
             *   there and let itself be drawn through. So no body is static
             *   while either side of the contact is being held.
             *
             *   A REAL COLLISION. Something arriving at speed should scatter
             *   what it lands on. Below PAIR_REST_SPEED a contact is gravity
             *   settling, which is the case this whole mechanism exists to
             *   quieten; above it, wake the sleeper and let it be hit. */
            const closing = -((c.vx - a.vx) * (dx / d) + (c.vy - a.vy) * (dy / d));
            const disturbed = a.held || c.held || closing > PAIR_REST_SPEED;
            const aStatic = !disturbed && a.asleep && !a.held;
            const cStatic = !disturbed && c.asleep && !c.held;
            if (disturbed) {
              if (!a.held) {
                a.asleep = false;
                a.parked = false;
              }
              if (!c.held) {
                c.asleep = false;
                c.parked = false;
              }
            }

            // Mass by area, so a big object shoulders a small one aside.
            const ra = bound(a);
            const rb = bound(c);
            const ma = a.held ? 0 : ra * ra;
            const mc = c.held ? 0 : rb * rb;
            const total = ma + mc;
            if (total <= 0) continue;
            const push = overlap * SEPARATION;
            /* A shallow overlap between two slow bodies is a pile at rest, and
             * the sideways part of resolving it is what slides one off the
             * other. The vertical part stays at full strength — it is the
             * support, and removing it makes the pile sink instead of settle
             * (see the note at RESTING_OVERLAP). Held bodies are excluded:
             * while someone is dragging one, every contact is live again. */
            /* "SIDEWAYS" MEANS ACROSS GRAVITY, NOT ACROSS THE SCREEN
             * (2026-08-31).
             *
             * This suppression used to zero the push's X component, and X is
             * only the sideways direction while gravity points straight down.
             * With tilt on, gravity has a permanent horizontal component — and
             * that is the exact direction this code had just switched off. So
             * a resting body was pulled sideways by gravity with nothing
             * positional resisting it, sank into its neighbour until it broke
             * the speed or overlap threshold below, got the FULL push back in
             * one frame, was thrown clear, slowed, dropped under the threshold
             * again, and started over. Measured on socal-earth: an icon
             * oscillating between (219,722) and (229,732) indefinitely — a
             * 14px buzz, which is RESTING_OVERLAP, because that is the
             * threshold it was bouncing off.
             *
             * Splitting along gravity instead fixes the direction. With
             * gravity straight down the projection is exactly the old
             * arithmetic — along = pushY, perpendicular = pushX — so desktop
             * is unchanged to the digit, which is the point. */
            const gLen = Math.hypot(gx, gy);
            const ux = gLen > 1e-4 ? gx / gLen : 0;
            const uy = gLen > 1e-4 ? gy / gLen : 1;

            /* AND IT RAMPS, RATHER THAN SWITCHING.
             *
             * The test below was a hard boolean, so the sideways push jumped
             * between full and nothing the instant a body crossed 18px/s or
             * 14px of overlap. A discontinuity in a feedback loop is how you
             * build an oscillator: whichever side of the line the body lands
             * on pushes it back over. Ramping across a band means a contact
             * that is nearly at rest keeps nearly none of its sideways push
             * and one that is clearly moving keeps all of it, with no edge to
             * bounce off. */
            const pairSpeed = Math.max(
              Math.hypot(a.vx, a.vy),
              Math.hypot(c.vx, c.vy)
            );
            const live =
              a.held || c.held
                ? 1
                : Math.max(
                    ramp(overlap, RESTING_OVERLAP, RESTING_OVERLAP * 2),
                    ramp(pairSpeed, SLEEP_SPEED, SLEEP_SPEED * 2.5)
                  );
            const slide = RESTING_SLIDE + (1 - RESTING_SLIDE) * live;

            const rawX = nx * push;
            const rawY = ny * push;
            const along = rawX * ux + rawY * uy;
            const perpX = rawX - along * ux;
            const perpY = rawY - along * uy;
            const pushX = along * ux + perpX * slide;
            const pushY = along * uy + perpY * slide;

            /* The velocity half of the same idea — see RESTING_GRIP. `grip`
             * is 1 for a pair fully at rest and 0 for one clearly in motion,
             * so a thrown object slides over a pile exactly as before and
             * only a settled one is held. */
            const grip = (1 - live) * RESTING_GRIP;
            if (grip > 0 && !a.held && !c.held) {
              // Tangent to the contact normal.
              const tx = -ny;
              const ty = nx;
              const rel = (c.vx - a.vx) * tx + (c.vy - a.vy) * ty;
              const j = rel * grip;
              if (aStatic) {
                c.vx -= j * tx;
                c.vy -= j * ty;
              } else if (cStatic) {
                a.vx += j * tx;
                a.vy += j * ty;
              } else {
                a.vx += j * tx * (mc / total);
                a.vy += j * ty * (mc / total);
                c.vx -= j * tx * (ma / total);
                c.vy -= j * ty * (ma / total);
              }
            }
            if (aStatic) {
              c.x += pushX;
              c.y += pushY;
            } else if (cStatic) {
              a.x -= pushX;
              a.y -= pushY;
            } else {
              a.x -= pushX * (mc / total);
              a.y -= pushY * (mc / total);
              c.x += pushX * (ma / total);
              c.y += pushY * (ma / total);
            }
            // This is a REAL, currently-unresolved overlap being acted on —
            // a body whose position just moved because of it is not at
            // rest, whatever its stored velocity says. Missing this was the
            // actual cause of the "jittering or restlessness" Noah flagged:
            // an ASLEEP body sitting next to a still-active neighbour kept
            // getting silently repositioned by this push every pass — sep
            // (the two bodies' relative velocity) is often ~0 for a body
            // that's merely sitting in an overlapping pile rather than
            // approaching, so the velocity-impulse branch below, and its
            // `asleep = false`, never ran — while `write()` still applies
            // the new x/y every frame regardless of the asleep flag,
            // producing visible motion nothing marked as "still settling."
            if (!a.held && !aStatic) a.asleep = false;
            if (!c.held && !cStatic) c.asleep = false;

            const rvx = c.vx - a.vx;
            const rvy = c.vy - a.vy;
            const sep = rvx * nx + rvy * ny;
            if (sep < 0) {
              // PAIR_REST_SPEED, the body-body equivalent of WALL_REST_SPEED
              // below: without it, a body resting ON TOP OF ANOTHER (rather
              // than directly on the floor) never had anything to damp it.
              // Gravity adds a little velocity toward its support every
              // single substep, and PAIR_RESTITUTION bounced a fraction of
              // that straight back every time — a steady-state micro-bounce
              // that never converges to exactly zero, which is what Noah
              // saw as "jittering or restlessness... when the objects come
              // to rest." Below this speed the response is fully inelastic
              // (0 restitution) instead: gravity's tiny nudge is absorbed
              // outright rather than partially reflected, so a supported
              // body's relative velocity can actually reach zero and stay
              // there. Above it, a real collision still bounces normally.
              const restitution = Math.abs(sep) < PAIR_REST_SPEED ? 0 : PAIR_RESTITUTION;
              // A sleeping body is ground here too: infinite mass, so it
              // absorbs the collision without taking any of it.
              const invA = aStatic ? 0 : 1 / (ma || 1);
              const invC = cStatic ? 0 : 1 / (mc || 1);
              const invSum = invA + invC;
              if (invSum <= 0) continue;
              const jimp = (-(1 + restitution) * sep) / invSum;
              if (!a.held && !aStatic) {
                a.vx -= jimp * nx * invA;
                a.vy -= jimp * ny * invA;
                a.asleep = false;
              }
              if (!c.held && !cStatic) {
                c.vx += jimp * nx * invC;
                c.vy += jimp * ny * invC;
                c.asleep = false;
              }

              /* FRICTION ACROSS THE CONTACT — see PAIR_FRICTION. Without
               * this, the impulse above is purely along the normal and two
               * touching bodies slide past each other as if greased, which
               * is why an icon landing on another crept off the side of it
               * instead of staying put. The tangent is the normal turned a
               * quarter turn; the impulse opposes whatever relative motion
               * runs along it, clamped Coulomb-style to a fraction of the
               * normal impulse so the grip is proportional to how hard the
               * two are pressed together. */
              const tx = -ny;
              const ty = nx;
              const vt = rvx * tx + rvy * ty;
              if (vt !== 0) {
                const jt = -vt / invSum;
                const maxF = PAIR_FRICTION * Math.abs(jimp);
                const jtc = Math.max(-maxF, Math.min(maxF, jt));
                if (!a.held && !aStatic) {
                  a.vx -= jtc * tx * invA;
                  a.vy -= jtc * ty * invA;
                }
                if (!c.held && !cStatic) {
                  c.vx += jtc * tx * invC;
                  c.vy += jtc * ty * invC;
                }
              }
            }
          }
        }

        for (const b of list) {
          if (!b.released) continue;
          const { right, down, left, up } = extents(b);
          const idle = b.asleep && !b.held;

          if (b.x < left) {
            b.x = left;
            if (!idle && Math.abs(b.vx) > WALL_REST_SPEED) {
              b.vx = Math.abs(b.vx) * RESTITUTION;
            } else b.vx = 0;
          } else if (b.x > arena.current.w - right) {
            b.x = arena.current.w - right;
            if (!idle && Math.abs(b.vx) > WALL_REST_SPEED) {
              b.vx = -Math.abs(b.vx) * RESTITUTION;
            } else b.vx = 0;
          }

          /* A CEILING, BUT ONLY ONCE THE BODY IS INSIDE (2026-08-25).
           *
           * There was none, for a good reason: an object still falling in is
           * legitimately above the arena, and clamping it there would leave
           * it sitting on the top edge instead of dropping through.
           *
           * Tilt gives it somewhere to go, though. Noah: "If the phone is
           * titled up, they'll hit the top of the screen" — and with gravity
           * pointing at the top and nothing to stop them, measured, they left
           * through it and kept going to y = -25000. So the ceiling switches
           * on per body the first time it is fully inside the arena, which
           * cannot happen before it has dropped in and cannot un-happen. */
          if (!b.inside && b.y - up >= 0) b.inside = true;
          if (b.inside && b.y - up < 0) {
            b.y = up;
            if (!idle && b.vy < -WALL_REST_SPEED) b.vy = -b.vy * RESTITUTION;
            else b.vy = 0;
          }

          if (b.y > arena.current.h - down) {
            b.y = arena.current.h - down;
            if (!idle && b.vy > WALL_REST_SPEED) b.vy = -b.vy * RESTITUTION;
            else b.vy = 0;

            if (!idle) {
              // NO ROLL-LOCK HERE, unlike useThrowable's single-object floor
              // contact — tying spin to floor-slide speed (`rollSpin =
              // vx/rEff`) is what was behind "there can sometimes be a
              // jittering or restlessness to the icons in the header," and
              // it took a while to find because it wasn't a tuning problem:
              // it was a genuine feedback loop, specific to this hook's
              // MULTI-body, IRREGULAR-shape case. Rotating the body changes
              // its support function's reach in every direction, which
              // changes how much it overlaps its neighbours, which changes
              // the collision response's vx, which the roll-lock feeds
              // straight back into spin — for a concave, lopsided icon (an
              // onion outline, a spinach leaf) that loop has no reason to
              // settle at a fixed point the way it does for a smooth
              // silhouette. Confirmed directly: with roll-lock active, an
              // 11-body header pile could still swing 50+ degrees after 20+
              // seconds sitting still, occasionally past 100px, across
              // several timed trials; with it removed and nothing else
              // touched, every trial settled to sub-pixel, sub-degree
              // residue. useThrowable is untouched — one object with no
              // neighbours to feed the loop has never shown this.
              b.vx *= Math.max(0, 1 - FLOOR_FRICTION_PER_SEC * h);
              // ...and the same for rotation — see FLOOR_SPIN_FRICTION_PER_SEC.
              b.spin *= Math.max(0, 1 - FLOOR_SPIN_FRICTION_PER_SEC * h);
            }
          }
        }
      }

      /* Gravity's TORQUE on whatever is resting on the floor — see topple().
       * Out here rather than in the pass loop above for the same reason the
       * sleep check is: this integrates into `spin`, and running it once per
       * PASS would apply three times the intended angular acceleration per
       * substep, against intermediate positions that the remaining passes
       * have not finished resolving yet. */
      for (const b of list) {
        if (!b.released || b.held || b.asleep) continue;
        const { down } = extents(b);
        if (b.y >= arena.current.h - down - CONTACT_EPS) topple(b, h, list);
      }

      /* SLEEP IS A FUNCTION OF THE BODY'S OWN SPEED, not of what it happens
       * to be touching. The check used to live only inside the floor-
       * contact branch above (inside the PASSES loop), which meant a body
       * resting on TOP OF ANOTHER BODY — the normal case partway up an
       * 11-icon pile, not touching the arena floor directly — could never
       * set `asleep` at all: gravity kept integrating into it every single
       * substep forever, each addition immediately soaked up by a fresh
       * body-body contact resolution, which is exactly the "jittering or
       * restlessness" Noah flagged, and it never stopped no matter how long
       * the pile sat still. Deliberately OUTSIDE the pass loop above and
       * run once per substep, not once per pass — inside it, `h` would
       * accumulate into `calm` three times too fast (PASSES=3) against
       * intermediate, not-yet-resolved velocities. A body genuinely in free
       * fall almost never trips this — gravity here is several thousand
       * px/s² at this arena's scale, so vy clears SLEEP_SPEED (9px/s)
       * within a couple of milliseconds of release — so this can't freeze
       * anything actually falling. REST_TIME requires the calm to hold for
       * a few consecutive substeps before sleeping, so one lucky near-zero
       * reading mid-motion doesn't false-positive it. */
      for (const b of list) {
        if (!b.released || b.held || b.asleep) continue;
        const calm =
          Math.abs(b.vx) < SLEEP_SPEED &&
          Math.abs(b.vy) < SLEEP_SPEED &&
          Math.abs(b.spin) < SLEEP_SPIN;
        if (!calm) {
          b.calm = 0;
          continue;
        }
        b.calm += h;
        if (b.calm >= REST_TIME) {
          b.vx = 0;
          b.vy = 0;
          b.spin = 0;
          b.asleep = true;
          b.calm = 0;
          settled(b);
        }
      }

      /* THE SETTLE WATCHDOG — see SETTLE_WATCHDOG_S. The pass above asks
       * whether a body is slow; this one asks whether it has actually gone
       * anywhere, which is the question the eye asks. A body creeping below
       * every speed threshold, or being nudged a third of a pixel at a time
       * by a neighbour it can never quite resolve against, satisfies the
       * first and fails this one. */
      for (const b of list) {
        if (!b.released || b.held || b.asleep) continue;
        /* JUDGE THE WHOLE WINDOW, NOT EACH INSTANT (2026-08-31).
         *
         * Noah: "the jitter or vibration or restlessness of the header icons
         * in mobile."
         *
         * This watchdog exists precisely to park a body that is busy going
         * nowhere — and it could not, because it restarted its own clock the
         * moment the body strayed further than `drift` (about a pixel) from
         * its anchor. A body oscillating two or three pixels crosses that
         * line on nearly every frame, so the timer was reset before it could
         * ever reach SETTLE_WATCHDOG_S. The one motion the watchdog was
         * written to catch was the one motion that switched it off.
         *
         * Traced on socal-earth: an icon stepping 348,727 348,726 348,728
         * 348,725 — x frozen, y sawtoothing under two pixels — still doing it
         * indefinitely, its watchdog reset on every step.
         *
         * So the test is now over the FULL window: where is the body now
         * compared with where it was 1.5s ago, and how far did it stray in
         * between? Buzzing in place scores near zero on both. Genuinely
         * travelling — falling, sliding, thrown — scores far above `escape`
         * within a fraction of that window, since gravity here is several
         * thousand px/s² and would carry a body across the whole arena, so
         * nothing that is actually moving can be frozen by this. */
        const drift = Math.max(0.5, b.w * SETTLE_DRIFT_FRACTION);
        const escape = Math.max(8, b.w * SETTLE_ESCAPE_FRACTION);
        const away = Math.hypot(b.x - b.anchorX, b.y - b.anchorY);
        if (away > b.anchorMax) b.anchorMax = away;
        b.anchorT += h;
        if (b.anchorT < SETTLE_WATCHDOG_S) continue;
        if (away <= drift && b.anchorMax <= escape) {
          b.vx = 0;
          b.vy = 0;
          b.spin = 0;
          b.asleep = true;
          b.calm = 0;
          b.anchorT = 0;
          b.anchorMax = 0;
          b.parked = true;
          settled(b);
        } else {
          // It went somewhere. Start a fresh window from where it is now.
          b.anchorX = b.x;
          b.anchorY = b.y;
          b.anchorT = 0;
          b.anchorMax = 0;
        }
      }
    };

    const step = (ts: number) => {
      raf = requestAnimationFrame(step);
      if (lastTs == null) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 1 / 30);
      lastTs = ts;

      /* THE ARENA'S SIZE IS OBSERVED, NOT READ EVERY FRAME (2026-11-29).
         2026-11-29, Noah: "on some of these, the page scroll is choppier."
         This used to be `box.getBoundingClientRect()` here, with
         `bodies.forEach(measure)` reading ten `offsetWidth`s right after —
         eleven forced layouts per frame, for the whole life of the page,
         long after the pile has gone to sleep. Interleaved with the
         transform writes below, and with a smooth-scroll library moving the
         page on the same frames, that is the textbook layout-thrash shape.
         A ResizeObserver answers the same question for nothing, and the
         sizes only ever change when the arena does: the bodies are sized in
         `--u`, off the arena's own width. */
      const r = pendingRect ?? { width: arena.current.w, height: arena.current.h };
      pendingRect = null;
      if (r.width > 0 && r.height > 0) {
        // RESIZE_EPS: getBoundingClientRect can report a fractional-px
        // difference between two consecutive frames with nothing on the
        // page actually resizing — ordinary sub-pixel layout rounding, more
        // visible here because the arena's box is sized off container-query
        // `--u` units. Rescaling on every such flicker moved EVERY body,
        // asleep or not, by a fraction of a pixel every frame — read live as
        // exactly the "jittering or restlessness" Noah flagged. A real
        // resize is at minimum a device-pixel's worth of change; requiring
        // that before rescaling stops the false positives without missing
        // an actual one.
        const RESIZE_EPS = 0.5;
        if (
          arena.current.w > 0 &&
          (Math.abs(r.width - arena.current.w) > RESIZE_EPS ||
            Math.abs(r.height - arena.current.h) > RESIZE_EPS)
        ) {
          // Keep the pile where it looks like it is when the window resizes:
          // everything is stored in px, and the arena is sized in --u, so a
          // width change moves every wall out from under the objects.
          const kx = r.width / arena.current.w;
          const ky = r.height / arena.current.h;
          for (const b of bodies.current) {
            b.x *= kx;
            b.y *= ky;
          }
        }
        arena.current = { w: r.width, h: r.height };
      }

      /* Sized off the arena, so they only change when it does — plus a
         sweep for anything that mounted since (its element is new, so its
         width is still zero). See the note on the observer above. */
      if (needMeasure || bodies.current.some((b) => b.w <= 0)) {
        bodies.current.forEach(measure);
        needMeasure = false;
      }

      const now = performance.now();
      for (const b of bodies.current) {
        if (!b.released && arena.current.w > 0 && b.w > 0 && now >= armedAt + b.spec.delay) {
          release(b);
        }
      }

      /* EASE GRAVITY, AND DECIDE ONCE A FRAME WHETHER THE PHONE MOVED.
         See the TILT_SLEW / TILT_WAKE note above. Untouched when tilt is off:
         gravityDir stays exactly {0, 1} and this whole block is skipped, so
         desktop keeps the physics it was tuned with. */
      if (tilt) {
        const g = gravityDir.current;
        const t = gravityTarget.current;
        const k = 1 - Math.exp(-TILT_SLEW_PER_SEC * dt);
        /* Deliberately NOT renormalised. The vector's LENGTH carries how much
           of gravity lies in the plane of the screen — a phone lying flat on a
           table has almost none, which is what makes the objects stop sliding
           when you put it down. Forcing it back to unit length would give a
           flat phone full gravity in whatever direction the noise last
           pointed. */
        gravityDir.current = { x: g.x + (t.x - g.x) * k, y: g.y + (t.y - g.y) * k };

        const w = gravityWake.current;
        const moved = Math.hypot(
          gravityDir.current.x - w.x,
          gravityDir.current.y - w.y
        );
        if (moved > TILT_WAKE) {
          gravityWake.current = { ...gravityDir.current };
          for (const b of bodies.current) {
            if (!b.held) {
              b.asleep = false;
              b.calm = 0;
              b.anchorT = 0;
              b.parked = false;
            }
          }
        }
      }

      const h = dt / SUBSTEPS;
      for (let s = 0; s < SUBSTEPS; s++) substep(h);

      /* THE TUCK — see `tuck` in DropSpec. At most once, after every body
         has been let go and every one of them is asleep. */
      if (!tuckDone && !tuck && everyBodyParked()) {
        const moves = planTuck();
        if (moves) {
          const far = Math.max(...moves.map((m) => Math.abs(m.to - m.from)));
          tuck = {
            moves,
            t: 0,
            ms: Math.min(TUCK_MS_MAX, Math.max(TUCK_MS_MIN, far * TUCK_MS_PER_PX)),
          };
        }
        tuckDone = true;
      }
      if (tuck) {
        if (tuck.moves.some((m) => bodies.current[m.i]?.held)) {
          tuck = null;
        } else {
          tuck.t = Math.min(1, tuck.t + (dt * 1000) / tuck.ms);
          /* Eased, over about the length of a settle. A jump would read as a
             glitch; a slide at the moment everything else stops reads as the
             last thing coming to rest. */
          const e = 1 - (1 - tuck.t) ** 3;
          for (const m of tuck.moves) {
            const b = bodies.current[m.i];
            if (!b) continue;
            b.x = m.from + (m.to - m.from) * e;
            // Asleep, and must not look to the watchdog like it strayed.
            b.anchorX = b.x;
          }
          if (tuck.t >= 1) tuck = null;
        }
      }

      bodies.current.forEach(write);
    };

    const pointerPos = (e: PointerEvent) => {
      const r = box.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const grabs = new Map<
      number,
      { body: Body; ox: number; oy: number; moved: boolean; samples: { x: number; y: number; t: number }[] }
    >();

    /**
     * GRAB WHAT YOU ARE POINTING AT, not whichever box the browser happened
     * to deliver the event to.
     *
     * Every object is an <img> in a rectangle, and most of that rectangle is
     * transparent — a pencil-drawn tree fills perhaps a third of its box.
     * The listener is per element, so the browser hands the event to the
     * topmost BOX under the pointer, which is routinely an object the
     * reader can see straight through.
     *
     * It became load-bearing when the mark moved behind the shapes
     * (2026-11-28): the mark is the one object a reader is most likely to
     * reach for, and anything overlapping it stole the grab — caught by
     * qa:objects, which found the Corita heart still playing while it was
     * supposedly being held.
     *
     * So: of the bodies whose OUTLINE actually contains the point, take the
     * frontmost, in the same order they are painted. `radius` is the
     * distance to the outline per bearing, which is the containment test
     * the silhouette already carries. If the point is inside nobody — the
     * reader clicked empty space inside some box — fall back to the element
     * that was clicked, which is the old behaviour.
     */
    const containsPoint = (b: Body, i: number, px: number, py: number) => {
      const el = els.current[i];
      if (!el || !b.released || b.w <= 0 || b.h <= 0) return false;
      const dx = px - b.x;
      const dy = py - b.y;
      const m = b.mask;
      if (m) {
        /* Into the artwork's own coordinates: undo the rotation the element
           carries about its pivot, then express the offset as a fraction of
           the box. The mask is of the RAW artwork while `shape.pivot` has
           the seating baked in (see `seated`), so that shift comes back off
           here — otherwise a seated frame is read a third of a canvas away
           from where it is painted. */
        const th = (b.rot * Math.PI) / 180;
        const cos = Math.cos(th);
        const sin = Math.sin(th);
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;
        const fx = b.shape.pivot.x + lx / b.w;
        const fy = b.shape.pivot.y - (b.maskDy ?? 0) + ly / b.h;
        if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return false;
        const mx = Math.min(m.w - 1, Math.floor(fx * m.w));
        const my = Math.min(m.h - 1, Math.floor(fy * m.h));
        /* A pointer is not a pixel. One cell either way is about 4px at the
           sizes these render at, which is what makes a thin pencil line
           grabbable at all. */
        for (let yy = my - 1; yy <= my + 1; yy++)
          for (let xx = mx - 1; xx <= mx + 1; xx++)
            if (xx >= 0 && yy >= 0 && xx < m.w && yy < m.h && m.bits[yy * m.w + xx])
              return true;
        return false;
      }
      /* No mask (the artwork has not decoded, or a tainted canvas): the
         outline is all there is. It over-claims a concave shape's empty
         middle, which is what the mask exists to fix. */
      const d = Math.hypot(dx, dy);
      if (d < 1e-3) return true;
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      return d <= radiusAt(b.shape.radius, deg - b.rot) * b.w;
    };

    /** Body indices from frontmost to backmost, matching how they paint.
     *  Within a layer the later body is in front, which is document order;
     *  between layers the higher z-index is. Hit testing has to agree with
     *  paint order or a reader grabs something they cannot see. */
    const paintLayer = (i: number) => {
      const spec = bodies.current[i].spec;
      return spec.layer ?? (spec.behind ? 0 : 2);
    };
    const frontToBack = () => {
      const all = bodies.current.map((_, i) => i);
      return all
        .slice()
        .sort((a, b) => paintLayer(b) - paintLayer(a) || b - a);
    };

    const onDown = (e: PointerEvent) => {
      // On a phone the tilt IS the interaction — "Instead of being able to
      // click and drag the icons, the mobile version will have them react to
      // the orientation of the phone."
      if (!draggable) return;
      const hit = pointerPos(e);
      let idx = frontToBack().find((i) =>
        containsPoint(bodies.current[i], i, hit.x, hit.y)
      );
      if (idx === undefined) idx = els.current.findIndex((el) => el === e.currentTarget);
      const b = bodies.current[idx];
      if (!b || !b.released) return;
      const p = pointerPos(e);
      b.held = true;
      b.asleep = false;
      b.parked = false;
      b.vx = 0;
      b.vy = 0;
      onHoldRef.current?.(idx, true);
      grabs.set(e.pointerId, {
        body: b,
        ox: b.x - p.x,
        oy: b.y - p.y,
        moved: false,
        samples: [{ ...p, t: performance.now() }],
      });
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone; the window-level pointerup still ends it */
      }
    };

    const onMove = (e: PointerEvent) => {
      const g = grabs.get(e.pointerId);
      if (!g) return;
      const p = pointerPos(e);
      const start = g.samples[0];
      if (!g.moved && Math.hypot(p.x - start.x, p.y - start.y) > DRAG_THRESHOLD_PX) g.moved = true;
      if (!g.moved) return;
      e.preventDefault();
      g.body.x = p.x + g.ox;
      g.body.y = p.y + g.oy;
      const now = performance.now();
      g.samples.push({ ...p, t: now });
      while (g.samples.length > 2 && now - g.samples[0].t > 90) g.samples.shift();

      if (g.body.spec.spin !== false) {
        const prev = g.samples[g.samples.length - 2];
        if (prev) {
          const dtS = Math.max((now - prev.t) / 1000, 1 / 240);
          const vx = (p.x - prev.x) / dtS;
          const lean = Math.max(
            -MAX_DRAG_LEAN_DEG,
            Math.min(MAX_DRAG_LEAN_DEG, vx * DRAG_LEAN_DEG_PER_SPEED)
          );
          g.body.rot += (lean - g.body.rot) * 0.25;
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      const g = grabs.get(e.pointerId);
      if (!g) return;
      grabs.delete(e.pointerId);
      g.body.held = false;
      g.body.asleep = false;
      g.body.parked = false;
      {
        const i = bodies.current.indexOf(g.body);
        if (i >= 0) onHoldRef.current?.(i, false);
      }
      const s = g.samples;
      if (g.moved && s.length >= 2) {
        const first = s[0];
        const last = s[s.length - 1];
        const dtSec = (last.t - first.t) / 1000;
        if (dtSec > 0) {
          let vx = (last.x - first.x) / dtSec;
          let vy = (last.y - first.y) / dtSec;
          const sp = Math.hypot(vx, vy);
          if (sp > MAX_THROW_SPEED) {
            vx = (vx / sp) * MAX_THROW_SPEED;
            vy = (vy / sp) * MAX_THROW_SPEED;
          }
          g.body.vx = vx;
          g.body.vy = vy;
          if (g.body.spec.spin !== false) g.body.spin = vx * THROW_SPIN;
        }
      }
      // Anything it was leaning on has to reconsider its footing — but ONLY
      // things actually near where it was picked up. This used to wake
      // EVERY body in the field on any pointerup, including a plain click
      // that never moved anything: a screen recording (2026-08-23, Noah:
      // "there's still a bit of jittering") showed an untouched icon on the
      // far side of the header suddenly sliding across the screen several
      // seconds after a click elsewhere, settling, and then handing the
      // same thing off to its own neighbour in turn — a slow domino, one
      // wake-all re-triggering real (if tiny) residual overlaps that the
      // sleeping-pair skip in the pairwise loop above exists specifically to
      // leave alone. Scoping the wake to bodies actually within reach of the
      // one just let go still covers the real case this existed for —
      // something resting ON the dragged body needs to reconsider whether
      // it's still supported — via the same reach-based `bound()` proximity
      // check the collision pass itself uses, without detonating the whole
      // settled pile over an unrelated tap on the other side of the header.
      const d = g.body;
      for (const b of bodies.current) {
        if (b === d || !b.released || b.held) continue;
        const dist = Math.hypot(b.x - d.x, b.y - d.y);
        if (dist < bound(d) + bound(b) + 4) {
          b.asleep = false;
          b.parked = false;
        }
      }
    };

    const attached = els.current.slice();
    attached.forEach((el) => {
      if (!el) return;
      el.style.touchAction = "none";
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
    });
    window.addEventListener("pointerup", onUp);
    raf = requestAnimationFrame(step);

    return () => {
      window.removeEventListener("pointerup", onUp);
      attached.forEach((el) => {
        if (!el) return;
        el.removeEventListener("pointerdown", onDown);
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
      });
      ro.disconnect();
      if (raf != null) cancelAnimationFrame(raf);
    };
  }, [arenaRef, enabled, armDelay, dropFrom, specKey, draggable]);

  /* Reads the device's own orientation into `gravityDir` — see the note on
   * that ref for the mapping.
   *
   * The permission gate and the listener both live in lib/deviceTilt now, so
   * that this and the head's eyes share one ask instead of each attaching
   * their own listener and only one of them ever requesting access. See the
   * note at the top of that module: on the home page, where the drop field is
   * not mounted, nothing was asking at all. */
  useEffect(() => {
    if (!tilt) return;
    /* Just record it. The smoothing, and the decision about whether this
     * amounts to the phone actually being turned, both happen once a frame in
     * the step loop — where there is a real dt to smooth against and where
     * waking the pile costs one pass instead of one per sensor reading. */
    return subscribeTilt((next) => {
      gravityTarget.current = next;
    });
  }, [tilt]);

  return { register, setShape };
}
