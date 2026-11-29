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
    const tipped = await page.evaluate(async (ms) => {
      const bar = document.querySelector(".proj-bar-symbol");
      const imgs = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
        (i) => !bar || !bar.contains(i)
      );
      /* The element that DECLARES the property, not merely one with a
         transform: `seat()` puts an inline translateY on the img itself, so
         `closest` would stop there and the override would never reach the
         wrapper that reads it. Finding nothing is a finding — it means
         useDropField has stopped publishing the pose. */
      let body = imgs[0];
      while (body && !body.style?.getPropertyValue("--nc-body-rot")) body = body.parentElement;
      if (!body) return { error: "the mark's body publishes no --nc-body-rot" };
      const was = body.style.getPropertyValue("--nc-body-rot");
      const shown = () => {
        const on = imgs.map((i) => getComputedStyle(i).opacity === "1");
        return on.lastIndexOf(true);
      };
      body.style.setProperty("--nc-body-rot", "180");
      /* Two things to get out of the way before counting. The frame already
         on screen was chosen under the old pose and stays until the cycle
         next steps — up to the opening hold — so it says nothing about the
         new one; and the physics rewrites this property whenever the
         rounded angle changes, so a body still creeping would wipe the
         override. Hence: re-assert every poll, and start the tally at the
         first frame CHANGE after the override. */
      const before = shown();
      const seen = new Set();
      let counting = false;
      const until = performance.now() + ms;
      while (performance.now() < until) {
        body.style.setProperty("--nc-body-rot", "180");
        const top = shown();
        if (!counting && top >= 0 && top !== before) counting = true;
        if (counting && top >= 0) seen.add(top);
        await new Promise((r) => setTimeout(r, 60));
      }
      if (was) body.style.setProperty("--nc-body-rot", was);
      else body.style.removeProperty("--nc-body-rot");
      if (!seen.size) return { error: "the mark never changed frame while tipped over" };
      return { lowest: Math.min(...seen), frames: [...seen].sort((x, y) => x - y) };
    }, Math.min(cycleMs * 1.4 + 2000, 20000));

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

  /* HOLDS — grab it and it should stop dead on the frame it is showing. */
  const box = await page.evaluate(() => {
    const bar = document.querySelector(".proj-bar-symbol");
    const img = [...document.querySelectorAll('img[src*="project-animations"]')].find(
      (x) => !bar || !bar.contains(x)
    );
    const r = img.parentElement.parentElement.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.waitForTimeout(400);
  const atGrab = await page.evaluate(() => window.__frames.hero.length);
  await page.waitForTimeout(Math.max(4000, frameMs * 4));
  const whileHeld = await page.evaluate(() => window.__frames.hero.length);
  if (whileHeld !== atGrab)
    fail(slug, `it kept playing while held (${whileHeld - atGrab} frame changes)`);
  await page.mouse.up();
  await page.waitForTimeout(Math.max(4000, frameMs * 4) + FIRST_HOLD_MS);
  const afterRelease = await page.evaluate(() => window.__frames.hero.length);
  if (afterRelease <= whileHeld) fail(slug, "it did not start again when released");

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
    console.log(`  ${slug.padEnd(27)} loops (${runs} cycles), ${nudges ? "nudges, " : ""}${drawn ? "stacks" : "seated"}, holds when grabbed, bar animates`);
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
