"use client";

import { useCallback, useEffect, useRef } from "react";
import { subscribeTilt } from "@/lib/deviceTilt";
import { defaultSilhouette, measureSilhouette, supportAt, type Silhouette } from "./silhouette";

/**
 * Grab it, drag it, throw it — inside a box.
 *
 * 2026-08-22, per Noah: "Critically, I want the icons I make to be able to be
 * throwable, like the head on the about me page."
 *
 * Same behaviour and the same collision maths as that head (see
 * silhouette.ts), packaged so the grid objects can share it. The head itself
 * still runs its own copy of the integrator; migrating it is a separate,
 * riskier change on something Noah has already tuned to his satisfaction, so
 * it is deliberately not bundled in with introducing this.
 *
 * TELLING A CLICK FROM A THROW is the interesting part here, because on the
 * grid these objects have to do both: a click plays the animation, a drag
 * picks the object up. A press only becomes a drag once the pointer travels
 * past a small threshold, so a click that wobbles by a pixel still counts as
 * a click, and the caller is told which happened on release.
 *
 * The object stays ASLEEP at its designed resting place until it is actually
 * grabbed. Without that, gravity would drag every object to the bottom of its
 * tile the moment the page loaded, which is not where they are meant to sit.
 */

const GRAVITY_PER_HEIGHT = 6.2; // of container heights per second squared
/* Noah, on the first pass: "The drag and throw is really stiff." It was —
 * every damping term had been set higher than the head's, so a throw lost its
 * energy almost immediately and the object stopped dead instead of tumbling
 * and settling. These now sit at or below the head's values: it keeps more of
 * a bounce, spins far longer (angular drag more than halved), skids further
 * before friction takes it, and has to get slower before it is allowed to
 * fall asleep. */
const RESTITUTION = 0.58;
const AIR_DRAG = 0.2;
const ANGULAR_DRAG = 0.22;
const FLOOR_FRICTION_PER_SEC = 1.0;
const ROLL_LOCK_RATE = 9;
const SLEEP_SPEED = 9;
const SLEEP_SPIN = 5;
const WALL_REST_SPEED = 18;
const MAX_THROW_SPEED = 2400;
/** Spin imparted by a throw, per px/s of horizontal release speed. */
const THROW_SPIN = 0.42;
/** How far the object leans into the direction it is being dragged. */
const DRAG_LEAN_DEG_PER_SPEED = 0.016;
const MAX_DRAG_LEAN_DEG = 22;
const DRAG_THRESHOLD_PX = 4;
/* TOPPLING (2026-10-19). Noah, on the pointing hand: "sometimes it will get
 * stuck upright which feels unrealistic."
 *
 * It did, and nothing here could ever have done otherwise: gravity was only
 * ever applied at the centre of mass, and the floor only resolved
 * penetration and tied spin to horizontal speed. No torque, so any pose an
 * object happened to land in was an equilibrium — balanced on a fingertip
 * exactly as stable as lying flat.
 *
 * A real object stands only while its centre of mass is over its base.
 * `contactOverhang` measures how far outside the base the centre of mass
 * is, and this is the angular acceleration that overhang produces, in
 * degrees per second squared at a full width of overhang. Inside the base
 * the overhang is zero and a settled object is left alone, which is what
 * stops this shaking everything that has already come to rest. */
const TOPPLE_ACCEL = 1600;
/* HOW FAR INSIDE ITS BASE THE CENTRE OF MASS HAS TO BE, as a fraction of
 * the object's width, before the pose counts as settled rather than
 * precarious.
 *
 * Zero would be the textbook rule — stand while the centre of mass is over
 * the base — and it is not enough: a hand that lands on the heel of its
 * palm has a base a few pixels wide, and if the centre of mass happens to
 * fall within those few pixels the textbook says it stands there for ever.
 * It did: the pointing hand came to rest at 267 degrees, bolt upright,
 * after this had already shipped once. Real objects do not balance on a
 * knife edge, because nothing in the world is that still. Requiring a
 * margin is what makes a narrow base behave like a narrow base.
 *
 * And the margin a pose needs grows with how TALL it is. An object tips
 * when it is leaned past the angle at which its centre of mass clears the
 * edge of its base, and that angle is atan(base half-width / centre-of-mass
 * height) — so the same base holds a low shape steadily and a tall one
 * barely at all. Without this the pointing hand kept standing bolt upright
 * on the flat cut at its wrist, which is a wide base by measurement and a
 * ridiculous way for a hand to come to rest; 267 degrees, once every two
 * runs, after the margin above had already shipped. 0.3 is a tip angle of
 * about 24 degrees, which is roughly the nudge a thing gets from being
 * put down. (It was first set at 0.3 while chasing a hand that kept
 * standing at 273 degrees; that turned out to be the sleep check erasing
 * the torque — see the note there — not this threshold.)
 *
 * AT 0.45 IT HAD NO SOLUTIONS AT ALL (2026-11-27). Noah: "make sure things
 * eventually settle and come to a stop after being thrown." The hand never
 * did, and this margin is why. Recomputed offline from the artwork's own
 * alpha channel, with this file's maths and these constants, over all 360
 * poses the hand can land in (qa/.handbalance.mjs): ZERO of them came back
 * balanced. Not a few, not the narrow ones — none. 0.45 against a slack of
 * 1.6 asks the centre of mass to sit 0.72 of its own height inside each end
 * of the base, which is a tip angle of 36 degrees; a cube standing on its
 * face only manages 45, and this hand's poses run 18 to 50. So the torque
 * was on at every angle, between 160 and 700 deg/s^2 — and since `toppling`
 * switches off the sleep check (see the note there), the hand was never
 * once allowed to fall asleep. It was not a limit cycle at the edge of the
 * margin. It was a rule with no answer, and a hand that could not stop.
 *
 * TWO REGIMES, because a single tip angle cannot do what is wanted here.
 * The wrist-stand is not a knife edge — 0.35W of base under a centre of
 * mass 0.39W up is a 24 degree tip angle, which is STEADIER than the pose
 * the hand is designed to rest in at 18 degrees. Any threshold strict
 * enough to reject it rejects everything, which is exactly how 0.45 came
 * about. What separates them is not the tip angle but whether the thing is
 * UP ON END: lying on its side the hand's centre of mass sits 0.26-0.28W
 * above the floor, on its wrist 0.39-0.40W. So the margin is modest for a
 * shape lying down and keeps the old aggressive value for one standing up,
 * ramped between the two so the change of regime is not itself a trap.
 *
 * Measured over the same 360 poses, with the contact band below: 47 are
 * balanced, in four runs — lying on either side (30..36, 163..170,
 * -168..-164) and near its designed rest (-23..3) — and every pose in the
 * wrist-stand band is still unbalanced, with a consistent sign across it
 * so it goes over rather than being held there. */
