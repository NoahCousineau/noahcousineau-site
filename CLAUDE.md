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
- `GRID_MARGIN_UNITS = 40` — left/right page margin for project grids.
- `GAP_UNITS = 48` — gap width in "gapped" rows (poster-style rows).
- `IMAGE_QUALITY = 100` — next/image quality param used site-wide.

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

## The clock lockup and the 404

`ClockFace.tsx` is the white disc, the live watch, and a phrase arced above and
below it. Its geometry took several rounds to get right, so both callers share
it: `AwayOverlay` ("It's Time To" / "Contact Noah") and the 404 page ("Oops!
This is the" / "404 page!"). Don't copy the arc maths to a third place.

Their sizes are shared too, in `lib/clockLockup.ts` — the clock's width per
tier, the arc overhang, and the type beside it. Both are written against `--u`,
so whatever element carries them needs the `artboard` class and must span the
same width, or the two lockups come out different sizes at the same viewport.
The arc words are written in real capitals rather than uppercased in CSS:
Chrome applies `text-transform` to SVG text and Safari does not.

The 404 holds the away screen down for as long as it is mounted, through
`SuppressAwayScreen` and `lib/awayScreen` — a 404 keeps whatever URL was typed,
so there is no path to match on. The arcs overflow the disc by a fifth of its
size and the page reserves that as margin; without it the "return to safety"
link sat on top of the bottom arc, which a screenshot did not make obvious and
a measurement did. `npm run qa:404` covers all of it, with the home page as a
control so it cannot pass by simply never seeing the screen.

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

## Verification habit

After any visual/layout change: run `npm run build` (must exit 0), then
load the live page and measure the actual DOM (`getBoundingClientRect`,
`getComputedStyle`) rather than trusting a description of the fix — several
past "fixes" looked right in code but didn't change on-page pixels because
the wrong element in the render tree was being targeted.
