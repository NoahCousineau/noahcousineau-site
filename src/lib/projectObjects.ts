/**
 * The hand-shot object that stands for each project, and how big to draw it.
 *
 * Lives in lib/ rather than next to the home grid because it now has two
 * consumers: the grid tiles, where the object is clicked to play, and the
 * header of the project's own page, where the same object reappears —
 * 2026-08-22, Noah: "On all the project pages, the icon that is used on the
 * home page will return in the right... I don't want these hero icons to
 * animate as they do on the homepage, I want them to stay static."
 *
 * KEYED BY REAL PROJECT SLUG. The home grid calls the "more work" tile
 * "other", which is a display id and not a route; that translation happens at
 * the grid, so a page can look itself up by its own slug.
 *
 * CLICK-TO-PLAY OBJECTS IN THE TILES (2026-08-22, per Noah: "Right now we
 * have videos playing in the grid sections. Nothing's wrong with this, but
 * I'm looking for a more interesting interaction... I really enjoy how [the
 * about-me head] is looking and essentially want it to happen on the
 * homepage.")
 *
 * Frames are registered before export so the subject doesn't hop between
 * them, each with its own anchor: the apple holds its STEM (the only part
 * that survives being eaten), the heart and the sun their CENTRE ("Have the
 * heart grow from the center"; the sun "starting as a dot"), the flame its
 * BASE ("Have the flame growing from the base") and the ampersand its TIP
 * ("It starts from the bottom right corner and then traces out the '&'").
 * Valley Strong is matched by TEMPLATE — a house is drawn around a person,
 * and the person is only isolatable in frame 1, so frame 1 is located inside
 * each later frame. See tools/project-animations/build_objects.py.
 */