const TOPPLE_STABILITY = 0.04;
/** The modest margin, for a shape lying down: a tip angle of about 12
 *  degrees once the slack is applied. */
const TOPPLE_TIP = 0.13;
/** The old aggressive one, kept for a shape standing on end — see above. */
const TOPPLE_TIP_ON_END = 0.45;
/** Centre-of-mass heights, in widths, between which one becomes the other. */
const TOPPLE_ON_END_FROM = 0.3;
const TOPPLE_ON_END_TO = 0.36;
/* ONE MARGIN, NOT TWO (2026-10-20). This was briefly a separate, wider
 * margin for "may it sleep here" than for "is it being pushed" — which
 * left a limbo in between: a pose too precarious to settle in and not
 * precarious enough to be nudged out of, where the object sat awake and
 * motionless for ever. The slack is folded into the single margin instead,
 * so not-settled and being-pushed are the same condition and the only
 * place it can come to rest is one it would genuinely hold. */
const TOPPLE_SETTLE_SLACK = 1.6;
/* AND IT HAS TO END UP STILL (2026-11-27). Noah: "In general make sure
 * things come to a rest after being thrown. I'm currently looking at the
 * live site and the hand in the footer is jittering a bit after being
 * thrown."
 *
 * It never came to rest at all. Measured on the footer hand — the only
 * caller with `topple` on — over forty seconds after one throw, sampling
 * the live transform every frame: it decays honestly for the first twelve
 * seconds, down from a 356-degree tumble to a swing of about one degree,
 * and then STOPS DECAYING. From 12s to 40s it held a steady rock of 1.1 to
 * 4.2 degrees about 31.5, reversing ten to twenty-seven times every two
 * seconds. Forever.
 *
 * That is a limit cycle, and the topple torque is driving it. Inside the
 * stability margin there is no torque at all and outside it there is a
 * large one, so a pose balanced near the edge of its own margin gets
 * kicked back and forth across it — and `toppling` deliberately switches
 * off both the roll-lock and the sleep check (see the notes at each), so
 * for most of that cycle there is nothing left to take the energy out. The
 * fix for a hand that stood bolt upright removed the only thing that
 * stopped it moving.
 *
 * So: nothing is allowed to move in place indefinitely, whatever is
 * pushing it. If the object has not got anywhere in this long, it is put
 * down where it is. NET displacement from a reference pose, not per-frame
 * movement — a rock moves every single frame and travels nowhere, which is
 * exactly the thing that needs catching, and per-frame movement is what
 * every existing check here already looks at.
 *
 * The window and the margin are set so that a REAL fall can never be
 * mistaken for a rock. The gentlest topple this code produces is about 55
 * deg/s^2 (measured, at the pose where the hand used to stand upright),
 * which covers four degrees in 0.38s — a quarter of the window. Anything
 * genuinely going over has left the margin four times before this can
 * fire; anything still inside it after a second and a half is not going
 * anywhere. useDropField has had this for the same reason since the pile
 * learned to settle; the single-object throwable never did. */
const SETTLE_WATCHDOG_S = 1.5;
/* TWO MEASURES, NOT ONE — the same pair useDropField's watchdog uses, and
 * for the same reason. "How far is it from where it was?" alone has to be
 * set wide enough to cover the whole swing of the rock it is trying to
 * catch, and that is wide enough to park something genuinely travelling
 * slowly. Asking both questions lets each be set properly: DRIFT is where
 * it ended up against where the window started, which a rock scores at
 * nearly zero, and ESCAPE is the furthest it got in between, which is what
 * a real fall blows through in a fraction of the window. */
