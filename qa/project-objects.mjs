/*
 * THE PROJECT'S OWN MARK PLAYS AS IT LANDS (2026-11-27)
 *
 * Noah: "I want the little animations that we made, like the apple being
 * eaten or the heart growing, to be moved into the corresponding project
 * pages... They should replace the still versions... I also want the little
 * icon in the top left for each project page to be animated as well." And
 * on how: "have it play when landing, then have it loop again if the user
 * clicks on it."
 *
 * REPLACES qa/home-objects.mjs, which tested these same objects in the home
 * grid. They are not there any more: the grid plays each project's video
 * now, so that script's premises — six objects in view, sharing a page-wide
 * slot book so no two cut together — describe a page that no longer exists.
 * What still holds is checked here, against the pages they moved to.
 *
 * Measured from the DOM rather than from the code's intentions: which frame
 * is showing is read off the frame images' own opacity, and every change is
 * logged with its time.
 *
 *   LANDS     the header's mark starts on its own, without anyone touching
 *             it, once the object has come to rest
 *   LOOPS     and keeps going round — forward through the frames, a rest on
 *             the finished object, a quick stepped rewind, again. Noah:
 *             "let's make them repeat and loop how they did before."
 *   NUDGES    each cut lands with a small rigid move on the wrapper inside
 *             the physics body — "the sprouts apple should shake a bit when
 *             bitten just like we had it previously"
 *   HOLDS     grabbing it freezes the frame it is on, and letting go starts
 *             it again from there rather than from the beginning
 *   SEATED    every frame of a growing object sits on the same line, so a
 *             small early frame is ON THE FLOOR rather than hanging in the
 *             middle of the canvas. Noah: "the small flame should be on the
 *             bottom like the rest of the icons. As it animates and grows,
 *             there shouldn't be any blank empty space around it." Measured
 *             off the decoded pixels — each frame is drawn to a canvas and
 *             its lowest opaque row found — rather than from the numbers in
 *             projectObjects.ts, so the check cannot agree with a mistake in
 *             its own input
 *   DRAWN     Valley Strong's house is uncovered stroke by stroke through a
 *             growing disc, not cut between stages, every earlier stroke
 *             stays on screen, and its frames are NOT re-seated — they stack,
 *             so their registration is the drawing
 *   PLACED    the mark comes to rest ON THE RULE at its opening frame
 *             rather than perched on a neighbour, and its FINISHED frame
 *             stays inside the header rather than hanging over the edge.
 *             Both are about where the element ended up, which SEATED —
 *             measured in the element's own coordinates — cannot see
 *   BAR       the little symbol in the sticky bar plays when the bar
 *             arrives, and keeps the size it had as a still (no reflow of
 *             the strip it sits in)
 *
 * Usage: QA_BASE=http://localhost:3100 node qa/project-objects.mjs
 */

import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const CHROME =
  process.env.QA_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
/* The header waits for every full-resolution image on the page to decode
   before it arms the drop, then the mark is the last body released and has
   to fall and settle. On a dev server that is slow; this is a ceiling, not
   an expectation. */
const LAND_TIMEOUT_MS = Number(process.env.LAND_MS || 75000);
/* Must match ObjectFrames. */
const FIRST_HOLD_MS = 2600;
const LAST_HOLD_MS = 4200;