export type FrameAnimation = {
  /** Frame image paths, in order, starting at frame 1. Each is the WHOLE
   *  drawing as it stood at that stage. The physics outline is built from
   *  these (see `setShape` in ProjectHeader) and so is the still mark. */
  frames: string[];
  /**
   * What to PAINT, when that is not `frames`. Same length, same order: the
   * ink each stage ADDS, on transparent ground, so the stack of them is the
   * finished drawing.
   *
   * 2026-12-12, Noah: "Do not retrace lines. Make each line only appear
   * once."
   *
   * Only a drawn object needs this, and only because its frames are seven
   * separate PHOTOGRAPHS of one drawing. The drawing moved between shots —
   * measured, the ink present in one frame and gone from the next runs to
   * 4720 pixels, and by the fifth frame the box it sits in spans the whole
   * picture. ObjectFrames stacks a drawn object's frames, so a finished
   * frame covers the one below it whole, including its own shifted copy of
   * every line already on screen: the line is laid down again, a few pixels
   * over, once per frame. That is the retrace, and no tuning of the sweep
   * reaches it, because the sweep is a clip and the lines underneath are
   * being repainted.
   *
   * With layers, nothing repaints: a line keeps the pixels it was first
   * drawn with. Built by tools/valley-strong-layers.mjs, which explains how
   * the registration jitter is told apart from a genuinely new stroke.
   * Verified: 0 pixels of any layer land on ink an earlier layer drew.
   */
  layers?: string[];
  /** Intrinsic size of every (registered, identically sized) frame. */
  width: number;
  height: number;
  /**
   * How the object reacts as it plays.
   *
   * "rock" (default) kicks it a few degrees per frame, as though absorbing a
   * bite. "draw" is for Valley Strong, where a house is drawn around a person
   * — Noah: "I don't need each of the lines to shake like the others, but I
   * do want some sense that the line is being drawn on."
   */
  style?: "rock" | "draw";
  /**
   * For artwork that is DRAWN OUT rather than swapped: where each frame's new
   * mark begins and how far it reaches, in the canvas's own pixels, one entry
   * per frame (index 0 unused — frame 1 is the starting picture). On the home
   * grid each new frame is uncovered through a disc growing from (x, y) out
   * to radius r, so a line is drawn on from the end the pen started at, at
   * whatever angle it runs and however it curves, and the strokes follow one
   * another without a hold between them.
   *
   * 2026-11-01, Noah, on Valley Strong and the ampersand: "Since these depend
   * on being drawn out, let's have these feel like they're being drawn out
   * more instead of appearing in stages." They had been straight left-to-
   * right or bottom-to-top wipes, two seconds apart.
   *
   * Measured, not placed by eye: tools/project-animations/stroke_reveals.py.
   */
  strokes?: ({ x: number; y: number; r: number; dir?: number; len?: number } | null)[];
  /**
   * What the object does as each frame lands on the home grid, in place of
   * the plain rock. See components/home/objectFlourishes.ts.
   *
   * 2026-11-01, Noah: "have more charming and dynamic animations between
   * frames. For example, when the Sprouts apple is bitten, there should be a
   * little bit of a shake." Then, of the first pass: "a bit too much
   * wiggle... I don't want any shearing or stretching of the items... a
   * little too cartoony. I still want a bit of a stop motion feel." So every
   * one is a small nudge of a solid object — the apple shakes off a bite,
   * the heart hops, the sun turns, the flame sways — stepped like stop motion.
   * "none" for frames that go by too fast for a nudge to land.
   */
  flourish?: "bite" | "beat" | "burst" | "flicker" | "none";
  /**
   * How long each frame holds on the home grid while the object plays, in
   * ms. Defaults to the grid's own pace (see ProjectFrameAnimation). Set per
   * object from Noah's notes of 2026-11-01, as each one's story wants its
   * own speed: the apple eaten "faster... the whole eating animation should
   * take a total of about two seconds", the heart and sun "just slightly
   * faster from the small size to the big", the flame faster again, and the
   * ampersand "drawn almost instantaneously".
   *
   * Short enough, and the object plays its frames as one run, booking a
   * single slot for all of it rather than queueing for each — otherwise a
   * busy grid would stretch the apple's two seconds back out.
   */
  frameMs?: number;
  /**
   * Where each frame's artwork ends down the canvas, in canvas pixels.
   * Measured by tools/project-animations/frame_baselines.mjs.
   *
   * The frames of a set share one canvas, and the sets are registered two
   * different ways inside it. The flame, the apple and the ampersand were
   * built base-aligned: every frame's ink ends at the same y, so a small
   * early frame already sits where the finished one does. The sun and the
   * heart were built to grow from their MIDDLE — "Have the heart grow from
   * the center", the sun "starting as a dot" — so their first frame hangs a
   * third of a canvas above the floor.
   *
   * 2026-11-27, Noah, on seeing that on a project page: "now there's a lot
   * of empty space around the icon when it's at a smaller size... the small
   * flame should be on the bottom like the rest of the icons. As it
   * animates and grows, there shouldn't be any blank empty space around
   * it." So the renderer seats every frame's ink bottom where the finished
   * frame's is, and a growing object grows up off the floor.
   *
   * NOT USED FOR A DRAWN OBJECT. Valley Strong's frames stack — each is the
   * drawing so far plus one new stroke — so their registration is
   * load-bearing, and the differences between them are real marks appearing
   * lower down rather than drift. It is measured for the record and left
   * out here on purpose.
   */
  inkBottom?: number[];
  /**
   * The frame the drawing STARTS from, 1-based. Default 1 — the whole set
   * is drawn.
   *
   * 2026-11-27, Noah, on the Valley Strong mark: "We still have this
   * floating like earlier. Please correct this and also make sure it has
   * the drawn animation like we had before."
   *
   * Its frame 1 is the stick figure alone, and the figure's feet are drawn
   * 28 canvas pixels above where the floor line will go. The body is
   * seated on the finished sheet (ProjectHeader passes `heroFrame` as the
   * silhouette — one outline for a drawing, see ProjectFrameAnimation),
   * so with only frame 1 showing, the figure hung 18px clear of the
   * header's rule with nothing underneath it, and held there for the whole
   * FIRST_HOLD_MS at the top of every loop. Measured on the built page:
   * rule at y 785.9, the drawing's floor line at 785.9 — dead on it — and
   * the figure's feet at 767.6.
   *
   * Starting at frame 2 means the ground is already under the figure when
   * the loop opens, and the walls, roof and smile are drawn around them.
   * Noah chose this over drawing the ground in quickly: nothing ever hangs
   * in the air, at the cost of the beat where the ground arrives.
   */
  baseFrame?: number;
  /**
   * Where the loop opens in the BAR, 1-based, when that should be later
   * than `baseFrame`. Default: `baseFrame`.
   *
   * 2026-11-27, Noah, on a screen recording of the SoCal Earth page: "the
   * orange sun icon in SoCal Earth is floating above with empty space
   * around it. This shouldn't be the case."
   *
   * The sun is right in the page header — it stands on the page's rule, and
   * the seating check in qa/project-objects.mjs measures every frame onto
   * one line. The bar mark is a different problem with the same symptom.
   * It is 33px across and has no floor at all: `.proj-bar-symbol` is
   * centred on the chrome's centreline beside the © and the title. At that
   * size a frame that is a fraction of the finished mark is a speck adrift
   * in an empty box.
   *
   * MEASURED, not judged by eye. Each frame's ink box, as a share of the
   * finished frame's, by diagonal:
   *
   *     sprouts        112  109  102  100  100     (the apple is eaten, so it shrinks)
   *     cac             51   65   71  100
   *     socal-earth     22   41   71  100
   *     olympics        16   32   66   85  100
   *     ampersand       22   51   84   97   98  103  100
   *     valley-strong   39   66   69   70   86  100  100
   *
   * The break in that data is between 51% and 65%, so the bar opens at the
   * first frame at 60% or more — 20px of the 33, where 51% is 17 and SoCal
   * Earth's opening dot is 7. Noah chose this over showing a still mark or
   * blowing every frame up to fill the box: "start it past the tiny
   * frames", so the bar keeps the animation he asked for on the 27th and
   * never shows the stages that do not read at that size.
   *
   * The PAGE HEADER is untouched by this and still plays every frame from
   * `baseFrame`: at 367px the dot is a sun rising, not a speck.
   *
   * AND THE FLAME IS OUT OF IT (2026-12-12). Noah, with a screenshot of the
   * Cultural Olympiad bar: "Make sure this starts with the first/smallest
   * flame frame. Right now it's starting at a middle frame." The 60% rule
   * above is a default, not a finding — it was derived from one reading of
   * "start it past the tiny frames", and the flame is the object he has
   * now looked at and decided otherwise about. It opens at 1 and climbs,
   * which for a flame is the whole point: it catches. The rule still holds
   * for the rest, and 16% of the finished flame at 33px is 5px of ink,
   * which is why this is a per-object call rather than a change to it.
   */
  barFrame?: number;
};

