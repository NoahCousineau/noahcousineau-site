# CLAUDE.md — noahcousineau.com

@AGENTS.md

## What this project is

Portfolio site rebuild (Next.js 16, App Router, TypeScript, Tailwind v4).
Migrating off Webflow. Content for ~13 project case-study pages lives in
`src/content/projects.json`; `src/components/project/ProjectGroup.tsx` is the
generic renderer that turns that JSON into the image/video grids on each
`/work/[slug]` page.

## Artboard-unit system (critical — read before touching layout)

Everything is sized in a custom unit `--u` = 1/1920 of the container width,
NOT px/vw/vh. `calc(var(--u) * N)` is the standard pattern throughout the
codebase. When asked to resize/reposition something, convert to this unit
system rather than using raw pixels.

Key constants in `ProjectGroup.tsx`:
- The grid's left/right page margin is `--grid-margin` in globals.css —
  **178** units on a desktop, 225 on a phone. (This line used to say
  `GRID_MARGIN_UNITS = 40`, which was wrong by a factor of four and sent a
  centred-cell calculation 100px off before it was checked on the page. The
  constant moved into CSS so a media query could change it; the number it
  carried was 178, and the comment at ProjectGroup.tsx:164 still says so.)
- `GAP_UNITS = 48` — gap width in "gapped" rows (poster-style rows), used
  as BOTH the padding round the row and the gutter between its cells.
- `IMAGE_QUALITY = 100` — next/image quality param used site-wide.

### A single cell centred at one column's width

