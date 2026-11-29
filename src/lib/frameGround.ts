import { FRAME_HULLS } from "./frameHulls";

/**
 * WHICH FRAMES OF A GROWING MARK ACTUALLY REACH THE GROUND IT IS SITTING ON.
 *
 * 2026-11-28, Noah: "Still some floating issues with the cultural olympiad
 * flame icon."
 *
 * THE BUG, MEASURED. A mark's physics body is built from its FINISHED frame
 * (`heroFrame`) and never changes, so the body comes to rest on whatever
 * part of the finished shape happens to be lowest. When the mark is upright
 * that part is its base, which every frame shares, and `inkBottom`/`seat()`
 * puts them all on one line — the flame measured 0px of float at rest on a
 * freshly loaded page.
 *
 * Throw it, though, and it can settle at any angle. At -148deg the flame
 * balances on its TIP, and a tip is something only frames 4 and 5 have: the
 * body rested correctly while the loop painted frame 1 — the flame's base —
 * 440px up in the air with nothing under it. Swept over all 360 rest angles,
 * the flame's opening frame hangs more than 20px clear at 79% of them and
 * more than 50px clear at 66%, worst case 233px.
 *
 * WHY NOT RE-SEAT EACH FRAME ONTO THE CONTACT instead, the way `inkBottom`
 * re-seats them onto the rule? Because the frames are nested drawings of one
 * object, and sliding each one until its lowest point met the contact would
 * break that nesting: the flame's base would travel 233px between frame 1
 * and frame 5 of a single loop. It would stop floating and start lurching.
 *
 * So this does the other thing, which is what `baseFrame` already does for
 * Valley Strong's stick figure — it does not show a frame that has nothing
 * under it. The only change is that the choice now depends on the pose the
 * body is actually in rather than being fixed in the table, so an upright
 * mark is untouched and plays every frame however small, exactly as Noah
 * asked for on 2026-11-28.
 */

/** How far a hull reaches along a direction, in canvas px. */
function reachAlong(hull: readonly number[], dx: number, dy: number): number {
  let best = -Infinity;
  for (let i = 0; i < hull.length; i += 2) {
    const v = hull[i] * dx + hull[i + 1] * dy;
    if (v > best) best = v;
  }
  return best;
}

/** The hulls for a mark, found from the folder its frames live in. */
export function hullsFor(firstFramePath: string | undefined) {
  if (!firstFramePath) return undefined;
  const dir = firstFramePath.split("/").slice(-2, -1)[0];
  return FRAME_HULLS[dir];
}

/**
 * The first frame whose ink reaches within `tolerance` of the finished
 * frame's lowest point, in a body turned `rotDeg` clockwise.
 *
 * `seatDy` is the shift `seat()` has already applied to each frame down the
 * canvas (0 where it does not apply, i.e. a drawn object or one with no
 * `inkBottom`), so the reach measured here is the reach of the picture as it
 * is actually painted.
 *
 * Returns 0 when nothing is known about the mark, so an unmeasured object
 * behaves exactly as it did before.
 */
export function firstGroundedFrame(
  hulls: readonly (readonly number[])[] | undefined,
  heroIndex: number,
  rotDeg: number,
  seatDy: (i: number) => number,
  tolerance: number,
  /** Leave anything within this many degrees of upright completely alone. */
  uprightDeg: number
): number {
  if (!hulls || !hulls.length) return 0;
  /* THE PAGE AS IT LOADS IS NEVER TOUCHED. A mark that has just dropped
     settles close to upright — measured across loads: the flame at -1, 0,
     +1, +2, -13, -17.9, the sun at +1, the apple at -13, the ampersand at
     -5 — and in that band the opening frame floats by single-digit pixels,
     which is nothing. Below this angle the frame asked for is the frame
     painted, so every mark plays every frame however small, exactly as it
     did before any of this.
     The gate is here rather than folded into the tolerance because the two
     say different things: the tolerance is "is this gap visible", and this
     is "is the body in a pose the growth animation was ever drawn for".
     Without it the rule reaches into ordinary loads, where it suppressed a
     mark's early frames often enough to trip qa:objects on a different page
     each run. */
  const turn = Math.abs(((((rotDeg + 180) % 360) + 360) % 360) - 180);
  if (turn <= uprightDeg) return 0;
  const hero = hulls[heroIndex] ?? hulls[hulls.length - 1];
  /* The canvas direction that is pointing down on screen. A canvas point p
     is painted at R(rot)·p, so the one that lands on (0,1) is R(-rot)·(0,1)
     = (sin rot, cos rot). */
  const th = (rotDeg * Math.PI) / 180;
  const dx = Math.sin(th);
  const dy = Math.cos(th);
  const ground = reachAlong(hero, dx, dy);
  for (let i = 0; i < hulls.length; i++) {
    if (i >= heroIndex) return heroIndex;
    /* seat() slides the frame down the canvas, which adds to its reach along
       whatever component of the canvas's y axis is pointing down. */
    const reach = reachAlong(hulls[i], dx, dy) + seatDy(i) * dy;
    if (ground - reach <= tolerance) return i;
  }
  return heroIndex;
}