/*
 * AND IT IS ALLOWED TO BE TINY (2026-11-28).
 *
 * There was a rule here for a day that stopped the page header opening on
 * a frame under 35% of the finished mark, because Noah had said of the
 * flame: "Make sure that there's not a blank space around the frame when
 * it's smaller." Read as "never show it small", which it was, that took
 * the first two frames off the flame and one each off the sun and the
 * ampersand.
 *
 * Wrong reading. Noah, the next morning: "The flame for the cultural
 * olympiad page isn't going to its smallest size. Let's make sure this
 * happens. The same thing for the SoCal Earth sun icon." The growth IS the
 * animation — the sun starting as a dot is the thing he asked for in the
 * first place — and what he wanted fixed was the frame floating in blank
 * space, which `inkBottom` and `seat()` already handle by putting every
 * frame's ink on the page's rule.
 *
 * So the header plays every frame from frame 1 again. `barFrame` stays:
 * that is the 33px mark in the top-left, where a frame at a sixth of the
 * finished size really is a speck, and it has not been complained about.
 *
 * AND THE SPACE AROUND IT IS THE PILE'S JOB, NOT THE FRAME'S (2026-11-28).
 * Noah, a third time: "There is still empty floating space around icons
 * like the soCal Earth sun when it's at it's smallest." `inkBottom` had
 * only ever answered the vertical half. What was left was that the mark
 * collided as its FINISHED frame while painting its opening one, so it
 * reserved a sun-sized hole and then drew a dot in the middle of it. The
 * outline follows the picture now, and the mark is released first so the
 * pile packs around whatever size it is showing — see `setShape` and
 * `grownSrc` in lib/useDropField, and "The pile packs around the mark it
 * can see" in CLAUDE.md. Nothing here changes: every frame still plays,
 * however small.
 */