const SETTLE_DRIFT_PX = 1.5;
const SETTLE_DRIFT_DEG = 1.5;
/* Generous, because ESCAPE is not what keeps real motion safe — DRIFT is.
 * Anything actually travelling has a large net displacement and fails the
 * drift test outright; gravity here is several thousand px/s^2, so a body
 * in flight clears this inside a tenth of a second. All escape does is
 * refuse to park a window that wandered out and came back, and "wandered
 * out and came back" is precisely a rock. Set tight, it put a ceiling on
 * the size of rock the backstop could catch: measured at 10 degrees, two
 * throws in twenty rocked wider than that and were never parked. */
const SETTLE_ESCAPE_PX = 30;
const SETTLE_ESCAPE_DEG = 30;

export function useThrowable({
  elementRef,
  containerRef,
  imageSrcs,
  frameRef,
  onClick,
  enabled = true,
  tilt = false,
  draggable = true,
  topple = false,
  confinedRef,
}: {
  /** The element that moves. Must be absolutely positioned in the container. */
  elementRef: React.RefObject<HTMLElement | null>;
  /** The box it is confined to. Must be the element's offsetParent. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Every frame, decoded to measure its own outline — see the note below. */
  imageSrcs: string[];
  /** Which frame is on screen right now; picks the outline to collide with. */
  frameRef?: React.RefObject<number>;
  /** Fired on release when the press never became a drag. */
  onClick?: () => void;
  enabled?: boolean;
  /* WHICH WAY IS DOWN COMES FROM THE PHONE (2026-08-31). Noah: "I got one of
   * the projects to work with the mobile tilt and it was great! If possible,
   * let's have this on the mobile home page as well."
   *
   * The project header's icon pile already tilts, through useDropField. This
   * is the same idea for the objects that sit in the home grid's tiles: each
   * one slides around inside its own square as the phone leans, instead of
   * only ever falling straight down. Off by default, so every existing caller
   * keeps plain downward gravity to the pixel. */
  tilt?: boolean;
  /* Let it fall over when it comes to rest balanced on a narrow part of
   * itself. Off by default: the home grid's objects have been settled into
   * poses Noah has already approved, and this would re-settle every one of
   * them. The pointing hand asks for it because it is long, heavy at one
   * end, and lands on its point often enough to notice. */
  topple?: boolean;
  /* Physics WITHOUT the pointer handlers. Separating these is what makes tilt
   * safe on a phone: dragging an object requires claiming the touch with
   * `touch-action: none`, and on the home page that claim is what stopped the
   * page scrolling at all when a thumb landed on a tile. Tilt needs no touch
   * at all, so it can have the motion without taking the gesture. */
  draggable?: boolean;
  /* WHILE THIS READS FALSE THE OBJECT IS NOT KEPT INSIDE ITS BOX (2026-10-19).
   *
   * For an arrival that begins OUTSIDE the box: the C mark rolls in from
   * past the right edge, and the containment below — which runs even while
   * the object is asleep, deliberately — would otherwise shove it back
   * inside on its first frame and spend the whole roll fighting the tween.
   *
   * A ref rather than a prop because it flips in the middle of a gesture:
   * grabbing the mark mid-roll confines it there and then, and anything in
   * this effect's dependencies would tear the listeners down and drop the
   * drag at exactly that moment. */
  confinedRef?: React.RefObject<boolean>;
}) {
  /* ONE OUTLINE PER FRAME, not one for the whole animation. Noah: "do a more
   * accurate job of capturing the silhouettes of the objects at all frames."
   * These shapes change a lot as they play — the apple loses most of its body
   * to a core, the sun grows from a dot — so colliding every frame against
   * frame 1's outline would have a fully eaten core resting on thin air where
   * the whole apple used to reach, and a tiny sun bouncing off a boundary the
   * size of its final self. */
  const shapes = useRef<Silhouette[]>([defaultSilhouette()]);
  /* Stable identity: the physics effect below reads this and must not be torn
   * down and re-subscribed on every render. Both refs it closes over are
   * themselves stable, so there is nothing for it to go stale against. */
  const shapeNow = useCallback(
    () =>
      shapes.current[Math.min(frameRef?.current ?? 0, shapes.current.length - 1)] ??
      shapes.current[0],
    [frameRef]
  );
  /** Unit vector pointing the way gravity pulls. Straight down until a phone
   *  says otherwise. */
  const gravityDir = useRef({ x: 0, y: 1 });
  const pos = useRef({ x: 0, y: 0 });
  const vel = useRef({ x: 0, y: 0 });
  const rot = useRef(0);
  const spin = useRef(0);
  const asleep = useRef(true);
  const dragging = useRef(false);
  /* PUT DOWN, as opposed to merely asleep (see SETTLE_WATCHDOG_S). A
     parked object is one the watchdog has stopped, and the topple is not
     allowed to start it again — otherwise the frame after it is parked
     finds the same overhang, wakes it, and the rock resumes. Everything
     that disturbs the object from OUTSIDE — a grab, a release, a tilting
     phone, a change of shape, a reset — clears it, so this only ever
     silences the object's own argument with itself. */
  const parked = useRef(false);
  /** The pose the watchdog is measuring against, when it was taken, and the
   *  furthest the object has strayed from it since. */
  const settleFrom = useRef<{
    t: number;
    x: number;
    y: number;
    r: number;
    maxPos: number;
    maxRot: number;
  } | null>(null);
  /* AN AUTHORED POSE IS NOT A SIMULATED ONE (2026-10-19). The pointing hand
     arrives at -6 degrees because that is where its fall animation puts it,
     and the toppling below promptly rotated it to -4.2 and called that
     settled — a rest Noah has approved, quietly re-tuned by the physics.
     Nothing topples until it has been picked up at least once; after that
     every pose it reaches is the simulation's own and fair game. `reset`
     clears this, because going back to the authored pose means going back
     to not having been touched. */
  const everGrabbed = useRef(false);
  const movedEnough = useRef(false);
  const grabOffset = useRef({ x: 0, y: 0 });
  const samples = useRef<{ x: number; y: number; t: number }[]>([]);
  const raf = useRef<number | null>(null);
  const lastTs = useRef<number | null>(null);
  /* The pointer listeners are attached once and must not be rebuilt every
   * time the caller passes a new closure, so the callback is reached through
   * a ref. Kept current in an effect rather than during render — writing a
   * ref while rendering is not safe under concurrent rendering, since a
   * render that gets thrown away would still have mutated it. */
  const onClickRef = useRef(onClick);
  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  /* WHERE THE OBJECT IS, ACCORDING TO WHOEVER IS DRIVING IT (2026-10-19).
   *
   * An arrival animation owns the transform until it finishes, so the
   * physics' idea of position would be stale from the first frame — and a
   * reader who grabs the thing mid-flight would see it jump back to its
   * layout home as the drag took over. The animation says where it has put
   * it, every frame, and the handover is then seamless whenever it happens.
   * It stays ASLEEP: this says where the thing is, not that it is moving. */
  const place = useCallback((x: number, y: number, deg: number) => {
    pos.current = { x, y };
    rot.current = deg;
    vel.current = { x: 0, y: 0 };
    spin.current = 0;
    parked.current = false;
    settleFrom.current = null;
  }, []);

  /** Put it back where it started, upright and still. */
  const reset = useCallback(() => {
    pos.current = { x: 0, y: 0 };
    vel.current = { x: 0, y: 0 };
    rot.current = 0;
    spin.current = 0;
    asleep.current = true;
    everGrabbed.current = false;
    parked.current = false;
    settleFrom.current = null;
    const el = elementRef.current;
    if (el) el.style.transform = "translate(0px, 0px) rotate(0deg)";
  }, [elementRef]);

  // Measure every frame's outline once its artwork has decoded.
  useEffect(() => {
    let cancelled = false;
    const measured: Silhouette[] = imageSrcs.map(() => defaultSilhouette());
    shapes.current = measured;
    imageSrcs.forEach((src, i) => {
      const img = new window.Image();
      img.src = src;
      img.onload = () => {
        if (cancelled) return;
        const s = measureSilhouette(img);
        if (s) measured[i] = s;
      };
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageSrcs.join("|")]);

  useEffect(() => {
    if (!tilt || !enabled) return;
    return subscribeTilt((t) => {
      const m = Math.hypot(t.x, t.y);
      const next = m > 0.05 ? { x: t.x / m, y: t.y / m } : { x: 0, y: 1 };
      const moved = Math.hypot(next.x - gravityDir.current.x, next.y - gravityDir.current.y);
      gravityDir.current = next;
      /* A SLEEPING BODY IGNORES GRAVITY — which is the whole feature. An
       * object that has settled has its integrator switched off, so turning
       * the phone would change the direction of a force nothing was reading.
       * This is the same trap that made tilt look broken on the project
       * header once settling was added there. */
      if (moved > 0.02) {
        asleep.current = false;
        parked.current = false;
      }
    });
  }, [tilt, enabled]);

  useEffect(() => {
    const el = elementRef.current;
    const container = containerRef.current;
    if (!el || !container || !enabled) return;

    /* Rotate about the SILHOUETTE's centre of area, not the element box's.
     *
     * The physics already treats that centroid as the pivot — every support
     * lookup is measured from it — but CSS `rotate()` spins about the box,
     * which defaults to 50% 50%. For most of these objects the artwork is
     * roughly centred in its canvas and the two agree within about 2%, so
     * nothing looked wrong. The flame is the exception and it is a big one:
     * its canvas is sized for the fully grown flame, so frame 1's ember sits
     * right at the bottom with its centroid at y=0.876 against a box centre
     * of 0.5. It spun around a point far above itself. Noah: "The flame is
     * acting odd when it's at it's first frame. It looks like the anchor
     * point that it's spinning around isn't matching its center point."
     *
     * Kept in step with the frame, since the centroid moves as these shapes
     * grow (the flame's offset runs 37.6% down to 8.6% across its five
     * frames), and only written when it actually changes — this runs every
     * animation frame and a needless style write is a needless recalc. */
    let lastOrigin = "";
    /* Runs EVERY frame, not just when the object moves. The outlines are
     * measured asynchronously as the frame images decode, so at the moment of
     * the first paint every shape is still the placeholder with its pivot at
     * dead centre. Folding this into `apply()` — which is skipped while the
     * object sits still — meant the real pivot was measured and then never
     * written, leaving the flame rotating about the box centre exactly as
     * before. It is guarded on the value, so a settled object costs one string
     * compare per frame and no style write. */
    const syncOrigin = () => {
      const piv = shapeNow().pivot;
      const origin = `${(piv.x * 100).toFixed(2)}% ${(piv.y * 100).toFixed(2)}%`;
      if (origin !== lastOrigin) {
        el.style.transformOrigin = origin;
        lastOrigin = origin;
      }
    };

    const apply = () => {
      el.style.transform = `translate(${pos.current.x}px, ${pos.current.y}px) rotate(${rot.current}deg)`;
    };

    /* The pivot's position in container space. offsetLeft/Top/Width/Height are
     * pure layout and ignore the element's own transform, so this is correct
     * at any rotation with no caching and no assumption that the rotation
     * origin is the box's centre. */
    const pivotPos = () => ({
      x: el.offsetLeft + shapeNow().pivot.x * el.offsetWidth + pos.current.x,
      y: el.offsetTop + shapeNow().pivot.y * el.offsetHeight + pos.current.y,
    });

    /* HOW FAR THE CENTRE OF MASS HANGS PAST THE BASE, in px, signed: the
     * side it is falling off is the side the answer points to, and zero
     * means it is over its base and standing honestly.
     *
     * The base is not one point. Every hull vertex within a tolerance of
     * the lowest is touching, so a shape lying on a flat edge is supported
     * along that whole edge and stays put, while one up on a single vertex
     * has a base of nothing and falls at the slightest offset. That span,
     * not a single contact point, is what separates "resting" from
     * "balanced" — and measuring it from the hull means it is the real
     * outline that decides, the same outline the collisions already use.
     *
     * The hull is stored relative to the pivot — which IS the centroid —
     * so the centre of mass sits at zero and the comparison is direct. */
    const contactOverhang = (deg: number, W: number, slack = 1) => {
      const hull = shapeNow().hull;
      if (!hull || hull.length < 6) return 0;
      const a = (deg * Math.PI) / 180;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const g = gravityDir.current;
      // Across gravity, right-handed with it, so the sign reads as "which
      // way it leans" even when a tilted phone has moved which way is down.
      const tx = g.y;
      const ty = -g.x;
      let lowest = -Infinity;
      for (let i = 0; i < hull.length; i += 2) {
        const x = (hull[i] * cos - hull[i + 1] * sin) * W;
        const y = (hull[i] * sin + hull[i + 1] * cos) * W;
        const d = x * g.x + y * g.y;
        if (d > lowest) lowest = d;
      }
      /* HOW MUCH OF THE OUTLINE COUNTS AS TOUCHING THE FLOOR. Doubled from
         2% on 2026-11-27. The hull is a convex hull of a few dozen points,
         so a band this tight can hold a single vertex — and then the base
         measures zero and the overhang jumps. Measured on the hand: a base
         of 0.015W at 31 degrees and 0.646W at 33, with the overhang
         swinging from -0.27 to +0.10 across those two degrees, which is a
         rule reading its own sampling rather than the shape. A real edge
         flattens a little against what it rests on; 4% of the width is
         about a pixel and a half at the size these are drawn, and it takes
         the number of balanced poses from 30 to 47 without widening the
         base of anything that genuinely stands on a point. */
      const tol = Math.max(1, W * 0.04);
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < hull.length; i += 2) {
        const x = (hull[i] * cos - hull[i + 1] * sin) * W;
        const y = (hull[i] * sin + hull[i + 1] * cos) * W;
        if (x * g.x + y * g.y < lowest - tol) continue;
        const across = x * tx + y * ty;
        if (across < lo) lo = across;
        if (across > hi) hi = across;
      }
      /* The centre of mass sits at zero, so the base supports it when
         zero is inside [lo, hi] — with a margin at each end, see
         TOPPLE_STABILITY. Outside that, the answer is how far beyond it
         has gone, signed toward the side it is falling off. Continuous
         across the boundary, so an object does not jump into motion. */
      /* `lowest` is the projection of the base along gravity from the
         pivot, and the pivot IS the centre of mass — so it is exactly the
         height of the centre of mass above the ground. */
      /* `lowest` is the height of the centre of mass above the floor, in
         px, so this is the "is it up on end" ramp described at
         TOPPLE_TIP. */
      const onEnd = Math.min(
        1,
        Math.max(0, (lowest / W - TOPPLE_ON_END_FROM) / (TOPPLE_ON_END_TO - TOPPLE_ON_END_FROM))
      );
      const tip = TOPPLE_TIP + (TOPPLE_TIP_ON_END - TOPPLE_TIP) * onEnd;
      const margin = Math.max(W * TOPPLE_STABILITY, lowest * tip) * TOPPLE_SETTLE_SLACK * slack;
      const beyondLow = lo + margin;
      const beyondHigh = hi - margin;
      if (beyondLow > 0 && beyondLow >= -beyondHigh) return beyondLow;
      if (beyondHigh < 0) return beyondHigh;
      return 0;
    };

    /* NOTHING IS SIMULATED THAT NOBODY CAN SEE (2026-08-31).
     *
     * The loop below runs every frame whether or not the object is on screen,
     * and even a resting object costs a getBoundingClientRect, a centroid
     * sync and four support lookups each time. On the home page that is six
     * of them, and all six were running while the reader scrolled past parts
     * of the page none of them were in — main-thread work during a scroll,
     * which is the exact budget this page has been fighting for. Objects are
     * already reset when they leave the viewport (see the IntersectionObserver
     * in ProjectFrameAnimation), so there is no state here worth advancing
     * off screen. The rAF stays alive so it picks straight back up. */
    let onScreen = true;
    const io = new IntersectionObserver(
      ([e]) => {
        onScreen = e.isIntersecting;
        // A gap spent off screen is not a gap the physics should integrate,
        // nor one the settle watchdog should count as time spent going
        // nowhere — an object mid-flight when it scrolled away would
        // otherwise be parked the instant it came back.
        if (onScreen) {
          lastTs.current = null;
          settleFrom.current = null;
        }
      },
      { rootMargin: "10% 0px" }
    );
    io.observe(container);

    const step = (ts: number) => {
      raf.current = requestAnimationFrame(step);
      if (!onScreen) return;
      if (lastTs.current == null) lastTs.current = ts;
      const dt = Math.min((ts - lastTs.current) / 1000, 1 / 30);
      lastTs.current = ts;

      /* The containment test runs even while the object is ASLEEP, and that
       * is not defensive tidiness — it is a real bug fix. The outline changes
       * under the physics as the animation plays, and these animations mostly
       * GROW: throw the CAC heart so it settles against a border, then play
       * it, and the heart swells past the edge it was resting on. Noah:
       * "if the heart is thrown THEN the animation starts, the heart will go
       * outside the bounds of the grid area." Skipping collision whenever the
       * object was at rest meant nothing ever pushed the newly larger shape
       * back in. Clamping unconditionally guarantees the promise he actually
       * wants — "the icons never go outside the bounds of the grid square" —
       * no matter what changes the shape while it sits still. */
      syncOrigin();
      const idle = asleep.current && !dragging.current;
      const before = { x: pos.current.x, y: pos.current.y };
      /* A topple changes the ANGLE and not the position, and the paint below
         is skipped for an idle object whose position has not moved — so
         without this the first frames of a fall are computed and thrown
         away, and the object only visibly starts moving once it has slid. */
      let toppling = false;

      const cr = container.getBoundingClientRect();
      const W = el.offsetWidth;
      const confined = confinedRef ? confinedRef.current !== false : true;

      if (!idle && !dragging.current) {
        /* Along the gravity vector rather than straight down. With the
           default {0,1} this is arithmetically identical to the single line
           it replaces, so nothing that does not opt into tilt changes. */
        const g = cr.height * GRAVITY_PER_HEIGHT * dt;
        vel.current.x += gravityDir.current.x * g;
        vel.current.y += gravityDir.current.y * g;
        const drag = Math.max(0, 1 - AIR_DRAG * dt);
        vel.current.x *= drag;
        vel.current.y *= drag;
        spin.current *= Math.max(0, 1 - ANGULAR_DRAG * dt);
        pos.current.x += vel.current.x * dt;
        pos.current.y += vel.current.y * dt;
        rot.current += spin.current * dt;
      }

      const p = pivotPos();
      const r = rot.current;
      const right = supportAt(shapeNow().support, 0 - r) * W;
      const down = supportAt(shapeNow().support, 90 - r) * W;
      const left = supportAt(shapeNow().support, 180 - r) * W;
      const up = supportAt(shapeNow().support, 270 - r) * W;

      if (!confined) {
        // Still on its way in; there is nothing to collide with yet.
        if (!idle || before.x !== pos.current.x || before.y !== pos.current.y) apply();
        return;
      }

      if (p.x < left) {
        pos.current.x += left - p.x;
        if (!idle && Math.abs(vel.current.x) > WALL_REST_SPEED) {
          vel.current.x = Math.abs(vel.current.x) * RESTITUTION;
          spin.current -= vel.current.y * 0.05;
        } else vel.current.x = 0;
      } else if (p.x > cr.width - right) {
        pos.current.x -= p.x - (cr.width - right);
        if (!idle && Math.abs(vel.current.x) > WALL_REST_SPEED) {
          vel.current.x = -Math.abs(vel.current.x) * RESTITUTION;
          spin.current += vel.current.y * 0.05;
        } else vel.current.x = 0;
      }

      if (p.y < up) {
        pos.current.y += up - p.y;
        if (vel.current.y < 0) vel.current.y = Math.abs(vel.current.y) * RESTITUTION;
      } else if (p.y > cr.height - down) {
        pos.current.y -= p.y - (cr.height - down);
        // Below a small incoming speed a floor touch is a rest, not a bounce.
        // Without this, gravity's per-frame kick against an unconditional
        // bounce keeps the object chattering just above the sleep threshold
        // and it never settles.
        if (!idle && vel.current.y > WALL_REST_SPEED) vel.current.y = -vel.current.y * RESTITUTION;
        else vel.current.y = 0;

        /* OUTSIDE the awake-only branch below on purpose: an object that
           is stuck upright is by definition asleep, so a torque that only
           ran while it was already moving could never be the thing that
           knocks it over. This is also what wakes it. */
        /* NOT ONCE IT HAS BEEN PUT DOWN (see SETTLE_WATCHDOG_S). This is
           the loop the watchdog exists to break: park the object and the
           very next frame finds the same overhang under it, wakes it, and
           the rock carries on. Only an outside disturbance un-parks it. */
        if (topple && everGrabbed.current && !dragging.current && !parked.current) {
          const over = contactOverhang(r, W);
          if (over !== 0) {
            asleep.current = false;
            toppling = true;
            // Falls AWAY from whichever side is holding it up.
            spin.current -= (over / W) * TOPPLE_ACCEL * dt;
          }
        }

        if (!idle && !dragging.current) {
          // Ground contact ties spin to horizontal speed the way a wheel
          // rolls. `down` is the effective rolling radius, floored at a
          // fraction of the width so a small vel.x can't demand an enormous
          // spin at angles where the pivot sits close to the ground.
          const rEff = Math.max(down, W * 0.2);
          const rollSpin = (vel.current.x / rEff) * (180 / Math.PI);
          /* NOT WHILE IT IS GOING OVER (2026-10-20). Rolling ties spin to
             how fast the thing is travelling along the floor, which is
             right for something being dragged or thrown across it and
             wrong for something pivoting on a contact edge: a toppling
             object is not moving sideways at all, so this pulled spin
             back toward zero at 9 per second while the topple was adding
             about 0.9 a frame. The topple lost every time.

             This is what actually kept the pointing hand standing at 273
             degrees — not the stability threshold, which I widened twice,
             and not only the sleep check, which I had already stopped
             erasing the spin. Measured at that pose: a torque wanting
             +0.88 deg/s per frame, and spin drifting NEGATIVE instead. */
          if (!toppling) {
            spin.current += (rollSpin - spin.current) * Math.min(1, ROLL_LOCK_RATE * dt);
          }
          vel.current.x *= Math.max(0, 1 - FLOOR_FRICTION_PER_SEC * dt);
          /* NOT WHILE IT IS BEING TIPPED OVER (2026-10-19). A gentle
             topple is a slow one: at 273 degrees the pointing hand stood
             with its centre of mass 9px outside the safe part of its base,
             which is a real torque but a small one — about 55 deg/s^2, or
             0.9 deg/s of spin in a frame. This test then found that spin
             below the sleep threshold, zeroed it, and put the object back
             to sleep; the next frame woke it, added another 0.9, and slept
             it again. It stood there for ever, being tipped over one
             sixtieth of a second at a time. Only a hard overhang — over
             51px, enough to clear SLEEP_SPIN in a single frame — ever
             actually fell, which is why this looked like the stability
             threshold being too fine rather than the spin being erased. */
          if (
            !toppling &&
            Math.abs(vel.current.y) < SLEEP_SPEED &&
            Math.abs(vel.current.x) < SLEEP_SPEED &&
            Math.abs(spin.current) < SLEEP_SPIN
          ) {
            vel.current = { x: 0, y: 0 };
            spin.current = 0;
            asleep.current = true;
          }
        }
      }

      /* THE WATCHDOG, last — see SETTLE_WATCHDOG_S. It judges the pose
         this frame actually ended in, after gravity, the collisions and
         any topple have all had their say. */
      if (dragging.current || asleep.current) {
        settleFrom.current = null;
      } else {
        const mark = () => {
          settleFrom.current = {
            t: ts,
            x: pos.current.x,
            y: pos.current.y,
            r: rot.current,
            maxPos: 0,
            maxRot: 0,
          };
        };
        const from = settleFrom.current;
        if (!from) mark();
        else {
          const away = Math.hypot(pos.current.x - from.x, pos.current.y - from.y);
          const turned = Math.abs(rot.current - from.r);
          if (away > from.maxPos) from.maxPos = away;
          if (turned > from.maxRot) from.maxRot = turned;
          /* Judged at the END of a full window, and a window that fails
             starts a fresh one — so every verdict is reached over the same
             span of time, rather than the test becoming an instant-by-
             instant one against an ever-older pose. */
          if (ts - from.t >= SETTLE_WATCHDOG_S * 1000) {
            if (
              away <= SETTLE_DRIFT_PX &&
              turned <= SETTLE_DRIFT_DEG &&
              from.maxPos <= SETTLE_ESCAPE_PX &&
              from.maxRot <= SETTLE_ESCAPE_DEG
            ) {
              vel.current = { x: 0, y: 0 };
              spin.current = 0;
              asleep.current = true;
              parked.current = true;
              settleFrom.current = null;
            } else mark();
          }
        }
      }

      if (toppling || !idle || before.x !== pos.current.x || before.y !== pos.current.y) apply();
    };

    const pointerPos = (e: PointerEvent) => {
      const cr = container.getBoundingClientRect();
      return { x: e.clientX - cr.left, y: e.clientY - cr.top };
    };

    const onDown = (e: PointerEvent) => {
      // Record the grab BEFORE asking for capture. setPointerCapture throws
      // NotFoundError if the pointer is no longer active — a fast flick, or a
      // pointer that has already left the window — and doing it first meant
      // that throw aborted the handler with `dragging` already true and no
      // grab offset or samples recorded, leaving the object wedged in a
      // half-drag it could never complete. Capture is an enhancement (it keeps
      // the drag alive outside the element's bounds), so it must not be able
      // to take the drag down with it.
      dragging.current = true;
      everGrabbed.current = true;
      movedEnough.current = false;
      const p = pointerPos(e);
      const piv = pivotPos();
      grabOffset.current = { x: piv.x - p.x, y: piv.y - p.y };
      samples.current = [{ ...p, t: performance.now() }];
      vel.current = { x: 0, y: 0 };
      asleep.current = false;
      parked.current = false;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone; the window-level pointerup still ends it */
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging.current) return;
      const p = pointerPos(e);
      const start = samples.current[0];
      if (!movedEnough.current && start) {
        if (Math.hypot(p.x - start.x, p.y - start.y) > DRAG_THRESHOLD_PX) {
          movedEnough.current = true;
        }
      }
      if (!movedEnough.current) return; // still might be a click; don't move it
      e.preventDefault();
      const piv = pivotPos();
      pos.current.x += p.x + grabOffset.current.x - piv.x;
      pos.current.y += p.y + grabOffset.current.y - piv.y;
      const now = performance.now();
      samples.current.push({ ...p, t: now });
      while (samples.current.length > 2 && now - samples.current[0].t > 90) {
        samples.current.shift();
      }
      /* Lean into the drag. Held perfectly upright while being hauled about,
       * the object reads as a sticker being slid rather than a thing with
       * weight — a good part of what made the first pass feel stiff. The lean
       * is eased toward rather than snapped to, so quick direction changes
       * swing instead of jumping, and it is what the release spin continues
       * from. */
      const prev = samples.current[samples.current.length - 2];
      if (prev) {
        const dtS = Math.max((now - prev.t) / 1000, 1 / 240);
        const vx = (p.x - prev.x) / dtS;
        const lean = Math.max(
          -MAX_DRAG_LEAN_DEG,
          Math.min(MAX_DRAG_LEAN_DEG, vx * DRAG_LEAN_DEG_PER_SPEED)
        );
        rot.current += (lean - rot.current) * 0.25;
      }
      apply();
    };

    const onUp = (e: PointerEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      if (!movedEnough.current) {
        // Never travelled far enough to be a drag, so it was a click.
        asleep.current = true;
        onClickRef.current?.();
        return;
      }
      const s = samples.current;
      if (s.length >= 2) {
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
          vel.current = { x: vx, y: vy };
          spin.current = vx * THROW_SPIN;
        }
      }
      samples.current = [];
      asleep.current = false;
      parked.current = false;
    };

    if (draggable) {
      el.style.touchAction = "none";
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
      window.addEventListener("pointerup", onUp);
    }
    raf.current = requestAnimationFrame(step);
    apply();

    return () => {
      io.disconnect();
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      if (raf.current != null) {
        cancelAnimationFrame(raf.current);
        raf.current = null;
      }
    };
  }, [elementRef, containerRef, enabled, shapeNow, draggable, topple, confinedRef]);

  /** Let gravity take over again — used when the artwork changes shape, so a
   *  newly grown object settles back onto a border instead of hanging where
   *  its smaller self happened to rest. */
  const wake = useCallback(() => {
    asleep.current = false;
    parked.current = false;
  }, []);

  /* `wake`, but only for an object that has been MOVED off where it was
   * placed — thrown, dragged, or slid by a tilting phone (2026-11-01).
   *
   * Noah: "let's not have the icons drop unless they are touched or moved.
   * For example, the apple falls when the first frame of the animation
   * plays." The home grid woke the physics on every frame change, so a
   * settled throw would re-settle around a grown shape — but it also woke
   * objects nobody had touched, and those dropped the few pixels between
   * their placed position and the floor of their box (further for the heart
   * and the sun, whose small first frames sit mid-canvas). An object still
   * at its placed position needs no settling: every frame fits there by
   * construction, and containment runs while it sleeps regardless.
   *
   * Measured by displacement rather than by "was it ever grabbed": a click
   * is a grab that never moves, and the object it just stepped on should not
   * drop either. The margins absorb containment's sub-pixel corrections. */
  const wakeIfMoved = useCallback(() => {
    if (Math.hypot(pos.current.x, pos.current.y) > 0.5 || Math.abs(rot.current) > 0.1) {
      asleep.current = false;
      parked.current = false;
    }
  }, []);

  /* WHERE IT MEETS THE GROUND, in its own unrotated box (2026-11-01).
   *
   * For animating the object as a thing with weight. A squash has to press
   * into whatever it is resting on, not about the middle of a box that may be
   * lying on its side in a corner after a throw, or leaning into a wall on a
   * tilted phone. So this answers in the element's local frame: its centre of
   * mass, the point on its ground line directly "below" that along gravity,
   * and which way gravity points, as an angle in that same frame. Read only
   * when called, so it costs nothing per frame. */
  const ground = useCallback((): Ground => {
    const el = elementRef.current;
    const W = el?.offsetWidth ?? 0;
    const H = el?.offsetHeight ?? 0;
    const shape = shapeNow();
    const g = gravityDir.current;
    const downDeg = (Math.atan2(g.y, g.x) * 180) / Math.PI - rot.current;
    const reach = supportAt(shape.support, downDeg) * W;
    const t = (downDeg * Math.PI) / 180;
    const pivot = { x: shape.pivot.x * W, y: shape.pivot.y * H };
    return {
      pivot,
      contact: { x: pivot.x + reach * Math.cos(t), y: pivot.y + reach * Math.sin(t) },
      downDeg,
    };
  }, [elementRef, shapeNow]);

  return { reset, wake, wakeIfMoved, place, ground, rotationRef: rot };
}

/** See `ground` in useThrowable. Pixels, in the element's unrotated box. */
export type Ground = {
  pivot: { x: number; y: number };
  contact: { x: number; y: number };
  /** Gravity's direction in the element's own frame, degrees (90 = its own down). */
  downDeg: number;
};