The "Best Brunch" zine's 9-10 spread sits alone, centred, exactly as wide
as a cell in the two-up rows above it. There is no "half width" flag and
none is needed — the row's own aspect does it:

    content   1920 - 2x178            = 1564u
    gapped    1564 - 2x48             = 1468u   (the row's inner width)
    one cell  (1468 - 48) / 2         =  710u
    its height at that width          =  505.875u for a 2000x1425 picture
    the row   aspect 1468/505.875 + objectFit "contain"

`contain` then fits the picture by HEIGHT and centres it in a box the full
width of the row. Measured on the built page at 1512: 559.0px against the
two-up cells' 559.1, centred on the grid's own centre to within 0.1px.

**Such a row needs `phoneAspect` or it halves itself on a phone.** A phone
collapses every row to one column but keeps the row's aspect, so `contain`
goes on fitting the picture to a 2.9:1 box and paints it half the width of
every other picture in the section. `phoneAspect: "2000/1425"` — the
media's own shape — is what makes it fill the column like its neighbours.

## Project grid content model (`projects.json`)

Each project's `pageData.groups[]` is a named section (e.g. "Gallery
Material", "Social Media") containing `rows[]`. Each row has an `aspect`
("w/h" string) and `cells[]`. Two rendering paths per cell:

- **`fit: true`** — cell height is driven by the image's OWN natural aspect
  ratio at its column width; the row's declared `aspect` is ignored. Used
  when you want the grid to hug the image exactly.
- **`scale: N`** (20–200) — image renders inside a box locked to the row's
  `aspect`, scaled via CSS transform from center. Use for intentionally
  under/oversized images inside a fixed-size cell.

### The "gap under image" bug and its fix

When two `fit: true` cells sit side-by-side in a row and their SOURCE
images have even slightly different aspect ratios (or the columns end up
a few px different in width, e.g. because of a border), each cell computes
its own height independently — the shorter one leaves a visible gap below
it before the row's bottom rule.

**Fix:** add `cropAspect: "W/H"` (a locked shared aspect ratio, usually
matching one of the two source images' actual pixel dimensions) to BOTH
cells in the row. This makes `object-cover` top-aligned crop each image to
the exact same height regardless of column-width rounding.

Also: prefer an absolutely-positioned overlay div for the divider line
between cells over a CSS `border-left` on the second cell — a border steals
a few px of that cell's width from the grid track and reintroduces the
mismatch this fix is trying to solve.

**And then do not clip it.** A GAPPED row's divider is positioned out into
the gutter — `right: -24u - rule/2`, 15.8px past its own cell on a 1512
window — so an `overflow-hidden` on the wrapper holding it deletes it
silently. That is exactly what happened: the gapped rows shipped with a
seam in the DOM, at the right width, in the right colour, and 38px of
unbroken white where a reader was looking for it. The media is clipped by
`Cell`'s own root div in all three of its branches, so the wrapper never
needed to clip anything. A plain row's seam sits at `left: 0` inside the
cell and is unaffected, which is why break bread's lines were there the
whole time and the new section's were not.

**It also has to be as tall as the ROW, not as tall as the picture.** A
gapped row holds its pictures GAP_UNITS clear of the rule above and below,
so a `top-0 h-full` seam stops 38px short at each end on a 1512 window and
reads as a floating tick. It reaches back out by exactly that padding —
`top: -48u`, `height: 100% + 96u` — which lands its ends ON both rules:
measured 0.0px of gap at each end. GAP_UNITS is now spent three ways in
one row (the padding, the gutter, this overhang) and they are the same
artboard measure, so they move together.

### `sizes` buys a RUNG, not a width

`cellSizes` writes the `sizes` attribute, and the browser turns it into a
device-pixel figure and picks the first rung at or above it — [640, 750,
828, 1080, 1200, 1920] for a `fit` cell (`optimised()`), Next's own
deviceSizes up to 2560 for everything else. So an over-ask does not cost a
little, it costs a whole rung. Two cases were over-asking, both found by
weighing the page:

- **A gapped row is narrower than its content box** by `GAP_UNITS` a side
  plus one per seam, so its two-up cell is 710 units and not 782 — 37vw,
  not 41. On a retina 1512 window that 11% was the difference between the
  1200 rung and the 1920: six pictures came down at w=1920 to be painted
  526 CSS px wide.
- **An `objectFit: "contain"` cell paints less than its box.** Give such a
  cell its own `w`/`h` and the shortfall is exactly media-aspect over
  row-aspect, computed rather than guessed. The zine's 9-10 spread was
  asking w=2560 — the whole 2000px source — for 559 CSS px of picture.

Both only ever shrink the number, and both stay above the cell's real
need: 38vw on a retina 1512 is 1148 device px against the 1200 that gets
fetched. Proof that nothing got softer, rather than an argument that it
could not have: the w=1920 and w=1200 variants of one spread, each
resampled to the 1052 device px it is actually painted at, differ by a
**mean of 1.96 of 255**, and the densest block of 6pt names in the two is
indistinguishable.

**Check the blast radius by diffing the attribute itself.** Every project
page's `sizes` strings were compared against the live site before and
after: five pages byte-identical, and on Corita exactly seven cells moved
(six 41vw -> 38vw, one 82vw -> 38vw). That is a cheaper and more certain
answer than reasoning about which rows take which branch.

**A rung is not the only thing in the bytes.** `/_next/image` serves the
ORIGINAL file untouched when the rung is close to the source width — w=1920
off a 2000px source came back at exactly the source's 472,630 bytes —
which is why the same picture can get *larger* one rung up and why these
numbers have to be measured per file rather than reasoned about.

**A row can turn its dividers off** with `"seam": false`, honoured by
gapped and plain rows alike. The pink inserts under the zine are two
sheets of flat magenta with a white gap down the middle — Noah: "it's a
bit redundant" — and he is right: the gap already divides them, so a rule
inside it is a line drawn on a line. It is a ROW flag, because a divider
belongs to the pair either side of it and "off on this cell, on for its
neighbour" has no sensible answer.

### Drop shadows on images

Use `shadow: true` on a cell + `fit: true` (not `scale`) so the shadow is
applied to an element whose box IS the actual visible image — applying a
shadow to a `scale`+`fill`+`object-contain` wrapper creates visible dead
space around the "shadow" that doesn't track the image's real edges.

## Password gate

Protected `/work/*` pages require `SITE_PASSWORD` (see `.env.local`,
template in `.env.example`). The gate cookie does not always persist across
fresh page loads in automated browser sessions — if you're testing with a
headless browser and hit a password wall unexpectedly, just re-submit
`/password`.

## Commands

```bash
npm run dev             # http://localhost:3000
npm run build            # production build — run this after any layout change
npm run lint
npm run qa:responsive    # overflow + JS errors at 3 breakpoints (needs dev/start running)
npm run qa:assets        # every image decodes on every project page (needs dev/start running)
npm run qa:motion        # Apple's motion sheet on first touch (even mid-load), tilt on from load, objects move
npm run qa:theme         # the rotating head's sprite sheet matches the active theme
npm run qa:404           # the 404's clock lockup, and the away screen staying down on it
npm run qa:objects       # each project page's mark loops, nudges, holds when grabbed, bar animates
# qa/.settlejitter.mjs and qa/.firstcut.mjs (run directly) answer "is the
# header jittery?" and "how soon does the mark start?" — both record from
# BEFORE the page's own scripts, which is the only way to see the drop.
# qa/.restafterthrow.mjs, .handpose.mjs, .handrock.mjs, .pilerest.mjs,
# .pilestuck.mjs and .handbalance.mjs answer "does a THROWN thing stop?"
# — see the note below. .handbalance.mjs needs no server: it recomputes
# the balance rule offline from the artwork's own alpha channel.
# qa/.gaps.mjs, .pocket.mjs and .edge.mjs answer "is there empty space
# around the mark?" — .gaps.mjs prints the gap between every pair of
# neighbours along the rule over several loads, so the mark's own gaps can
# be read against the pile's; .pocket.mjs holds one page on one frame and
# shoots it; .edge.mjs asks whether the finished mark overflows the header.
# All three read the DECODED ALPHA through each element's own transform, so
# a tilted body is measured where its ink lands and not by its axis-aligned
# box — the first version of .pocket.mjs did the latter and reported a
# seated sun as floating 257px. qa/.phoneshot.mjs shoots the header at a
# phone width and in dark mode.
# qa/.sheet.mjs is the one to reach for FIRST when the complaint is about
# how something looks: the same page N times, each shot the moment the mark
# is on its opening frame and everything has stopped, stacked into one
# column. The spread load-to-load is the whole story and a median hides it.
# qa/.watch.mjs follows one mark through a whole loop instead, logging
# where its ink is on every frame and how far every other body moved while
# it grew — that is how "nothing shoves the pile" and "the mark rests
# tilted 23 degrees" were established. Both take SLUG and DIR, which are
# NOT the same string: the flame is /cultural-olympiad-poster, DIR=olympics.
# qa/.scrollperf.mjs answers "is the scroll choppy?" — it scrolls a page in
# wheel steps and prints the gap between animation frames, the count over
# 20ms and 33ms, and any long task. VW/VH/DPR/DELTA/GAP/SETTLE set the
# viewport, the pixel ratio, the wheel step and whether it waits for the
# pile to settle first.
# qa/.float.mjs answers "does the mark ever leave the rule?" — it holds
# each frame of the loop in turn and measures the painted ink's lowest
# pixel against the rule, after the pile has landed. Run it after anything
# that touches setShape, seat(), inkBottom, or how a mark comes to rest.
```

All QA scripts hit `http://localhost:3000` unless `QA_BASE` says otherwise, and
each one now preflights its routes: a base that answers but is not this site
(a stale server on the port), or a route that no longer exists, stops the run
with exit 2 instead of quietly measuring 404s. That had been happening —
`qa:responsive` was testing a removed project page and calling it clean, and
`qa:assets` reported "All 0 images decoded" as a pass. If you add a route to a
check, use one that exists.

`http://localhost:3000/dev/mobile` — every route in live phone-sized frames,
side by side, with a device and zoom control. Dev only (404s in production).
Hot reload reaches inside the frames, so it is a place to edit from rather
than just look at. See `src/app/dev/mobile/page.tsx`.

Note that the artboard unit makes the whole design scale linearly with
viewport WIDTH, so at 390px `--u` is 0.203 and the site is the desktop layout
at a fifth the size — it fits, nothing overflows, but the smallest type lands
around 4px. Making mobile READ means real layout decisions (reflow, a
type floor, a different hero), not a bug ## Motion permission

`src/lib/tiltInit.ts` is an inline `<head>` script that owns every iOS
`requestPermission` call and marks `<html data-tilt>`. It asks silently on load
(a phone that answered before gets tilt immediately) and then asks inside the
reader's first touch anywhere, loading screen included, before the site's
JavaScript arrives. Apple's sheet cannot appear with no touch at all. Noah has
turned down both a "tap to tilt" notice and a "tap to enter" screen, so do not
put anything on screen to invite the ask. `lib/deviceTilt.ts` only listens to
`window.__ncTilt` for the answer. Test with `qa/tilt-permission.mjs`, whose
stub applies the spec's activation rules; Chrome's `navigator.userActivation`
cannot stand in for them.

hem.

## The home grid, and where the objects went

**The home grid plays video now (2026-11-27).** Noah: "people aren't seeing
my work soon enough." Each tile plays its project's own clip — on hover on a
desktop, whenever the tile is on screen on a phone — behind the same white
title box as before. The clips are small muted loops cut from the full
exports by `tools/build-grid-loops.mjs` and served from `public/assets`, NOT
from the video CDN: see `lib/gridLoops.ts` for why, and for how to add Valley
Strong's when Noah makes one (it is the only project with no video).

**The clay/paper objects moved to the project pages.** They are no longer in
the home grid at all. Each one now plays in its own page's header, in place
of the still frame that used to sit there — `components/project/ObjectFrames.tsx`,
which plays frames and nothing else, because the header's object is already a
physics body in `useDropField` and `ProjectFrameAnimation` brings its own.
It starts as the object lands (`onRest` on the drop field) and then LOOPS,
the way the home grid did: hold on frame 1, play through, rest on the
finished object, quick stepped rewind, again. Grabbing it freezes the frame
it is on and letting go carries on from there (`onHoldChange`). Each cut
lands with the same small rigid nudge the grid used — the moves in
`components/home/objectFlourishes.ts`, reused rather than rewritten, with
the one difference that they are posed about the object's own base instead
of against real gravity, since the drop field publishes no ground. The same
component animates the little symbol in the sticky bar, which starts when
the bar fades in and never pauses, as nothing there is draggable.

**Every frame sits on the same line.** The sets are registered two ways
inside their shared canvas: the flame, apple and ampersand are base-aligned,
but the sun and the heart were built to grow from their MIDDLE, so their
first frame hung a third of a canvas above the floor and read as a small
object floating in empty space. `inkBottom` in `lib/projectObjects.ts` is
where each frame's artwork actually ends (measured by
`tools/project-animations/frame_baselines.mjs`), and `ObjectFrames` shifts
each frame by the difference from the finished one. The element box never
changes, so the physics body is untouched — only the picture inside it
moves. NOT applied to a drawn object: Valley Strong's frames stack, so their
registration is the drawing. `qa:objects` guards this by reading the decoded
pixels, not the table, so it cannot agree with a mistake in its own input.

`ProjectFrameAnimation.tsx` — the throwable, self-looping version — is no
longer mounted anywhere. It is kept rather than deleted: nothing imports it,
so it costs nothing in the bundle. The notes below describe IT and the
shared data in `lib/projectObjects.ts`; frames, paces, strokes and
flourishes all still apply, since `ObjectFrames` reuses the same tables.

Each plays at its own pace (`frameMs` in
`lib/projectObjects.ts`: the apple eaten in ~2s, the ampersand in a third of
a second, as plain cuts). Each cut lands with a small nudge — the apple's
bite shake, the heart's hop — defined in `components/home/objectFlourishes.ts`
and chosen by `flourish`; the sun alone holds a slight final turn and the
finished flame keeps burning (`FINALES`, `burnPattern`: a stepped boil plus
flares to the previous photographed frame). Noah turned down squash, stretch and shear as "too cartoony":
nudges are rigid (rotate and shift only), small, and stepped at 18fps for a
stop-motion feel. Keep them that way. They animate a wrapper INSIDE the
throwable element, anchored to where the object is resting (`ground()` from
`useThrowable`); never animate the throwable element itself, the physics owns
its transform. A frame change must never drop an icon nobody has moved —
that is why it calls `wakeIfMoved`, not `wake`. Valley Strong has `strokes`:
each frame is drawn on through a disc growing from where its new stroke
starts (measured by `tools/project-animations/stroke_reveals.py`), and its
physics uses the finished drawing's outline for every frame — per-frame
outlines made the stick figure fall and bounce on every loop once tilted. The same
was tried on the ampersand and dropped — its tube is re-laid between shots,
so the disc's edge showed as a circle. Loops end with a quick stepped rewind.
Cuts are booked ahead in a page-wide slot book (`bookCut`) so no two objects
change frame within 250ms of each other — Noah asked for that specifically.

## Favicon

The mark is Noah's circled C, `src/app/icon.svg`. Phones and many crawlers do
not use the SVG, so `src/app/favicon.ico` (16/32/48) and
`src/app/apple-icon.png` (180, white square, since iOS fills transparent
corners with black) are rendered from it by `node tools/icons/build-icons.mjs`.
Rerun that script if the SVG changes. This `favicon.ico` is NOT the stock
Next.js triangle: that one was deliberately deleted on 2026-08-30 and later
swept back in by accident. Check the image before deleting or replacing it.

## The clock lockup, and the 404 that no longer wears it

`ClockFace.tsx` is the white disc, the live watch, and a phrase arced above and
below it. Its geometry took several rounds to get right, so don't copy the arc
maths elsewhere. `AwayOverlay` ("It's Time To" / "Contact Noah") is its one
caller now; `NotFoundLockup` is the shape it uses. Sizes live in
`lib/clockLockup.ts` and are written against `--u`, so whatever element carries
them needs the `artboard` class. The arc words are written in real capitals
rather than uppercased in CSS: Chrome applies `text-transform` to SVG text and
Safari does not.

**THE 404 IS NOAH'S OWN ARTWORK NOW** (2026-11-27). A chalk 4, a felt 0 and a
clay 4 on black, a red clay arrow pointing at the © mark, which is the way
home. The numerals float where they are placed and can be dragged and thrown;
on a phone a thrown one then moves with the tilt. It replaced the clock, which
was the right answer only while the page had no artwork of its own.

**IT IS LAID OUT ON A STAGE**, and that is the part to understand before
changing anything there. The stage is the largest rectangle of the
reference frames' own proportions that fits the window, centred in it, and
every size and position is a fraction of it — which is what makes the
numerals, the gaps between them, the arrow, the mark and the float all
scale as one object. The first version sized each piece against the
viewport and placed it at a percentage of the viewport, which are two
different things: at 1512x700 the numerals were capped by the height while
the gaps were set by the width, so they came out small and strewn, and at
900x1000 the blue 4 overlapped the 0.

The page also **pins itself to dark and hides the theme switch** while it
is mounted (`ForceDarkTheme`, and `[data-force-dark]` in globals.css), and
puts both back on the way out: a 404 is somewhere people arrive by
accident, and it should not leave the site in a mode they never chose.

And **the phone's tilt only switches on once a numeral has been touched**.
Turning a phone publishes a new gravity direction and `useThrowable` wakes
a sleeping body when that direction moves — deliberately — so carrying the
phone was enough to make all three slide off their places before anyone
had touched the screen.

Everything about where the pieces sit was measured off the two reference
frames Noah supplied, not judged by eye — the per-piece percentages, and the
arrow's 45-degree turn, are in the long note at the top of
`components/notfound/FourOhFour.tsx`. Three things there are load-bearing:

- **The artwork is trimmed to its ink**, so an element's box IS its ink box and
  the reference percentages land straight on `height` and `left`/`top`. Re-export
  with `sharp().trim()` if these are ever regenerated.
- **Every size is a `min(dvh, vw)` pair.** A height in `dvh` alone holds the
  reference on a 16:9 window and runs the numerals off the sides of a short
  wide one.
- **The float is a CSS animation on an inner wrapper, never on the numeral**,
  because `useThrowable` owns that element's transform — the same rule the
  nudges follow. `ThrowableGlyph` drops the class at the first touch, since
  from then on the numeral is the physics'.

The page still holds the away screen down through `SuppressAwayScreen` and
`lib/awayScreen` — a 404 keeps whatever URL was typed, so there is no path to
match on. `npm run qa:404` covers the arrangement at four viewports, that each
numeral floats and that the three are not in step, that one can be thrown AND
COMES TO REST, and that the mark lands you home — with the home page as a
control so the away-screen half cannot pass by simply never seeing the screen.

## Everything has to come to rest after a throw

Noah, 2026-11-27: "In general make sure things come to a rest after being
thrown." Two separate things could not, and the same shape of bug was behind
both: a balance rule that declares a pose precarious, a topple torque that
therefore never switches off, and a sleep check that is gated on the topple
being quiet. Nothing ever stops.

**The footer hand could not rest in ANY pose.** `TOPPLE_TIP` in
`lib/useThrowable.ts` was asking the centre of mass to sit 0.72 of its own
height inside each end of the base — a 36-degree tip angle, where a cube on
its face manages 45. Recomputed offline over all 360 poses the hand can land
in, zero came back balanced, so the torque ran at 160-700 deg/s² at every
angle forever. It is two regimes now: a modest margin for a shape lying
down, the old aggressive one for a shape up on end, ramped between. That
distinction, and not the tip angle, is what separates "lying on its side"
from "standing on its wrist" — the wrist-stand is genuinely the steadier of
the two, which is why no single threshold could reject it and leave anything
else standing.

**One body of the header pile in thirty-one** had the same argument with its
own watchdog: the watchdog parked it, `topple()` found the same precarious
pose the next frame and woke it again. `parked` on a Body is the watchdog
having the last word, and only an outside disturbance lifts it. Same idea as
`propped()` one step out — see the note there.

**Both files now have a settle watchdog**, and `useThrowable`'s is new: if a
thing has not got anywhere in 1.5s it is put down where it is, whatever is
pushing it. It is a backstop, not the mechanism — with the balance rule
fixed, the ordinary sleep path does the work.

WHY A SEVEN-SECOND TEST NEVER CAUGHT ANY OF THIS: `qa:throws` watches a
thrown object for 7s and reports when it last moved, which is the right
question for "how long does it take to settle" and useless for "does it
settle at all". The hand was still rocking at 40 seconds. Measure a throw
over tens of seconds, not a few.

Rejected, with the measurement, so it is not tried again: contact damping on
the topple (plausible — a toppling object is rubbing on the floor and had no
damping at all) stops everything but leaves the hand resting on its wrist in
2 of 20 throws, because it weakens the topple enough that the watchdog parks
it mid-tip. Fixing the balance rule gives 20 of 20 stopping, none of them
upright, and a median of 5.4s against 7.5s.

## A growing icon must never look like it is floating

Two separate bugs with one symptom, both fixed on 2026-11-27, both easy to
reintroduce.

**In the page header** every frame of an animation is seated so its ink bottom
lands on the same line — the page's rule — through `inkBottom` in
`projectObjects.ts` and `seat()` in `ObjectFrames`. Without it the sun's opening
dot hangs in mid-air where the finished sun's middle will be. `qa:objects`
measures the spread across frames and fails on "a small frame is floating", so
this one is guarded.

**Two places that check cannot reach**, because neither is about a floor:

- `baseFrame` — where the loop OPENS. Valley Strong's frame 1 is a stick figure
  whose feet are drawn 28 canvas px above the floor line that frame 2 adds, so
  opening on frame 1 hung a figure over the rule for 2.6s every loop. It opens
  on frame 2 instead, with the ground already under it.
- `barFrame` — where the loop opens IN THE TOP-LEFT BAR, which is 33px across
  and has no floor at all. At that size a frame that is a fraction of the
  finished mark is a speck: SoCal Earth's opening dot came out 7px. Each
  object's frames were measured as a share of the finished frame's ink
  diagonal, the break in the data sits between 51% and 65%, and the bar opens
  at the first frame over 60%.

**The header plays every frame, however small** — and a rule that said
otherwise lasted one day. Noah had said of the flame "Make sure that
there's not a blank space around the frame when it's smaller", which was
read as "never show it small"; the next morning: "The flame for the
cultural olympiad page isn't going to its smallest size. Let's make sure
this happens. The same thing for the SoCal Earth sun icon." The growth IS
the animation. What he wanted fixed was the frame hanging in blank space,
and `inkBottom` already fixes that by putting every frame's ink on the
rule.

So `baseFrame` is for the one case it was invented for — a drawn object
whose opening frame has nothing under it — and `barFrame` is for the 33px
mark, where a sixth of the finished size really is a speck.

## A growing mark must not paint a frame that is off the ground

Noah, 2026-11-28: "Still some floating issues with the cultural olympiad
flame icon."

**A second mechanism, separate from `inkBottom` and from the star-shaped
collider below.** A mark's physics body is built once from its FINISHED
frame (`heroFrame` -- see `iconSrc` in ProjectHeader) and never changes, so
the body comes to rest on whatever part of the finished shape happens to be
lowest. Upright, that part is the base, which every frame shares: the flame
measured 0px of float on a freshly loaded page, and `inkBottom` keeps it
that way. Thrown, the mark can settle on a part only the late frames have.
Measured on the page: at -148 degrees the flame balanced on its TIP, which
exists only in frames 4 and 5, and the loop painted frame 1 -- the flame's
base -- **440px up in the air** with nothing under it. Swept over all 360
rest angles, the flame's opening frame hangs more than 20px clear at 79% of
them and more than 50px at 66%, worst case 233px.

**Re-seating each frame onto the contact is the obvious fix and it is
wrong.** The frames are nested drawings of one object. Sliding each until
its lowest point met the contact would break the nesting: at 180 degrees the
flame's base would travel 233px between frame 1 and frame 5 of a single
loop. It would stop floating and start lurching. Do not try it.

**What is there instead** is the `baseFrame` idea made pose-aware: do not
PAINT a frame that has nothing under it. `lib/frameHulls.ts` (generated by
`tools/project-animations/frame_hulls.mjs`) carries the convex hull of every
frame's ink, because the reach along a direction is `max(p . d)` over a hull
and one number per frame cannot answer that for every angle. `useDropField`
publishes the body's angle as `--nc-body-rot`, a custom property, so it
inherits down to whatever is drawn inside without a DOM walk.
`firstGroundedFrame` in `lib/frameGround.ts` picks the first frame that
reaches the contact, and `ObjectFrames` clamps the step's frame up to it.

**Two numbers, both set from measurement, both easy to get wrong:**

- `UPRIGHT_DEG = 45` -- inside this the rule does nothing at all. Marks
  settle close to upright when they drop (flame -1, 0, +1, +2, -13, -17.9;
  sun +1; apple -13; ampersand -5), and there the float is single-digit
  pixels. **The first version had no such gate and it reached into ordinary
  page loads**, suppressing early frames often enough to trip `qa:objects`
  on a different page each run. The ampersand is why: it grows from its
  bottom-right corner, so its opening frame is 0px off the ground at +20
  degrees and 38px off at -20.
- `GROUNDED_TOLERANCE = 0.055` of the element's width, about 13px on the
  flame -- the point either side of which a gap reads as a gap.

A self-scaling rule was tried instead of the flat tolerance ("a frame may
hang by at most its own depth") and rejected on measurement: it lets a large
frame hang 120px, because the allowance grows with the frame.

**Not applied to a drawn object.** Valley Strong's frames are strokes of one
drawing, uncovered by `reveal` in step with `step.frame`; painting a
different frame than the one being drawn would tear the two apart. It floats
by the same mechanism -- up to 94px -- and is not fixed.

**What is still not fixed, and is the thing to look at next.** Upright, the
flame is seated perfectly but its body is the finished flame, so it reserves
the finished flame's footprint: at frame 1 it paints 28px of ink inside a
204px pocket, standing 144px clear of the object on its left and 61px clear
of the one on its right. That is not a registration error -- the flame is
broad at its base (425 canvas px wide in the bottom tenth of its height), so
it genuinely needs that room when finished. **That pocket is closed now --
see the next section.**

## The pile packs around the mark it can see, not the one it will become

Noah, 2026-11-28: "There is still empty floating space around icons like the
soCal Earth sun when it's at it's smallest. Please work harder on fixing
this." The third report of the same symptom, after `inkBottom` fixed the
vertical half of it and `barFrame` fixed the 33px bar.

**What was left was horizontal, and it was the collision outline.** A mark's
outline was measured once, from its FINISHED frame, while `ObjectFrames`
opens on `baseFrame` and stays there until the body lands -- so the mark
fell, bounced and settled as a 78px dot while colliding as a 331px sun.
It was also the LAST body released, arriving on a pile that had already
settled, so that outline did not merely sit unused: it shoved a sun-sized
hole into the pile and the dot was then painted in the middle of it.

**The size of the hole is exact, not sampled.** The mark's outline was its
finished frame, so the space it held open was the finished frame's; the
picture inside it was the opening frame. The difference is the hole, per
side:

                 finished  frame 1   reserved per side   at 1440px wide
    socal-earth       625      148            238                126px
    olympics          602       83            260                124px
    ampersand         603      139            232                125px
    cac               624      316            154                 82px

(Canvas pixels, from the artwork's own alpha; the last column is those
scaled by the header's own `ICON_SCALE`, so it is what a reader sees on a
1440px window.)

Afterwards, measured over eight loads as gaps between neighbours along the
rule -- the decoded alpha of every object, read through its full transform
chain -- the sun's own median gap is **0px against the pile's -5px**: it
packs like everything else in it.

**The flame is only half fixed, and that is the open item.** On
/cultural-olympiad-poster the mark still sits at a median 47px gap against
the pile's 4px. Its opening frame is a 40px sliver, so there is very little
for anything to pack against, and nothing in a pile on a flat floor pulls a
neighbour sideways into contact — the shapes come to rest wherever they
land. Widening `spreadX` halves it and was reverted; see the note there.

Four things had to move together, and each one is load-bearing:

1. **The outline follows the picture.** `setShape` in `useDropField`, driven
   by `onFrame` from `ObjectFrames`. It never wakes anything: the contact
   pass already skips a pair that is asleep on both sides (see the note
   above `RESTING_OVERLAP`), so a mark growing in a parked pile is drawn
   over it rather than shoving it apart -- which it would otherwise do once
   per loop until the hole came back. The pivot is seated with
   `seatFraction`, the same shift the picture gets, and the body is moved by
   the pivot's own delta so the PICTURE does not jump when the outline
   under it changes.
2. **The mark is released FIRST** (`delay: 0`), and lands before anything
   else is let go (`MARK_HEAD_START_MS`). A small outline does not bridge a
   gap the way a big one does: with the outline following the picture and
   the mark still arriving last, the sun came to rest on top of the flower,
   90px clear of the rule. First is not enough on its own either -- at one
   stagger's head start a shape can arrive while the mark is still bouncing
   and the mark lands on IT, which is how /more-work came to rest 41px up.
   With 800ms to itself, the opening frame's ink sits 2px above the rule on
   every page and every load measured, which is the sampling floor; the one
   exception is Valley Strong's 20px, which is `baseFrame` and by design.
   On an empty floor it lands on the rule, and the shapes then fall around
   whatever size it is showing.
   `landed` therefore waits for the WHOLE pile to rest, not just the mark --
   a mark that grows while its neighbours are still awake pushes them away
   and re-opens the hole. With a grace period under it, because "every body
   has rested" is a promise the header cannot keep: `onRest` fires once per
   body, on its first settle, so one object that never settles held Valley
   Strong's mark on frame 2 of 7 for ever -- a dead header, which is a far
   worse fault than a mark that animates into a pile still moving.
3. **The sides and the mass measure what it will grow into** (`grownSrc`).
   Walls first: measured against the opening frame, the sun rolled on until
   its dot met the edge, leaving 108px of its finished self over the side of
   the header. Mass second: mass here is area, so while it was a dot the sun
   weighed a twentieth of itself and the first clay shape to land near it
   shoved it across the header. What it is STANDING on stays the frame you
   can see, or it would hang above the rule by the difference.
4. **The mark paints BEHIND the shapes** (`behind`). Packed against the dot,
   the grown mark covers what it packed against -- the sun rose and the
   flower and the bird vanished behind it. Underneath, the same overlap
   reads as depth. This one is a judgement call and is one line to flip.

`behind` is a flag on the spec rather than only a z-index because **hit
testing has to agree with paint order**. Every object is an `<img>` in a
mostly transparent rectangle and the listener is per element, so the browser
hands a pointerdown to the topmost BOX -- routinely something the reader can
see straight through. With the mark underneath, anything overlapping it stole
the grab, and `qa:objects` found the Corita heart still playing while it was
supposedly being held. `onDown` now picks the frontmost body whose INK is
under the cursor, falling back to the clicked element when the point is
inside nobody.

**The outline cannot answer that question**, which is why bodies now carry a
coarse alpha mask as well. `radius` is the distance to the edge per bearing
— a star-shaped approximation, and a star cannot have a hole in it, so a
ray through the middle of a pencil-drawn laptop leaves by the far edge and
the whole drawing reads as solid. That is the same limitation written up
under "Why the icons can rest on air"; it is tolerable for collisions and
not for a pointer, which is answering a question the reader answers with
their eyes. 96 cells across is about 4px per cell at the sizes these render
at, and the lookup allows a cell either way so a thin pencil line is still
grabbable.

`qa:objects` guards the two failure modes this arrived with, under "on the
rule": the mark rests on the rule at its opening frame rather than perched
on a neighbour, and the finished mark stays inside the header. Its grab now
presses where the mark is actually VISIBLE — the frame on show, minus
everything painted over it — rather than the centre of the mark's box,
which was only ever reliable while the mark painted over everything.

**All of that reads the decoded alpha through the element's FULL transform
chain, measured with probes.** `getComputedStyle(img).transform` is only the
<img>'s own — `seat()`'s translateY — while the physics writes its translate
and rotate to an ancestor and the nudge writes another in between. Reading
the img alone paints a tilted mark upright, which is how the grab check came
to press bare canvas and report a mark "still playing" while held.
`getBoxQuads` would answer this directly and is not in this Chrome, so three
zero-size probes inside the picture's own container give the accumulated
affine exactly. The same correction applies to `qa/.gaps.mjs` and
`qa/.edge.mjs` — any earlier numbers from those scripts predate it.

**What this costs, so it is a decision and not a surprise:** the finished
mark now overlaps its neighbours by roughly half its growth, where before it
reserved room for itself. That is the same trade in both directions -- the
hole at the opening frame and the overlap at the finished one are the same
number -- and it cannot be had both ways while the pile is static. The only
third option is a pile that moves as the mark grows, which was rejected: a
mark growing against parked bodies either shoves them permanently (the hole
returns within one cycle) or needs a restoring force the floor does not
have.

## The mark tucks up to the pile once the pile has stopped

Everything above fixed the mark's own shape. It did not fix where the mark
ENDS UP, and that is the half Noah kept seeing: *"There is still empty
floating space around icons"*, three times, and then *"I just want each frame
to have essentially its own bounding box and act like its own shape"* — which
it already did.

**Nothing in this field ever moves sideways once it has landed.** Every body
comes down on the x it was dealt, the floor is flat, and a resting contact has
no sideways component (see RESTING_PUSH). So whether one of the nine shapes
finishes up against a mark the size of a thumbnail is luck, and the spread is
enormous: measured over six loads of `/cultural-olympiad-poster`, the gap
beside the flame ran from a 74px overlap to 75px of white; on `/socal-earth`
it reached 157px.

**Medians were hiding this.** `qa/.gaps.mjs` reported a median of 56px for the
flame and 0px for the sun, and both numbers were true and both were useless:
Noah was looking at single loads, and single loads are the tails. `qa/.sheet.mjs`
is the instrument that actually answers the question — the same page N times,
each photographed the moment the mark is on its opening frame and everything
has stopped, stacked into one column. Six rows of pictures settled in seconds
what a fortnight of medians had argued about. **Reach for the contact sheet
before the statistic whenever the complaint is about how something looks.**

**Aiming the drop does not work, and was measured not working.** The first fix
dropped the shape nearest the mark at touching distance from it. Eight more
shapes fall afterwards and rearrange whatever was aimed, so the flame's left
gap went from 56px to 168px. Worse, the slot a body was dealt is often already
CLOSER than touching distance — it lands over the mark and the contact pass
pushes it out into exact contact, which is the tightest finish available —
so aiming it "correctly" moved it away. The arrangement is only knowable once
it has stopped.

So `tuck` (lib/useDropField) waits until every body has been released and
every one of them is asleep, measures the distance from the mark's outline to
the nearest outline on each side, and slides the MARK — not the pile — into
contact, eased over 420ms. Bounds that keep it honest:

- **Two moves, never more.** The mark slides to the nearer neighbour, then
  the neighbour on its far side follows it in. Tucking the mark alone was the
  first version and it is not enough: it buys contact on one side and widens
  the other by the same distance, which is still a mark with a hole beside
  it. Measured over five loads each with only the mark moving, the sun had
  114px of open floor on its far side and the heart 89 and 191. The far body
  may end up deeper into whatever is behind IT — these shapes overlap each
  other by a median of 16 to 24px anyway — but only by 22% of its own width,
  or the hole would just move one place along the row.
- **Kinematic slides, not impulses**, each stopping at contact, so nothing is
  shoved and nothing wakes.
- **At most 14% of the arena's width.** A mark with nothing within a seventh
  of the header of it is not beside a pile at all, and walking it across open
  floor to find company would be a bigger lie than the gap.
- **Not at all if it is already overlapping something** along the rule. It is
  in the pile; leave it where it landed.
- **Once.** Not re-run on resize or after the reader throws something.

**Measure the clearance the physics measures, not the gap between ink
columns.** The first version compared columns — where each body's ink starts
and ends along the rule — and it was wrong about exactly the case being
complained about. A tree whose canopy overhangs the sun shares columns with
it while leaving plain white at the sun's own level, so the column measure
read "touching" and the tuck left it alone; Noah, looking at the picture,
read "floating", and he was right. `planTuck` now uses outline-to-outline
distance along the line between the two bodies — the same quantity the
contact pass resolves. There is no closed form for how far to slide, because
each body's reach changes with the angle as it moves, so each move is found
by bisection on the real clearance. **`qa/.sheet.mjs` still prints the column
gap**, which is why its numbers can say -3 for a mark that plainly has air
around it: read the picture, and treat the number as a sanity check on the
picture rather than the other way round.

**The tuck is the last act of settling, and two suites had to be told so.**
It fires when the slowest body parks — 6 to 8 seconds in — so a deliberate
slide landed inside the window both suites call quiet. `qa:settle` now
watches 18 seconds and averages the last 6 rather than watching 12 and
averaging the last 6; `qa:jitter` waits out the tuck's longest possible
slide before opening its quiet window. Neither is a threshold being loosened:
both still demand the same stillness, just after the settling has actually
finished.

**`qa:jitter` was also counting the mark's own animation as restlessness, and
had been for some time.** Its "restless" measure is total PATH LENGTH over
four seconds, and the mark grows through its frames and nudges on the spot
for all four of them — tens to hundreds of pixels of path with the body
itself motionless. Measured on the previous commit, with none of today's work
in it: 16 findings, every single one the mark. It now skips any body holding
more than one picture, since that is the only kind that can animate. **If you
change this suite, re-run it against the previous commit before believing
what it says about your change** — a worktree build is awkward (Turbopack
rejects a symlinked `node_modules`), so stash, build, run, pop.

## A frame change must not move the bottom of the drawing

Three rounds of work went into where a mark sits ALONG the rule. None of it
touched the thing Noah finally pinned down on 2026-11-29: *"make sure icons
never appear floating during an animation sequence."* The gap was vertical,
it only appeared on some frames, and every measurement until then had looked
at the opening frame alone.

`setShape` holds the PICTURE still across a frame change — it has to, or the
mark would jump as its centre of mass moves. What nothing did was put the new
frame back on the ground. The solver's floor clamp runs only for bodies that
are awake, and a mark that has finished settling is asleep for the rest of
the page, so each frame inherited the last one's y.

**Why it is invisible until the mark lands crooked.** Every frame of a mark
is drawn with its ink on the same row of its own canvas, so upright, all the
frames' lowest pixels coincide. Rotate the body 23 degrees — which is simply
where these come to rest — and the lowest point of a shape depends on its
whole outline, so a frame four times the size reaches lower by a different
amount. Measured over a full loop at rest with `qa/.float.mjs`: the ampersand
up to **66px** clear of the rule on one frame, the flame 13, the heart and
the sun 11.

So a shape swap now **pins the bottom edge**: whatever the lowest painted
pixel was before the swap, that is where the new frame's lowest pixel goes
(clamped at the floor, so no frame can pin itself under the rule). The hull
is convex, so its lowest point is the lowest painted pixel, and holding that
still is exactly what "not floating" means to someone looking at it.

**Not "snap it back to the floor"** — that was the first version and it left
the Corita heart at 8px, because the heart is not standing on the rule. It is
standing on the nun, a couple of pixels clear, and a floor test cannot see
that. What a reader notices is the bottom edge of the drawing moving,
whatever it happens to be resting on.

`qa/.float.mjs` is the instrument: it holds each frame of the loop in turn
and measures the painted ink's lowest pixel against the rule, through the
element's own accumulated transform. Run it after anything that touches
`setShape`, `seat()`, `inkBottom` or the rotation at rest.

## The header physics must not force layout on every frame

2026-11-29, Noah: *"on some of these, the page scroll is choppier."*

Not reproduced in measurement — `qa/.scrollperf.mjs` scrolls a page in wheel
steps and records the gap between animation frames, and every page came back
at a p50 and p95 of 17ms with one or two dropped frames in two hundred, on
the production build and the dev server, at 1x and at 2x device pixel ratio.
Whatever Noah is seeing, this machine does not show it.

But the loop was doing something that deserves to be choppy, and is a
textbook cause of it, so it is gone either way:

- `box.getBoundingClientRect()` at the top of every frame, only ever to ask
  whether the arena had resized. Now a `ResizeObserver` answers that for
  nothing.
- `bodies.forEach(measure)` right after, reading ten `offsetWidth`s. The
  bodies are sized in `--u`, off the arena's own width, so their sizes only
  change when the arena's does: now measured when the observer fires, plus a
  sweep for anything whose element is new and still zero-width.
- `style.transform` and `style.transformOrigin` written for every body on
  every frame. Assigning the same string still invalidates the element, and
  most of the life of a project page is ten bodies asleep in a row. Both are
  cached on the body and skipped when unchanged.

That is eleven forced layouts and twenty style writes per frame, for the life
of the page, interleaved with a smooth-scroll library moving the document on
the same frames. **Never read layout inside this rAF.** If something new
needs a measurement, observe it.

## A drawn mark is drawn, not dissolved

`strokes` carries `dir` and `len` as well as `x`/`y`/`r`, and `ObjectFrames`
sweeps a straight edge along the stroke rather than growing a disc out of
its start. Noah, on the disc: "it looks like frames morphing into one
another... we had the icon look like each individual line around the house
was being drawn." A disc is right for a short mark and wrong for a
400-pixel floor, where it opens the line in every direction at once.

Both numbers are measured, never estimated: isolate the ink a frame ADDS
(discounting pixels that only thicken a line already there — that is
anti-aliasing, not a stroke), take the direction from the stroke's start to
that ink's centroid and the length as the furthest it reaches along it. The
script that did it is in the commit; `qa:objects` checks that each stroke
starts with none of itself on screen.

## Why the icons can rest on air, and why discs are not the fix

Noah, 2026-11-28: "We still have some of that strange floating going on for
the icons when thrown. Look into other websites, how do they manage to have
natural looking interactions like what we want to achieve?"

**The cause is known and measured.** Body-to-body contact in `useDropField`
asks each shape how far its outline reaches along the line between the two
centres (`reach`, backed by `radius` in silhouette.ts). That is a
star-shaped model, and a star cannot have a hole. A ray through the middle
of the drawn Valley Strong house leaves by the far wall, so the house reads
as solid; the same goes for the gap in the key, the space under the dog,
the crook of the pointing hand. Anything that lands in one rests on air.
Measured on that header: two of eleven objects settled with nothing under
them, one 104px clear of the rule.

**What other engines do** is not a tuning trick, it is a different collider:
a concave shape is decomposed into convex pieces. Matter.js runs poly-decomp
over the outline, Box2D and Rapier take a compound body. The cheapest member
of that family is a cover of inscribed circles, which also happens to be the
only one that survives rotation for free.

**It was built and measured, and it does not work for this artwork.** A
greedy maximal-disc cover (chamfer distance transform, biggest circle first,
up to eight) covers the solid objects well and the line-drawn ones not at
all:

    clay mug 86%   paper door 91%   paper house 87%   paper key 79%
    pencil cat 6%  pencil dog 2%    pencil window 4%  drawn house 0 discs

Half this site's icons are drawings a few pixels wide. An inscribed circle
inside a 4px stroke has a radius of 2, so the compound collider is nearly
empty and those icons would fall through everything — much worse than
resting high. The experiment is in the history; do not repeat it as written.

**What would actually work**, in rising order of effort: treat a thin shape
as a chain of capsules along its skeleton rather than discs inside it; or
accept the solid reading for line art (a drawing of a house is arguably a
house) and spend the effort on the one visible consequence instead, which
is that the filled-in interior is invisible. The cheap version of the last
one is to let a body's resting place be nudged by what it LOOKS like it is
touching — compare the ink, not the profile, once a contact has settled.

Whatever is tried, measure coverage against the real artwork first. The
numbers above took ten minutes and would have saved shipping a collider
that deletes half the pile.

## Verification habit

After any visual/layout change: run `npm run build` (must exit 0), then
load the live page and measure the actual DOM (`getBoundingClientRect`,
`getComputedStyle`) rather than trusting a description of the fix — several
past "fixes" looked right in code but didn't change on-page pixels because
the wrong element in the render tree was being targeted.

## The phone hook cannot decide a LAYOUT

`useIsPhone()` answers `false` on the server and on the first client render
— it has to, because React requires the first client render to match the
HTML it is hydrating, and the server has no viewport. So a component that
chooses its BOX from that hook builds the desktop box first and the phone
box a moment later, and the difference is a layout shift on every phone
visit. The loading curtain hides it from a reader and not from the metric.

Measured on 2026-12-11 at 390px, before the fix: **CLS 1.000 on every
route**, with `footer` as the source — `{phone ? "relative w-full" :
"fixed inset-0"}` meant a phone built a fixed, full-viewport footer at the
top of the document and then moved it to the end. The project ID card was
the next worst at 0.097 (`flex-row` 90px tall becoming `flex-col` 242px).
Both are CSS now — `.site-footer` and `.proj-idbox` in globals.css, each
with the desktop state as the base and the phone state in a media query,
which is the order the markup is served in. Afterwards: 0.000 on
/newsletter, 0.025 on /socal-earth, 0.021 on /corita-art-center.

**The rule, then: the hook may decide BEHAVIOUR and never a box.** Speeds,
which trigger a scroll animation watches, whether a thing is draggable,
which sprite sheet to load — all fine, none of them move anything. Widths,
heights, paddings, flex directions, grid tracks and font sizes belong in a
media query. Where CSS genuinely cannot work a number out — the ID card's
credit grid needs `repeat(ceil(credits / columns))`, and `repeat()` wants a
literal — compute BOTH answers on the server, where the data is, and hand
them over as custom properties for the media query to choose between.

`src/components/home/Hero.tsx` is the one that is still like this, and it
is the reason `/` still measures 0.164: it picks a whole layout table
(`HERO_PHONE` vs `HERO_DESKTOP`) plus its own `--u` basis from the hook, and
`BehindHead` branches with it. The same treatment would work — both tables
as custom properties, `Place` already takes `xCss`/`yCss`/`wCss` — but it
is the site's signature screen and it was left alone deliberately rather
than rewritten in a pre-submission pass.

## A root `[slug]` route swallows the metadata routes

`src/app/[slug]/page.tsx` sits at the ROOT, so it is the last thing between
a URL and the 404 — and until 2026-12-11 it was answering for paths that
belong to other routes. `/sitemap.xml` was built, listed in
`routes-manifest.json`, and written to `.next/server/app/sitemap.xml.body`
as real XML; the page still served the 404, because the prerender of that
path went through `[slug]` first and called `notFound()`. Its `.meta` file
said `"status": 404` with `_N_T_/[slug]/page` among its cache tags, which is
how to recognise this. `/robots.txt` happened to win the same race, which is
why it worked and nothing looked wrong.

`export const dynamicParams = false` is the fix: the slug set is fixed at
build time, so saying so takes the route out of the way of everything it was
never meant to answer for. An unknown slug still renders the same 404 page.
**If a new metadata route or top-level file route ever 404s, look here
first** — and check `.next/server/app/<name>.meta`, not just the build's
route list, which lists the route either way.

## `next start` keeps serving while you rebuild under it

A running `next start` reads from `.next` at request time. Rebuild while it
is up and it begins serving the NEW HTML with the NEW asset hashes from the
OLD process, which cannot find them: the stylesheet comes back **500**, and
every page is then unstyled. Nothing crashes and nothing says so.

This wasted an hour on 2026-12-11. An unstyled page measures as a real page
— it has a document, rects, images — so a geometry pass against it returns
plausible, entirely fictional numbers: `--grid-margin` read as empty,
`.proj-bar-symbol` measured 374x386 instead of 33x34, and a 33px overflow
was reported on /cultural-olympiad-poster that does not exist. The port was
in use, so the restart had failed silently and the old process was still
answering.

**So: after every build, restart the server and then prove the CSS is
there.** One line is enough —

```bash
curl -s http://localhost:3200/socal-earth | grep -o '/_next/static/chunks/[a-z0-9_-]*\.css' | head -1
```

— and fetch that path expecting 200 and a four-figure byte count. A probe
that reads a custom property off `:root` and finds nothing is reading a
broken page, not a broken site.

## The phone's margin is set by the controls' INK, not their boxes

`--grid-margin` on a phone exists to hold the fixed C mark and the theme
toggle off the grid. Both controls are padded for the thumb, so their
element boxes are much bigger than the marks a reader sees: measured at
390px, the C's box runs 1.8 → 47.8 while its RING ends at **39.8**, and the
toggle's box starts at 338.3 while the switch itself starts at **346.3**.

The original 250 units was measured off the boxes and so was buying 8px of
clearance from padding that is already invisible. 225 units, with
`--chrome-right` tightened from `100vw/40` to `100vw/60`, leaves the symbol
9.2px clear of the ring and the section name 5.2px clear of the switch, and
the pictures grew from 73.9% of the screen to 76.6% — which is what Noah
asked for ("the content on mobile takes up just a bit more of the screen
space"). `qa/.geometry.mjs` reports all of these together per route.

**Both numbers that depend on this margin now READ it** rather than
repeating it: `--header-symbol-left` is `var(--grid-margin)`, and
`phoneRowVars` and `.js-phone-wide` subtract it in `calc`. They used to be
written out as literal 250s and -185s, which is the same duplicated-constant
bug that put 15px of overflow into the document in August.

## Every breakpoint here is a WIDTH, and a phone on its side is 844px wide

2026-12-11, Noah: *"Let's also work more on mobile horizontal format... Make
sure there's no conflicts or overlaps with imagery, the footer, and other
elements. Resize any small text in horizontal mode to be slightly larger for
mobile reading."*

`useIsPhone` is `(max-width: 767px)` and every media query matches it, so a
phone held sideways — 844×390 on a 14 Pro, 932×430 on a Pro Max — is served
**the desktop composition inside 390px of height.** Measured on
`/socal-earth` at 844×390 before the fix, with `qa/.footparts.mjs`: seven
overlapping pairs in the footer. The wordmark was 131px tall, a third of the
screen; `next project` sat on the `Social` heading; the hand covered
linkedin, instagram and newsletter and ran 70px past the footer's bottom
edge; the rolling C mark sat on the email address.

**The two things that already read well sideways are the two whose `--u` is
capped by HEIGHT** — the home hero (`min(100cqw / 1920, 100dvh / 1080)`) and
the newsletter lockup. That is the whole diagnosis: `--u` is a pure width
zoom, so a wide short window sizes a composition for a window that does not
exist vertically. The footer now takes a cap through `--footer-u-cap`
(inert by default: `var(--footer-u-cap, 100vmax)` inside a `min()`), and the
project header's `--header-height` drops its `29rem` floor sideways.

**The query is height and orientation, never width:**

```css
@media (orientation: landscape) and (max-height: 560px)
   and (min-width: 568px) and (max-width: 1024px)
```

560 clears every phone in landscape (430 is the tallest phone short side) and
sits under any tablet (an iPad is 768). The width bounds fence it to a phone:
568 is the smallest landscape width any phone has (SE), so below it is a
phone in portrait, which is already laid out for; 1024 is above the widest
(956 on a 16 Pro Max) and below any desktop, so a desktop window dragged to
1400×500 keeps the full six-column footer it has always had rather than
having its `--u` quietly halved.

**What the block sets, and why each one is a knob rather than a value.**
Everything the footer draws is now reachable from the stylesheet because the
component publishes a variable with the old value as its fallback — so
desktop and portrait are provably untouched:

| variable | in | default |
|---|---|---|
| `--footer-u-cap` | `Footer.tsx` artboard `--u` | `100vmax` (inert) |
| `--footer-link-min` | `LINK_FONT` floor | `11px` |
| `--footer-row-pitch-scale` | `PITCH()` | `1` |
| `--footer-block-drop` | the block's `padding-top` | `0px` |
| `--hand-lockup-w` / `--hand-lockup-inset` / `--hand-lockup-bottom` | `FallenHand` wrapper | centred, `min(75%, 420px)` |
| `--hand-max-w` | `PHONE_HAND_W_CSS` cap | `240px` |
| `--header-title-left-floor` | the title block's `left` | `0px` |

**Raising the type floor grows the whole spread, which is the point.** Every
length in THE SPREAD is a multiple of `LINK_FONT` (see that note), so 11 →
13px moves the rows, rules, gaps and headings in proportion — the headings
land at 20.3px off `relToType(28)` without being set anywhere. That is why
`--footer-link-min` is the only type size the block names: the heading floor
beside it only applies in the ≥1180 tier, which landscape can never reach.

The one thing that then does not fit is six Work rows at desktop leading in
390px, which is what `--footer-row-pitch-scale: 0.86` is for — tighter
leading at the same size, which a wide short measure wants anyway.

**The see-saw moves into the empty quarter.** Centred, its finger lands in
`instagram`. The four columns are not the same length — Work has six rows,
More Info two, Social three, Contact one — so everything right of Work below
the third row is empty. Measured: Contact ends at y189, Social at y260, and
the lockup needs y236 down. It goes to the right margin.

**One focal point, not two**: `.site-footer:has(.js-hand-lockup) .js-footer-c`
is hidden, the same call the peeking head has had since 2026-08-29. The
home page's own description hand goes too — it lands with its fingertip on
the window's bottom edge by design, and sideways there is no spot on that
edge that is not a link.

**Below 600 the footer is not the spread**, it is the phone's own 2×2
(`FOOTER_STACK_MAX_WIDTH`), and three of the placements above — the
wordmark's `margin-top`, the lockup's inset, `--footer-block-drop` — were
measured against four columns across. They sit in a nested
`@media (min-width: 600px)` rather than being retuned for a layout they were
not drawn for. In practice that is one screen: **568×320**, an iPhone 5 or
SE-1 on its side. The current SE is 667×320 and gets the spread like every
other phone. Everything else in the block still applies there.

**The captions came up too.** The footer's links were not the only small type
sideways; `qa/.smalltype.mjs` walks the document and reports every rendered
size under a threshold with the words set in it. At 844×390 it found three
more floors that were set for a portrait phone and never checked here — the
home grid's discipline line at **10px** (`--home-sub-min`), the newsletter
band at **10.3px** (`--nl-band-min`) and the "click for sound" badge at
**11px** (`--badge-min`). All three are 12px sideways, a step under the 13px
links. `qa/.nowrap.mjs` is the check that goes with it: the discipline line
is `whitespace-nowrap` inside a width measured off the longest string, so
raising its floor could push it out of its own column without the page
overflowing. It does not.

**A bare custom property directly inside a media query is dropped.** Those
three floors were first written as `--home-sub-min: 12px;` at the top level
of the `@media` block, next to the rules — which is not valid CSS, is
silently discarded, and left the measured sizes unchanged while the build
reported success. They need a selector: `:root { ... }`. The tell was the
built stylesheet coming back the same number of bytes.

Result: **zero overlapping pairs on all ten routes at 844×390**, and at
568×320, 667×320 and 932×430, by `qa/.footparts.mjs` — the instrument to
re-run after any footer change. Portrait (390×844), the compact band
(900×800) and desktop (1512×900) are unchanged.

## The footer's height must be the LARGE viewport, not the dynamic one

2026-12-11, Noah: *"the hand coming up on the bottom pages in mobile... this
only happens when the bar at the bottom for chrome appears, but it pushes the
hand up and then conflicts with the rest of the footer. Have it so the hand
doesn't move up."*

`.site-footer` was `height: 100dvh` on a phone. The **d** is the whole bug:
`dvh` is the viewport as it is RIGHT NOW, and on a phone it changes by the
height of the browser's bottom bar as that bar shows and hides. The link
columns are laid out from the footer's top and so hold still; the head and
the fallen hand are placed with `bottom:` against the box and so move with
its bottom edge. Chrome's bar appearing took ~60px out of the height and
lifted the hand that far into the link columns.

`100lvh` is the viewport with the bar retracted and never changes. The
footer is then taller than the screen by the bar's height while the bar is
showing, which costs nothing — the hand already bleeds off the bottom edge
on purpose (`PHONE_BOTTOM_UNITS`) and what goes under the bar is the wrist.

`height: 100vh` is kept on the line above as the fallback: in every browser
with a retracting toolbar `vh` is already the large viewport, so the two
agree, and it covers anything that does not know `lvh`.

**This cannot be reproduced in a headless browser.** `setViewportSize` is a
window resize, which moves `lvh` and `dvh` together; only a real dynamic
toolbar separates them. What is checkable is that the computed height
resolves from `lvh` and that the hand's `bottom` is a constant.

## Line art must not cut the mark — three paint layers, not two

2026-12-11, Noah: *"I noticed some issues with drawings overlapping with the
project icon animations, let's look into that."*

The pile packs around the mark's OPENING frame and the mark then grows into
its neighbours. That is the trade in "The pile packs around the mark it can
see", and it cannot be had both ways while the pile is static — the hole at
the opening frame and the overlap at the finished one are the same number.

**What CAN be chosen is who is on top, and the right answer is not the same
for every neighbour:**

- a **clay or paper** cut-out in front of the mark reads as collage. It is
  opaque, so the mark continues out the other side.
- a **pencil** drawing in front of the mark does not. It is line art on
  nothing: its strokes cut across the mark while the mark shows through the
  gaps between them, so the reader sees a mark with scratches on it rather
  than an object behind another one. Measured on `/more-work`, where the
  drawn laptop and paint bucket sit across the ampersand's lower loop, and
  on `/socal-earth`, where the drawn flower and the bird cross the sun.

So `useDropField` takes a `layer` (0 back, 1 middle, 2 front; default
`behind ? 0 : 2`, so a spec that only sets `behind` is unchanged), and
`ProjectHeader` puts **drawings at the back, the mark in the middle, clay and
paper in front.** `frontToBack()` sorts by layer then by index, so hit
testing still agrees with paint order — `qa:objects` is the check, and it
passes on all six.

The cost, stated: a drawing can no longer stand in front of a clay shape
either. That is the price of a single z-order, and in the six piles it reads
as line art set behind the solids, which is where line art in a collage
usually is.

**Valley Strong's mark is itself line art** (`style: "draw"`), so a clay
shape in front of it erases rather than layers. It was at the very back
before this change and is now a layer forward, so it is strictly better —
but if that page ever looks wrong, a drawn mark wants layer 3, not 1.

## The fixed C mark is 30px of ink at EVERY width

The home mark is `left: calc(100vw / 40)` at a size that does not scale — it
is a control, not part of the composition. A project page's title does
scale: its ink lands at 96 units, which is `0.05 × width`. So the gap between
them is `0.025 × width − 30px`, and it **runs out at 1520px.** Measured on
`/socal-earth` with `qa/.toptitle.mjs`, which reads the text run's own box
rather than the padded link:

| width | 768 | 1000 | 1199 | 1280 | 1512 | 1920 |
|---|---|---|---|---|---|---|
| gap, before | **−11** | **−5** | 0 | 2 | 8 | 18 |

Negative is the mark inside the "s". The band's drop (`--chrome-drop-compensate`,
2026-08-31) fixed the same collision vertically by moving the title down —
but the chrome moves down with it, so what actually separates them is this,
and it was never checked below the 1512 laptop the band was measured on.

`--header-title-left-floor` is `calc(38px - 100vw / 240)` above 768 and `0`
on a phone (where the mark sits out on the content margin instead). The
title's `left` is `max(natural inset, floor)`, so the floor is below the
natural value at 1520 and up and nothing moves on a wide screen. After: a
clean 8px at 768, 844, 1000, 1199, 1280 and 1512, and 18px at 1920 — the
same number the design already had.

## Seven photographs of one drawing are not seven frames of an animation

2026-12-12, Noah: *"Remember that the stick figure is the origin and the
house needs to be quickly sketched around him. Do not retrace lines. Make
each line only appear once."*

Valley Strong's mark is seven photographs of one pencil drawing as it was
made. The drawing was not clamped down between shots, so every line wobbles
a few pixels per frame. Measured — ink present in frame N−1 and gone from
frame N:

| frame | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|
| ink that moved | 495 | 864 | 2061 | **4720** | 3670 | 3176 |

By frame 5 the box that ink sits in spans the whole picture.

**`ObjectFrames` stacks a drawn object's frames** (`opacity: i <= shown`),
so when frame N finishes revealing it covers frame N−1 whole — including
N's own, shifted copy of every line already on screen. The line is laid
down, then laid down again a few pixels over, five more times. That is the
retrace, and **no amount of tuning the sweep reaches it**: the sweep is a
`clip-path`, and the lines underneath it are being repainted.

**The fix is `layers`** — a second set of images, same length and order,
holding only the ink each stage ADDS, on transparent ground. The stack of
them is the finished drawing, and a line keeps the pixels it was first
drawn with. `frames` stays exactly as it was: it is still what `setShape`
decodes for the physics outline and what the still mark uses. One line in
the renderer picks between them:

```ts
const painted = object.layers ?? frames;
```

**The dilation is the whole trick** (`tools/valley-strong-layers.mjs`). A
plain frame difference calls a wobbled line new ink, which is the retrace
again. Frame N−1's mask is grown by `JITTER_PX` first, so a line that only
moved is still "already there". The radius was chosen by measurement — the
smallest at which every frame's new ink is ONE stroke:

```
r=0   f4 [121,142-539,458]   the whole picture: jitter everywhere
r=3   f4 [121,167-539,443]   still a stray at the left wall
r=6   f4 [516,167-539,429]   the right wall, and nothing else
```

Verified: **0 pixels of any layer land on ink an earlier layer drew**, down
from ~14000. The seven layers are 33KB together against 214KB for the seven
full frames, which is why a drawn object now asks for all of them with
`priority` — its layers accumulate, so one arriving late is a line popping
in rather than being drawn.

**The sweeps were re-measured off the layers.** The old `dir`/`len` came
from the raw difference, so the jitter was inside them: the left roof
claimed 445px of travel where its own ink spans 322, and the smile 240px
where it is a 59px curl on the figure's face.

**The figure is the origin.** `baseFrame` was 2 — the loop opened with the
floor already under him and that stroke was never played, a hedge from when
the first frames were thought too sparse to show. Against what Noah has now
said that was backwards: the figure alone is the opening image and the
floor is the first of six lines drawn around him. And the pen went from
380px/s to **900px/s** with the lift cut from 260ms to 110ms, so the house
arrives in about 2.5 seconds rather than 5.2 — "quickly sketched". All four
pen constants are read only when an object has `strokes`, and Valley Strong
is the only one that does, so they are its dial and nothing else's.

`qa/.sketch.mjs` is the instrument: it shoots the mark at a fixed cadence
and lays the shots in a strip, so "does each line appear once, in order" is
answered by looking.

## The 60% bar rule is a default, and the flame is out of it

2026-12-12, Noah, with a screenshot of the Cultural Olympiad bar: *"Make
sure this starts with the first/smallest flame frame. Right now it's
starting at a middle frame."*

`barFrame` opens the 33px bar mark past the stages that read as a speck at
that size — the first frame at 60% or more of the finished mark, which for
the flame was 3. That threshold came from one reading of "start it past the
tiny frames", and the flame is the object he has now looked at and decided
otherwise about. It opens at 1 and climbs, which for a flame is the point:
it catches. Measured on the built page, 300ms apart: `1 → 1 → 1 → 2 → 2 →
3 → 3 → 4 → 5`, then the flicker.

The rule still holds for the rest — 16% of the finished flame at 33px is
5px of ink — which is why this is a per-object call and not a change to it.

## `role="img"` does not stop Chrome spelling an SVG out

The home page's wordmark is `HeroLockup` — Noah's hand-kerned SVG, one
`<tspan>` per letter, because CSS `letter-spacing` cannot reproduce that
kerning. It already carried the textbook treatment:

```tsx
<svg role="img" aria-label="noah cousineau graphic design">
```

`role="img"` is a leaf role: a browser is supposed to prune the element's
descendants from the accessibility tree and expose the label alone.
**Chrome does not do this for SVG descendant text.** Read out of Chrome's
own full AX tree (`Accessibility.getFullAXTree` over CDP), the home page
exposed the label AND twenty-six separate `StaticText` nodes:

```
single-char nodes by role: {"StaticText":26,"InlineTextBox":26}
announced: "noahgraphicdesigncousineau"
```

So a screen reader said the name correctly, then spelled it out — and in
the wrong order, because the DOM interleaves the "graphic design" label
between "noah" and "cousineau". `aria-hidden` on the three `<text>`
elements prunes the glyphs and leaves the label. After: `{}` — not one
single-character node left.

### Tell `StaticText` from `InlineTextBox` before believing a count

The same dump showed sixteen single-character nodes on `/about`, spelling
`"DOWNLOADMYRÉSUMÉ"`. **Those were not a bug.** They were all role
`InlineTextBox` — Chrome's own per-glyph layout node, which sits *below*
the text node and which no screen reader reads. `/about`'s arc exposes one
`link: "DOWNLOAD MY RÉSUMÉ"`, which is correct, and `ArcShimmer` already
`aria-hidden`s its glyph copies.

`getFullAXTree` returns these internal nodes. Counting them invents
problems that no reader ever meets, and the only way to tell the real
defect from the noise is the `role` field:

| role | below a text node | announced | action |
|---|---|---|---|
| `StaticText` | no | **yes** | a per-letter one is a real bug |
| `InlineTextBox` | yes | no | ignore it |

A DOM walk cannot tell them apart either — it ignores ARIA entirely, so it
reports the letters on both pages and the lockup's own label on neither.
Go to the AX tree, and read the role.

## Three pages had no heading at all

Measured the same way: `/work` and every project page expose a level-1
heading, and `/` and `/about` exposed **none**. The site's front door had
no document outline, for a reader or a crawler.

Neither needed new text, because both already had a visible headline that
was simply not marked as one:

* `/` — the wordmark. It becomes the heading (`<h1 className="m-0">`
  around `HeroLockup` in `Hero.tsx`) rather than gaining a hidden second
  copy, so the name is announced once, as a heading.
* `/about` — `about me` was a plain `<div>`; it is now an `<h1>`, the same
  way `ProjectIdBox.tsx` makes a project title one.

`m-0` on both. Tailwind's preflight already zeroes heading margins, so it
is belt-and-braces — but verify rather than assume: the lockup's box and
the about title's box and computed `font-size` are **identical to the
pixel** at 390, 768, 1512 and 1920 against the previous build.

`/newsletter` was the third, and it was only found because the check was
left behind as an instrument instead of being run by hand on the pages I
happened to think of. It had an `<h2>` per issue and no level-1 heading at
all, so the page had no top to its outline. Its masthead wordmark is now
the `h1`, which also gives `/newsletter/<slug>` one, since both draw the
same component.

There the `h1` wraps the wordmark's **`<Link>`**, not the box around it,
because that box also holds the head and the hand and neither belongs
inside a heading. It costs nothing in layout: the link is
`absolute inset-0`, so the `h1` is a static block with no in-flow children
and zero height, and the link still positions against the `relative` box
above it. Verified identical at 390/768/1512/1920, wordmark, lockup,
masthead inner and first issue title.

A `<div>` that is visibly the page's headline is the usual cause of a
missing `h1`. Prefer promoting it to an `sr-only` heading: an `sr-only`
copy beside a `role="img"` label gets the name announced twice.

### `qa/.axtree.mjs`

Reports, per route, the level-1 heading, the heading count, unnamed
buttons and links, and single-character `StaticText` nodes — and it counts
`InlineTextBox` separately and tells you to ignore it, so the trap above
cannot be walked into twice. Exits non-zero on a route with a problem.

```
QA_BASE=http://localhost:3200 ROUTES="/,/about,/newsletter" node qa/.axtree.mjs
```

It flags a single-character `StaticText` only when the character is a
letter or a digit. A lone `·` is an ordinary separator between two text
nodes — `/newsletter`'s "Issue 01 · 7 December" is three of them — and
reads as punctuation in its paragraph. Flagging that was a false positive
the first time this ran.

All eleven routes pass: every one exposes an `h1`, names every control,
and spells nothing out.

## A custom cursor over 32px is a cursor that disappears

2026-12-13, Noah: *"For desktop, can we make the cursor this cursor icon?
Let's try having it 40px tall."* Then, an hour later: *"I don't see the
cursor live."*

The CSS was right, the computed value was right on the live site, and the
PNG returned 200. **Chrome was refusing to paint it.** A custom cursor
bigger than 32x32 is hidden as soon as any part of it would reach the
browser's own interface or leave the visible page — an anti-spoofing rule
that has been open on the Chromium tracker since 2019, and the reason MDN
recommends 32 even though the hard ceiling is 128. At 31x40 the arrow
painted in the middle of the page and vanished near the top of the
window, which is where a pointer spends much of its life.

It is 25x32 now (`tools/cursor/build-cursor.mjs`, which trims the art to
its own ink and MEASURES the hotspot: the middle of the topmost row of
ink, which is the point of the arrow). Raise that number only knowing
what it buys.

Two more things that can swallow a custom cursor, both also removed:

- **`image-set()`** for a retina copy is a second thing that can quietly
  not render. A plain `url()` is the form every browser agrees on; a soft
  cursor beats an absent one.
- **A list of selectors** — `html, body, a, button, …` — is a set of
  guesses about what might override it. `*` cannot be out-specified by a
  utility class nobody remembered.

That last one has a sting worth knowing even though the fix below
supersedes it: **Tailwind's utilities live in a cascade LAYER, and an
unlayered rule beats a layered one whatever the specificity.** So `*`
took the hand off every link, and also off the head, the header piles,
the 404's numerals and the footer mark.

### There is no second cursor

Noah, the same day, twice: *"Let's make it so the grab hand isn't used.
Keep it as the clay arrow instead of the grab hand"*, then *"always make
the cursor on desktop the clay cursor, never a drag hand or pointer hand
or anything else."*

So the rule carries `!important`, and there are no exceptions at all —
not the pointer hand, not grab, not the text caret. That is one
declaration rather than an edit to five components, and it is why: the
grab hand is written **four different ways** here, and an important
author declaration is the only thing that beats all four.

| where | how it is written | beaten by |
| --- | --- | --- |
| the head, the header piles | Tailwind `.cursor-grab` | a cascade layer loses to an unlayered rule |
| the footer mark, the fallen hand, the 404's numerals | inline `style={{ cursor: "grab" }}` | an important author rule beats a normal inline one |
| RagdollHead mid-drag | `wrap.style.cursor` assigned from JS | the same |
| every link | the browser's own `a:any-link` | any author rule at all |

Because it is a stylesheet rule and not a component edit, **on a touch
device the grab hands are exactly as they were** — the block does not
apply there, and no component changed. The only caret on the site is
/password's field, which nothing links to. If a real form ever lands, the
exception is `input, textarea, select, [contenteditable="true"] { cursor:
auto !important }`, and it needs the `!important` or it loses.

### Desktop is an input device, not a width

The block shipped as `(min-width: 1024px) and (hover: hover) and
(pointer: fine)`, and the width was answering the wrong question. Noah,
hours later: *"I tried shrinking the screen and the red cursor is no
longer visible when on smaller sizes while I'm on desktop... make sure
that desktop at any size always has the cursor while viewing this on a
mobile device will never use the cursor."* A laptop with its window
dragged narrow is still a laptop with a mouse in it, and it lost the
cursor at 1023px — while an iPad in landscape is 1366 wide and was
**inside** the old query, which is the same bug pointing the other way.

`@media (hover: hover) and (pointer: fine)` is the whole rule now. Those
two ask about the PRIMARY input: a mouse or trackpad is fine and hovers,
a finger is coarse and cannot, so every desktop window is in at any size
and no phone or tablet is in at any size. **Not `any-hover`/`any-pointer`**
— those are true of a phone with a mouse paired to it, and they ask about
any attached device rather than the one driving the page.

`qa/.cursorcheck.mjs` is the instrument, and it caught the grab-hand
regression on the first run. It reads the computed cursor on a link, a
button, a heading and the head; decodes the image to check it is inside
the 32px band; and walks a size ladder in both directions — ten desktop
windows from 1920x1080 down to 360x700, which must all carry the arrow,
then a phone, a phone sideways and an iPad both ways up, which must all
come back bare. That ladder is the proof the query does not depend on
width, and it is the check to re-run if this is ever touched. **A
screenshot cannot check any of this** — a cursor is drawn by the window
server and is not in the page, so no automated capture will ever show it.
The reader is the only eye on it.

## A fixed-size mark beside a scaling layout always collides eventually

2026-12-12. Noah, with a screenshot of a phone on its side: *"look at the
page icon in the horizontal mobile. Look how the apple is intersecting the
C logo and page title."*

**It was never about landscape.** Every breakpoint on this site is a
width, and a phone on its side is 844px wide — past the 767 line — so it
is served the desktop composition. Measured on `/sprouts-farmers-market`,
as (C ink → symbol, symbol → title):

```
  768 x 1024   -6.8  -5.7     an iPad held upright
  800 x  900   -5.8  -4.5     a narrow desktop window
  844 x  390   -4.5  -1.3     the screenshot Noah sent
  896 x  414   -2.9  +0.8
  932 x  430   -1.8  +2.1
 1024 x  768   +0.9  +3.8     touching, not yet crossed
 1180 x  800   +5.6  +9.7
 1920 x 1080  +28.0 +27.3     the composition as drawn
```

Not one of those figures has a height in it. Fixing
`orientation: landscape` would have left the **worst** case of the lot —
the iPad — exactly as it was. When a report arrives as an orientation,
measure the width ladder before believing it.

### The shape of the bug, which recurs

Three of these turned up in one pass, all the same shape: **something
sized in fixed pixels sitting next to something sized in `--u`.** The
artboard unit scales with the window; the controls do not, because they
are controls and not part of the composition. The C mark is 30px of ink at
`100vw / 40` at *every* width, and the theme switch is 34px of ink at
`100vw / 80`. So every gap between a control and a piece of the
composition is of the form `100vw × k − c`, and every one of them runs out
at some width. Work out where, rather than measuring the laptop in front
of you:

| what | fixed part | scaling part | crossed at |
| --- | --- | --- | --- |
| C mark → bar symbol | `100vw/40 + 30px` | `--u × 106` | 993 |
| bar symbol → bar title | 34px floor | `--u × 72` | ~1180 |
| C mark → "about me" | 30px of ring | the title's own inset | ~1190 |
| theme switch → id card credits | `100vw/80 + 34px` | `--u × 56` padding | ~900 |
| bar symbol → section name | `--u × 225` | a flat `96px` of padding | 393 |

That last one is the same trap inverted — a floor measured once on a
390px screen, with the thing it was meant to clear scaling out from under
it. It now reads `max(96px, calc(var(--u) * var(--header-symbol-left) +
50px))`, so the number cannot drift from the symbol it is sized against.

### Shrinking alone could not have fixed it

Worth saying because the request was to shrink. At 844 the symbol's left
edge is at 46.6 and the C mark's ink does not end until 51.1 — it is
*behind* the C whatever size it is. The move was compulsory; the shrink
(34px → 28px, just under the mark's 30px, so the control reads as the
larger of the two) was the part that was optional, and there was room for
both.

### `qa/.chromeclash.mjs`

Takes every **mark** — the two fixed controls and the project bar's
symbol — against every run of **text** on screen, unscrolled for the hero
and again with the bar pinned, at fifteen viewport sizes. It found the two
nobody had reported: the C mark on the "a" of "about me" at 768–1199, and
the id card's credits under the theme switch below 900.

```
QA_BASE=http://localhost:3200 node qa/.chromeclash.mjs
```

Two things it has to get right, both learned by crying wolf:

- **Measure ink, not boxes.** The theme switch carries `p-2 -m-2`, so its
  element box is 8px larger than the switch on every side; comparing boxes
  over-reports by exactly that. Pass the inset.
- **A text node's rect is its line box**, which carries leading above the
  caps. The C mark reads as comfortably clear of "sprouts" at 390 with
  1.1px of line-box overlap and as sitting *on* the "a" of "about me" at
  768 with 14.2. Hence a 3px tolerance — and look at a screenshot of
  whatever survives it rather than trusting the number.

### The id card needed the gap, not the padding

The card is `space-between`, so the credits sit against its content box's
right edge — **but only while they fit.** The title is `shrink-0` by
design and the credit columns are `max-content`, so at 768 the pair was
wider than the card and the credits hung 15px *past* that edge, pinned by
overflow. Widening `padding-right` moved a box nothing was lining up
against: the credits' right edge did not shift by a pixel. Closing the
gap between title and credits first, so the pair fits, and *then* letting
the padding do its job is what moved them. Slack against the switch's ink
afterwards: +6.7 at 768, +5.4 at 844, +3.5 at 1000.

### Where these fixes live

All of it is scoped to `@media (min-width: 768px) and (max-width: 1199px)`
— the site's own in-between tier, the one `--descriptor-scale` already
doubles the section title over. Above 1199 nothing moves by a pixel, which
is the requirement. The step at the 1200 line is 6px of symbol and 15px of
title, against a section title that already doubles there.

One `.proj-idbox` rule had to be written *after* the card's own
declarations rather than with the rest: its base `padding` shorthand is
declared further down the file and a `padding-right` placed earlier loses
to it.