/** slug -> [frames, frameMs, drawn?, nudges?, base?] — from
 *  src/lib/projectObjects.ts. `more-work` sets flourish "none" (its seven
 *  frames go by in a third of a second, too fast for a nudge to land), and a
 *  drawn object is drawn rather than nudged — so neither is expected to move
 *  its wrapper.
 *
 *  `base` is the object's `baseFrame` as a 0-BASED index: the frame the
 *  cycle opens on and rewinds to, which is 0 for everything except Valley
 *  Strong. It is not cosmetic here — a cycle is counted as "reached the top,
 *  then came all the way back", and "all the way back" means back to the
 *  base. Looking for frame 0 instead reported a mark that loops perfectly
 *  well as "not looping", because the lone opening frame it was watching for
 *  is exactly the one `baseFrame` exists to keep off the screen.
 *
 *  `holdsBackWhenTipped` — does this mark stop painting its opening frame
 *  once the body is past UPRIGHT_DEG from upright? True for every mark that
 *  grows from much smaller than its finished self, which is all of them
 *  except Sprouts (its first frame is already the full bag, so there is
 *  never anything off the ground) and Valley Strong (drawn: its frames are
 *  strokes of one drawing and the rule deliberately does not apply). See
 *  "A growing mark must not paint a frame that is off the ground". */
const PAGES = [
  ["sprouts-farmers-market", 5, 620, false, true, 0, false],
  ["corita-art-center", 4, 1500, false, true, 0, true],
  ["socal-earth", 4, 1500, false, true, 0, true],
  ["cultural-olympiad-poster", 5, 550, false, true, 0, true],
  ["valley-strong-credit-union", 7, 1600, true, false, 1, false],
  ["more-work", 7, 56, false, false, 0, true],
];

{
  let res;
  try {
    res = await fetch(BASE + "/");
  } catch (e) {
    console.error(`\nNothing answering at ${BASE}/ — ${e.message}\n`);
    process.exit(2);
  }
  if (!res.ok) {
    console.error(`\n${BASE}/ returned ${res.status}. Is QA_BASE right?\n`);
    process.exit(2);
  }
}

/* Installed before the page's own scripts: samples which frame each object
   is showing, so nothing depends on this script polling fast enough. */