export type ProjectObject = FrameAnimation & {
  /**
   * Rendered height as a fraction of the home grid's ROW height.
   *
   * NOT eyeballed per object. Every animation is built so its final frame
   * matches the apple's size, and the fraction is then derived from each
   * set's canvas width relative to the apple's — which is what makes a tall
   * flame and a round heart read as "about the size of the apple", Noah's
   * words, instead of one axis agreeing while the other runs away.
   */
  heightFraction: number;
  /**
   * The frame the project page's header shows, standing still — Noah: "They
   * will also be at the largest size they are in the animation sequence
   * (either frame 1 or the final frame)."
   *
   * Measured, as the geometric mean of each frame's opaque bounding box.
   * Sprouts is the only set that SHRINKS (621 -> 546 across five frames, the
   * apple being eaten), so it alone shows frame 1; every other object grows
   * into its last frame. Two sets peak one frame early by a hair — the
   * ampersand at 640.6 against 624.1, Valley Strong at 511.7 against 510.3 —
   * but that is bounding-box noise as a tube is tidied and a line is
   * straightened, not the artwork getting smaller, and the finished drawing
   * is the one that belongs at the top of the page.
   */
  heroFrame: number;
};

export const PROJECT_OBJECTS: Record<string, ProjectObject> = {

  "valley-strong-credit-union": {
    frames: [1, 2, 3, 4, 5, 6, 7].map(
      (n) => `/assets/home/project-animations/valley-strong/${n}.webp`
    ),
    /* ONE LINE, ONCE — see `layers`. The figure is layer 1 and the six
       strokes of the house are laid around it, each on fresh ground. */
    layers: [1, 2, 3, 4, 5, 6, 7].map(
      (n) => `/assets/home/project-animations/valley-strong/layers/${n}.webp`
    ),
    width: 700,
    height: 496,
    heightFraction: 0.315,
    heroFrame: 7,
    style: "draw",
    /* THE FIGURE IS THE ORIGIN (2026-12-12). Noah: "Remember that the
       stick figure is the origin and the house needs to be quickly
       sketched around him."

       This was 2 — the loop opened with the floor already under him and
       that stroke was never played, a hedge from when the first frames
       were thought too sparse to show. Read against what he has now said,
       it was backwards: the figure alone IS the opening image, and the
       floor is the first of the six lines drawn around him. */
    baseFrame: 1,
    /* THE PEN TRAVELS ALONG THE LINE (2026-11-27). Noah: "The valley
       strong icon still doesn't feel like it's being drawn. Rather it looks
       like frames morphing into one another. A while ago we had the icon
       look like each individual line around the house was being drawn."

       It was uncovered through a disc growing out of `x,y`. For a short
       mark that reads as a pen; for a 400-pixel floor it is a bloom that
       opens in every direction at once, and a bloom over a line that is
       already half there is exactly what "morphing" looks like.

       `dir` and `len` turn it into a sweep instead: a straight edge, square
       to the stroke, travelling `len` canvas pixels from `x,y` in the
       direction `dir`. Nothing ahead of the edge is on screen, so the line
       arrives end to end the way it was drawn.

       BOTH NUMBERS ARE MEASURED, not eyeballed, and RE-MEASURED on
       2026-12-12 off the layers rather than the raw frames. The old pair
       was taken from a plain frame-to-frame difference, so the
       registration jitter was inside it — which is how the left roof came
       to claim 445px of travel when its own ink spans 322, and the smile
       240px when it is a 59px curl on the figure's face. Each is now the
       far end of that stroke's OWN ink from where the stroke starts:

           floor        1.9deg   392px      left roof   -21.9deg   322px
           left wall  -86.7deg   292px      right roof   23.7deg   346px
           right wall -88.2deg   261px      smile       -57.4deg    59px

       which is the floor left to right, both walls bottom to top, the left
       roof up from its eave to the peak, the right roof down from the peak
       to its own eave, and the smile last. `r` is kept: it is what a sweep
       falls back to if `dir` is ever missing. */
    strokes: [
      null,
      { x: 141, y: 436, r: 392, dir: 1.9, len: 392 },
      { x: 128, y: 437, r: 292, dir: -86.7, len: 292 },
      { x: 518, y: 428, r: 261, dir: -88.2, len: 261 },
      { x: 44, y: 167, r: 322, dir: -21.9, len: 322 },
      { x: 344, y: 40, r: 346, dir: 23.7, len: 346 },
      { x: 330, y: 233, r: 59, dir: -57.4, len: 59 },
    ],
  },
  "sprouts-farmers-market": {
    frames: [1, 2, 3, 4, 5].map((n) => `/assets/home/project-animations/sprouts/${n}.webp`),
    width: 700,
    height: 689,
    heightFraction: 0.36,
    heroFrame: 1,
    flourish: "bite",
    inkBottom: [652, 652, 652, 652, 652],
    // Four bites, first to last in just under two seconds.
    frameMs: 620,
  },
  "corita-art-center": {
    frames: [1, 2, 3, 4].map((n) => `/assets/home/project-animations/cac/${n}.webp`),
    width: 700,
    height: 714,
    heightFraction: 0.367,
    heroFrame: 4,
    barFrame: 2,
    flourish: "beat",
    inkBottom: [519, 551, 575, 675],
    frameMs: 1500,
  },
  "socal-earth": {
    frames: [1, 2, 3, 4].map((n) => `/assets/home/project-animations/socal-earth/${n}.webp`),
    width: 700,
    height: 724,
    heightFraction: 0.37,
    heroFrame: 4,
    barFrame: 3,
    flourish: "burst",
    inkBottom: [426, 493, 588, 685],
    frameMs: 1500,
  },
  "cultural-olympiad-poster": {
    frames: [1, 2, 3, 4, 5].map((n) => `/assets/home/project-animations/olympics/${n}.webp`),
    width: 700,
    height: 931,
    heightFraction: 0.428,
    heroFrame: 5,
    /* Opens on the smallest frame and catches, per Noah on 2026-12-12 —
       see "AND THE FLAME IS OUT OF IT" on `barFrame`. */
    barFrame: 1,
    flourish: "flicker",
    inkBottom: [881, 881, 881, 881, 881],
    // Catches fast, like a flame does — Noah: "speed up the flame of the
    // cultural olympiad" — then keeps burning; see burnPattern.
    frameMs: 550,
  },
  // The "more work" tile. A length of blue tube laid out by hand into an
  // ampersand, growing from its free end — Noah: "It starts from the bottom
  // right corner and then traces out the '&'."
  //
  // ALMOST AT ONCE (2026-11-01). It was briefly drawn on like the house, each
  // length uncovered through a growing disc — but the tube is re-laid between
  // shots, so where the old and new photographs disagreed the disc's edge
  // showed as a circle cut through the tube. Noah: "there's a weird effect
  // happening where a circle is appearing. Make the & drawn almost
  // instantaneously." So it runs its seven frames as plain cuts, one per
  // eighteenth of a second: a third of a second from first stage to last,
  // too fast for anything but the tube whipping into shape.
  "more-work": {
    frames: [1, 2, 3, 4, 5, 6, 7].map(
      (n) => `/assets/home/project-animations/ampersand/${n}.webp`
    ),
    width: 700,
    height: 760,
    heightFraction: 0.395,
    heroFrame: 7,
    barFrame: 3,
    flourish: "none",
    inkBottom: [719, 720, 719, 719, 719, 720, 718],
    frameMs: 56,
  },
};

/**
 * How far frame `i`'s picture is slid DOWN its own box so that its ink ends
 * on the same line as the finished frame's, as a fraction of the box height.
 *
 * One definition, two readers. ObjectFrames turns it into the `translateY`
 * that seats the picture; ProjectHeader adds it to the pivot of the
 * silhouette the physics collides with, so the outline sits where the
 * picture is rather than where the raw artwork is. They were the same
 * arithmetic written twice, and the second copy is exactly the kind that
 * goes stale.
 *
 * Zero for a DRAWN object and for anything with no `inkBottom`: their
 * frames are not re-seated, so there is nothing to correct for.
 */
export function seatFraction(object: ProjectObject, i: number): number {
  if (object.strokes || !object.inkBottom) return 0;
  const dy =
    (object.inkBottom[object.heroFrame - 1] ?? 0) - (object.inkBottom[i] ?? 0);
  return dy / object.height;
}