const RECORDER = () => {
  const log = { hero: [], bar: [], nudges: 0 };
  window.__frames = log;
  const read = (root) => {
    const imgs = [...root.querySelectorAll("img")];
    const on = imgs.map((i) => getComputedStyle(i).opacity === "1");
    return {
      top: on.lastIndexOf(true), // the frame on show (drawn objects stack)
      count: on.filter(Boolean).length,
      clip: imgs.map((i) => i.style.clipPath).find(Boolean) || null,
    };
  };
  const tick = () => {
    const anims = [...document.querySelectorAll('img[src*="project-animations"]')];
    if (anims.length) {
      const bar = document.querySelector(".proj-bar-symbol");
      const heroImg = anims.find((a) => !bar || !bar.contains(a));
      const heroRoot = heroImg?.parentElement;
      /* The nudge is applied to the wrapper the frames sit in, never to the
         element the physics owns. A non-identity transform there is a move
         this component made. */
      if (heroRoot) {
        const t = getComputedStyle(heroRoot).transform;
        if (t && t !== "none" && t !== "matrix(1, 0, 0, 1, 0, 0)") log.nudges++;
      }
      for (const [key, root] of [
        ["hero", heroRoot],
        ["bar", bar],
      ]) {
        if (!root) continue;
        const s = read(root);
        const prev = log[key][log[key].length - 1];
        if (!prev || prev.top !== s.top || prev.count !== s.count)
          log[key].push({ ...s, t: Math.round(performance.now()) });
        if (s.clip) (log[key + "Clips"] ??= []).push(s.clip);
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(RECORDER);

let failures = 0;
const fail = (slug, msg) => {
  console.log(`  ✗ ${slug}: ${msg}`);
  failures++;
};

for (const [slug, frameCount, frameMs, drawn, nudges, base = 0, holdsBackWhenTipped = false] of PAGES) {
  const before = failures;
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });

  /* LANDS — wait for the mark to move off its first frame on its own. */
  let landed = true;
  try {
    await page.waitForFunction(
      () => (window.__frames?.hero ?? []).some((s) => s.top > 0),
      null,
      { timeout: LAND_TIMEOUT_MS, polling: 200 }
    );
  } catch {
    landed = false;
  }
  if (!landed) {
    fail(slug, `the mark never started on its own (waited ${LAND_TIMEOUT_MS / 1000}s)`);
    await page.close();
    continue;
  }

  /* LOOPS — watch long enough for two full cycles. One cycle is the first
     hold, the frames at their own pace, the long rest and the rewind. */
  const cycleMs = FIRST_HOLD_MS + frameCount * frameMs + LAST_HOLD_MS + frameCount * 90;
  /* 2.6 cycles, not 2.2. At 2.2 the ampersand — whose seven frames go by in
     a third of a second, so its cycle is almost all hold — landed on 1
     completed cycle about as often as 2 and the run flaked. The margin is
     cheap; a false failure is not. */
  await page.waitForTimeout(Math.min(cycleMs * 2.6 + 3000, 46000));

  const hero = await page.evaluate(() => window.__frames.hero);
  const clips = await page.evaluate(() => window.__frames.heroClips ?? []);
  const nudgeFrames = await page.evaluate(() => window.__frames.nudges);

  const reached = Math.max(...hero.map((s) => s.top));
  if (reached < frameCount - 1)
    fail(slug, `only reached frame ${reached + 1} of ${frameCount}`);

  /* A completed cycle is: reach the last frame, then come all the way back
     to the first. Counted that way rather than as "climbed to the top",
     because the flame's burn finale flares between the last two frames
     several times a second — real, wanted, and indistinguishable from a
     fresh climb if you only look for one. Measured: counting climbs gave
     Cultural Olympiad 11 "runs" in a window that holds two cycles. */
  let runs = 0;
  let peaked = false;
  for (const s2 of hero) {
    if (s2.top === frameCount - 1) peaked = true;
    else if (s2.top === base && peaked) {
      runs++;
      peaked = false;
    }
  }
  if (runs < 2) fail(slug, `only ${runs} completed cycle(s) in ${Math.round((cycleMs * 2.6) / 1000)}s — it is not looping`);

  /* ...and it rewinds rather than cutting back. */
  const descends = hero.some((s, i) => i && s.top < hero[i - 1].top && hero[i - 1].top === frameCount - 1);
  if (!descends) fail(slug, "no rewind after the finished frame");

  if (nudges && nudgeFrames === 0)
    fail(slug, "no nudge: the wrapper never moved");
  if (!nudges && !drawn && nudgeFrames > 0)
    fail(slug, `expected no nudge (flourish "none") but the wrapper moved on ${nudgeFrames} frames`);

  /* SEATED — where does each frame's artwork actually end, in the element's
     own coordinates? Read from the decoded image rather than from the
     measured table it was built from. Local coordinates, not
     getBoundingClientRect: the nudge rotates the wrapper these sit in, and a
     rotated box reports its axis-aligned bounds, which is a different number
     entirely. */
  const seating = await page.evaluate(() => {
    const bar = document.querySelector(".proj-bar-symbol");
    const imgs = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
      (i) => !bar || !bar.contains(i)
    );
    if (!imgs.length) return null;
    const H = imgs[0].offsetHeight;
    const W = imgs[0].offsetWidth;
    const S = 120; // sample height; enough to place an edge within a pixel
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const out = [];
    for (const im of imgs) {
      const nw = im.naturalWidth, nh = im.naturalHeight;
      if (!nw || !nh) return { error: "a frame had not decoded" };
      c.width = Math.max(1, Math.round((S * nw) / nh));
      c.height = S;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(im, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let bottom = -1;
      for (let y = c.height - 1; y >= 0 && bottom < 0; y--)
        for (let x = 0; x < c.width; x++)
          if (d[(y * c.width + x) * 4 + 3] > 24) { bottom = y; break; }
      const tr = getComputedStyle(im).transform;
      const ty = tr && tr !== "none" ? parseFloat(tr.split(",")[5]) : 0;
      out.push({
        inkBottomLocal: (bottom / S) * H + ty,
        inlineTransform: im.style.transform || "",
      });
    }
    return { H, W, frames: out };
  });

  if (!seating || seating.error) {
    fail(slug, `could not measure frame seating${seating?.error ? `: ${seating.error}` : ""}`);
  } else if (drawn) {
    /* A drawn object's frames stack: re-seating them would pull the drawing
       apart, so none of them may carry a shift. */
    const moved = seating.frames.filter((f) => f.inlineTransform).length;
    if (moved) fail(slug, `${moved} frame(s) of a DRAWN object were re-seated — its frames stack`);
  } else {
    const vals = seating.frames.map((f) => f.inkBottomLocal);
    const spread = Math.max(...vals) - Math.min(...vals);
    /* One sampled row is H/120 of the element, so a pixel or so of
       disagreement is the sampling, not the layout. */
    const tol = Math.max(2, seating.H / 50);
    if (spread > tol)
      fail(
        slug,
        `frames do not sit on one line: ${spread.toFixed(1)}px of spread across ${vals.length} frames ` +
          `(tolerance ${tol.toFixed(1)}px) — a small frame is floating`
      );
  }

  /* ON THE RULE, AND INSIDE THE HEADER (2026-11-28).
     Noah: "There is still empty floating space around icons like the soCal
     Earth sun when it's at it's smallest."

     SEATED above is measured in the element's own coordinates, so it can
     only tell you the frames agree with each other — it is blind to where
     the element as a whole ended up. These two are about that, and both
     are failure modes the fix for that report actually arrived with before
     being corrected:

       ON THE RULE. The mark's collision outline now follows the frame it
       is painting, so the pile packs around a growing mark instead of
       around a hole the size of its finished self. A small outline does
       not bridge a gap the way a big one does, and with the mark still
       released LAST — onto a pile that had already settled — the sun came
       to rest on top of the flower, 90px clear of the rule. It is released
       FIRST now, onto an empty floor.

       INSIDE THE HEADER. The sides of the arena have to measure what the
       mark will GROW INTO, not the frame of the moment, or the mark rolls
       on until its opening frame meets the edge and its finished self hangs
       over the side. Measured before that was fixed: 108px of the sun off
       the right of the header.

     Both read the decoded alpha through the element's own transform, so a
     tilted body is measured where its ink actually lands rather than by its
     axis-aligned box. */
  const placed = await page.evaluate(async () => {
    const bar = document.querySelector(".proj-bar-symbol");
    const imgs = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
      (i) => !bar || !bar.contains(i)
    );
    const arenaEl = document.querySelector("section > div.absolute.inset-x-0.top-0");
    if (!imgs.length || !arenaEl) return { error: "no mark, or no arena" };
    const arena = arenaEl.getBoundingClientRect();

    /** The painted ink of one frame, in viewport px, through its transform. */
    const inkOf = (im) => {
      const b = im.getBoundingClientRect();
      if (!im.naturalWidth || b.width < 2) return null;
      const sc = Math.min(1, 300 / Math.max(b.width, b.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(b.width * sc));
      c.height = Math.max(1, Math.round(b.height * sc));
      const g = c.getContext("2d", { willReadFrequently: true });
      const m = new DOMMatrix(getComputedStyle(im).transform);
      const ow = im.offsetWidth, oh = im.offsetHeight;
      g.translate(c.width / 2, c.height / 2);
      g.scale(sc, sc);
      g.transform(m.a, m.b, m.c, m.d, 0, 0);
      g.drawImage(im, -ow / 2, -oh / 2, ow, oh);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let lo = Infinity, hi = -Infinity, bottom = -1;
      for (let y = c.height - 1; y >= 0; y--)
        for (let x = 0; x < c.width; x++)
          if (d[(y * c.width + x) * 4 + 3] > 24) {
            if (bottom < 0) bottom = y;
            if (x < lo) lo = x;
            if (x > hi) hi = x;
          }
      if (bottom < 0) return null;
      return {
        bottom: b.top + bottom / sc,
        left: b.left + lo / sc,
        right: b.left + hi / sc,
      };
    };

    const shown = imgs.find((i) => getComputedStyle(i).opacity === "1") || imgs[0];
    const openInk = inkOf(shown);
    const grownInk = inkOf(imgs[imgs.length - 1]);
    if (!openInk || !grownInk) return { error: "a frame had not decoded" };
    return {
      arenaW: arena.width,
      arenaH: arena.height,
      aboveRule: arena.bottom - openInk.bottom,
      overLeft: Math.max(0, arena.left - grownInk.left),
      overRight: Math.max(0, grownInk.right - arena.right),
    };
  });

  if (!placed || placed.error) {
    fail(slug, `could not measure where the mark came to rest${placed?.error ? `: ${placed.error}` : ""}`);
  } else {
    /* The pile rests within a dozen px of the rule as a matter of course —
       see "Why the icons can rest on air" in CLAUDE.md. This is looking for
       a mark perched on a NEIGHBOUR, which is an order of magnitude more. */
    const floatTol = Math.max(24, placed.arenaH * 0.05);
    if (placed.aboveRule > floatTol)
      fail(
        slug,
        `the mark is resting ${placed.aboveRule.toFixed(0)}px clear of the rule at its opening ` +
          `frame (tolerance ${floatTol.toFixed(0)}px) — it landed on something instead of the floor`
      );
    const edgeTol = Math.max(4, placed.arenaW * 0.01);
    if (placed.overLeft > edgeTol || placed.overRight > edgeTol)
      fail(
        slug,
        `the finished mark hangs over the edge of the header by ` +
          `${Math.max(placed.overLeft, placed.overRight).toFixed(0)}px ` +
          `(tolerance ${edgeTol.toFixed(0)}px)`
      );
  }

  /* GROUNDED WHEN TIPPED OVER. Seating above is measured in the element's
     own coordinates, so it can only see the registration — it is blind to
     the case this guards, which is the body coming to rest on a part of
     itself that the early frames do not have. A flame balanced on its tip
     painted frame 1, the flame's base, 440px up in the air.

     The pose is published by useDropField as `--nc-body-rot` and read by
     ObjectFrames, so overriding that one property drives the real decision
     through the real code path. The physics only rewrites it when the
     rounded angle CHANGES, so on a mark that has come to rest the override
     stands. The element is not actually turned — this asks what the mark
     decides to paint, not where the pixels land, which is the half a
     browser can answer. */
  if (holdsBackWhenTipped) {
    const tipped = await page.evaluate(async ({ ms, HOLD }) => {
      const bar = document.querySelector(".proj-bar-symbol");
      const imgs = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
        (i) => !bar || !bar.contains(i)
      );
      /* The element that DECLARES the property, not merely one with a
         transform: `seat()` puts an inline translateY on the img itself, so
         `closest` would stop there and the override would never reach the
         wrapper that reads it. Finding nothing is a finding — it means
         useDropField has stopped publishing the pose. */
      /* THE WIRING FIRST: some ancestor must actually be publishing the
         pose, or this check is testing nothing. Finding none is a finding. */
      let body = imgs[0];
      while (body && !body.style?.getPropertyValue("--nc-body-rot")) body = body.parentElement;
      if (!body) return { error: "the mark's body publishes no --nc-body-rot" };
      /* THE OVERRIDE GOES WHERE THE MARK READS IT, which is the wrapper the
         frames sit in — `rockRef` in ObjectFrames, and the <img>'s own
         parent here. Setting it on the body instead meant fighting the
         physics for the property: it rewrites it whenever the rounded angle
         changes, and `register` clears what it last published on every
         re-render, so the real angle came back between polls and the mark
         stepped under it. Measured: this check failed about one run in
         three that way, with the whole cycle painting while "tipped over".
         Set one level down and nothing else writes there, so the pose the
         mark reads is the pose this asked for, every frame. */
      const rock = imgs[0].parentElement;
      const was = rock.style.getPropertyValue("--nc-body-rot");
      const shown = () => {
        const on = imgs.map((i) => getComputedStyle(i).opacity === "1");
        return on.lastIndexOf(true);
      };
      rock.style.setProperty("--nc-body-rot", "180");
      const before = shown();
      const seen = new Set();
      let settled = 0;
      const until = performance.now() + ms;
      const started = performance.now();
      while (performance.now() < until) {
        rock.style.setProperty("--nc-body-rot", "180");
        const top = shown();
        /* Count once the frame that was already on screen can no longer be
           the one being looked at: either the cycle has stepped, or the
           longest hold has gone by with it standing still, which is itself
           the answer — a mark pinned to a frame it CAN rest on is the rule
           working, not the loop being dead. Waiting for a CHANGE was tried
           and flakes: at 180 degrees a mark whose early frames are all off
           the ground correctly paints one frame and never moves. */
        if (top >= 0 && (top !== before || performance.now() - started > HOLD))
          settled++;
        if (settled) seen.add(top);
        await new Promise((r) => setTimeout(r, 60));
      }
      if (was) rock.style.setProperty("--nc-body-rot", was);
      else rock.style.removeProperty("--nc-body-rot");
      if (!seen.size) return { error: "the mark painted nothing while tipped over" };
      return { lowest: Math.min(...seen), frames: [...seen].sort((x, y) => x - y) };
    }, { ms: Math.min(cycleMs * 1.4 + 4000, 26000), HOLD: LAST_HOLD_MS + 1200 });

    if (tipped.error) fail(slug, tipped.error);
    else if (tipped.lowest === 0)
      fail(
        slug,
        `upside down it still paints frame 1, which is off the ground there ` +
          `(frames seen: ${tipped.frames.map((f) => f + 1).join(",")})`
      );
  }

  if (drawn) {
    const stacked = hero.some((s) => s.count > 1);
    if (!stacked) fail(slug, "a drawn object should keep earlier strokes on screen");
    if (!clips.length) fail(slug, "a drawn object should be uncovered as it is drawn");
    /* Either shape counts: a sweep (the pen travelling along the line) or
       the disc it replaced, which is still the fallback for a stroke with
       no measured direction. What must be true is that a stroke starts with
       nothing of itself on screen. */
    else if (!clips.some((c) => /^polygon\(/.test(c) || /circle\(0(\.0+)?%/.test(c)))
      fail(slug, "each stroke should start before the pen has moved");
  } else {
    const multi = hero.filter((s) => s.count > 1).length;
    if (multi) fail(slug, `${multi} samples had more than one frame visible — frames must CUT`);
  }

  /* HOLDS — grab it and it should stop dead on the frame it is showing.
     PRESS WHERE THE MARK IS ACTUALLY VISIBLE. This used to press the centre
     of the mark's element BOX, which was reliable only because the mark
     painted over everything. It does not any more (2026-11-28: packed
     against its opening frame, a grown mark covers what it packed against,
     so it is painted underneath), and the pile now hands a press to the
     frontmost object whose OUTLINE contains it — what you can see. Pressing
     a box centre a neighbour happens to be standing on therefore grabs the
     neighbour, which is right, and the Corita heart went on playing.

     So: find a point where the mark's own ink is painted and no other
     object's ink is painted over it. Computed from the DECODED ALPHA of
     everything in the arena, drawn through each element's own transform —
     deliberately not from the outlines the page itself collides with, so
     this is an independent account of what the reader can see. */
  /* Ask while the mark is SITTING on a frame, not mid-sweep. more-work's
     seven frames go by at 56ms, and a point worked out on one of those is
     bare canvas by the time the press lands. */
  await page
    .waitForFunction(
      () => {
        const bar = document.querySelector(".proj-bar-symbol");
        const imgs = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
          (x) => !bar || !bar.contains(x)
        );
        const on = imgs.map((i) => getComputedStyle(i).opacity === "1").lastIndexOf(true);
        const prev = window.__steady;
        window.__steady = { frame: on, since: prev && prev.frame === on ? prev.since : Date.now() };
        return Date.now() - window.__steady.since > 700;
      },
      null,
      { timeout: 20000, polling: 100 }
    )
    .catch(() => {});

  const box = await page.evaluate(() => {
    const bar = document.querySelector(".proj-bar-symbol");
    const marks = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
      (x) => !bar || !bar.contains(x)
    );
    const shownImg = marks.find((i) => getComputedStyle(i).opacity === "1") || marks[0];
    const host = shownImg.parentElement.parentElement;
    const arenaEl = document.querySelector("section > div.absolute.inset-x-0.top-0");
    const arena = arenaEl.getBoundingClientRect();
    const S = 0.25; // a quarter scale is plenty to find a clear patch
    const W = Math.max(1, Math.round(arena.width * S));
    const H = Math.max(1, Math.round(arena.height * S));

    /* THE WHOLE CHAIN, not the element's own transform.
       `getComputedStyle(img).transform` is only the <img>'s own — `seat()`'s
       translateY — while the physics writes its translate and rotate to an
       ancestor and the nudge writes another to the wrapper between them.
       Reading the img alone paints a tilted mark upright, and a grab point
       chosen off that lands on bare canvas, which is exactly how this check
       came to report a mark "still playing" while held.

       getBoxQuads would answer this directly and is not in this Chrome, so
       the map is measured instead: three zero-size probes at known points
       inside the picture's own container give the accumulated affine
       exactly, whatever the chain above them is doing. */
    const mapOf = (el) => {
      const host = el.parentElement;
      const ow = el.offsetWidth, oh = el.offsetHeight;
      if (!ow || !oh) return null;
      const probe = (x, y) => {
        const d = document.createElement("div");
        d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;`;
        host.appendChild(d);
        const r = d.getBoundingClientRect();
        host.removeChild(d);
        return { x: r.left - arena.left, y: r.top - arena.top };
      };
      const o = probe(el.offsetLeft, el.offsetTop);
      const ux = probe(el.offsetLeft + ow, el.offsetTop);
      const uy = probe(el.offsetLeft, el.offsetTop + oh);
      let M = new DOMMatrix([
        (ux.x - o.x) / ow, (ux.y - o.y) / ow,
        (uy.x - o.x) / oh, (uy.y - o.y) / oh,
        o.x, o.y,
      ]);
      /* The probes are siblings, so they do not carry the picture's OWN
         transform. Compose it, about its own origin. */
      const cs = getComputedStyle(el);
      if (cs.transform && cs.transform !== "none") {
        const g = cs.transformOrigin.split(" ").map(parseFloat);
        M = M.translate(g[0] || 0, g[1] || 0)
          .multiply(new DOMMatrix(cs.transform))
          .translate(-(g[0] || 0), -(g[1] || 0));
      }
      return { M, ow, oh };
    };

    const paint = (imgs, anyOpacity = false) => {
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d", { willReadFrequently: true });
      for (const im of imgs) {
        if (!im.naturalWidth) continue;
        if (!anyOpacity && getComputedStyle(im).opacity !== "1") continue;
        const map = mapOf(im);
        if (!map) continue;
        g.save();
        g.scale(S, S);
        g.transform(map.M.a, map.M.b, map.M.c, map.M.d, map.M.e, map.M.f);
        g.drawImage(im, 0, 0, map.ow, map.oh);
        g.restore();
      }
      return g.getImageData(0, 0, W, H).data;
    };

    const all = [...arenaEl.querySelectorAll("img")];
    /* The frame ON SHOW. Asking for a point that is ink in EVERY frame was
       tried and is too strict: the ampersand's opening frame is a blob in
       one corner, and underneath the shapes there is routinely no part of
       it left uncovered, so there was no point to press at all. The press
       follows within a few tens of ms, and the caller waits for a long
       hold before asking, so the frame on show is the frame pressed. */
    const mine = paint([shownImg], true);
    const theirs = paint(all.filter((i) => !host.contains(i)));

    /* The clear patch farthest from any covered pixel, so the press lands
       well inside it rather than on an edge the sampling could misplace. */
    let best = null, bestD = -1;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = (y * W + x) * 4 + 3;
        if (mine[i] <= 24 || theirs[i] > 24) continue;
        let d = 0;
        while (d < 12) {
          const r = d + 1;
          let hit = false;
          for (let dy = -r; dy <= r && !hit; dy++)
            for (let dx = -r; dx <= r && !hit; dx++) {
              const nx = x + dx, ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= W || ny >= H) { hit = true; break; }
              const j = (ny * W + nx) * 4 + 3;
              if (mine[j] <= 24 || theirs[j] > 24) hit = true;
            }
          if (hit) break;
          d = r;
        }
        if (d > bestD) { bestD = d; best = { x, y }; }
      }
    }
    if (!best) return { error: "no part of the mark is visible — it is covered by the shapes" };
    return { x: arena.left + best.x / S, y: arena.top + best.y / S, clearance: bestD / S };
  });
  if (box.error) {
    fail(slug, box.error);
  } else {
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.waitForTimeout(400);
  const atGrab = await page.evaluate(() => window.__frames.hero.length);
  /* Long enough that an UNHELD mark is certain to have moved on: the
     longest a cycle ever sits still is the last frame's hold. */
  await page.waitForTimeout(Math.max(4000, frameMs * 4, LAST_HOLD_MS + 1200));
  const whileHeld = await page.evaluate(() => window.__frames.hero.length);
  if (whileHeld !== atGrab)
    fail(slug, `it kept playing while held (${whileHeld - atGrab} frame changes)`);
  await page.mouse.up();
  await page.waitForTimeout(Math.max(4000, frameMs * 4) + FIRST_HOLD_MS);
  const afterRelease = await page.evaluate(() => window.__frames.hero.length);
  if (afterRelease <= whileHeld) fail(slug, "it did not start again when released");
  }

  /* BAR — plays when the strip arrives, and does not change size doing it. */
  const barBox = await page.evaluate(() => {
    const el = document.querySelector(".proj-bar-symbol");
    if (!el) return null;
    const sect = document.querySelector(".proj-bar-fade")?.closest(".sticky");
    sect?.scrollIntoView({ block: "start" });
    window.scrollBy(0, 40);
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  if (!barBox) fail(slug, "no symbol in the sticky bar");
  else {
    await page.waitForTimeout(FIRST_HOLD_MS + frameCount * frameMs + 1500);
    const bar = await page.evaluate(() => window.__frames.bar);
    if (!bar.some((s) => s.top > 0)) fail(slug, "the bar symbol never animated");
    const now = await page.evaluate(() => {
      const r = document.querySelector(".proj-bar-symbol").getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    if (Math.abs(now.h - barBox.h) > 1 || Math.abs(now.w - barBox.w) > 1)
      fail(slug, `the bar symbol resized while playing: ${barBox.w}x${barBox.h} -> ${now.w}x${now.h}`);
  }

  if (failures === before) {
    console.log(`  ${slug.padEnd(27)} loops (${runs} cycles), ${nudges ? "nudges, " : ""}${drawn ? "stacks" : "seated"}, on the rule, holds when grabbed, bar animates`);
  } else {
    console.log(`  ${slug.padEnd(27)} checked`);
  }
  await page.close();
}

await browser.close();

if (failures) {
  console.log(`\n${failures} problem${failures === 1 ? "" : "s"}.\n`);
  process.exit(1);
}
console.log("\nEvery project's mark loops, nudges, and holds still when grabbed.\n");
