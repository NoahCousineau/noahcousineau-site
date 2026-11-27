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
 *   LANDS     the header's mark plays its sequence on its own, without
 *             anyone touching it, once the object has come to rest
 *   RESTS     it finishes on `heroFrame` — the frame where the object is
 *             finished rather than mid-draw. For Sprouts, the one set that
 *             shrinks, that means the whole apple again and not the core
 *   REPLAYS   a click runs it again from the start
 *   DRAWN     Valley Strong's house is uncovered stroke by stroke through a
 *             growing disc, not cut between stages, and every earlier
 *             stroke stays on screen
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

/** slug -> [frame count, heroFrame, drawn?] — from src/lib/projectObjects.ts */
const PAGES = [
  ["sprouts-farmers-market", 5, 1, false],
  ["corita-art-center", 4, 4, false],
  ["socal-earth", 4, 4, false],
  ["cultural-olympiad-poster", 5, 5, false],
  ["valley-strong-credit-union", 7, 7, true],
  ["more-work", 7, 7, false],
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
  const log = { hero: [], bar: [] };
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
      const heroRoot = anims.find((a) => !bar || !bar.contains(a))?.parentElement;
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

for (const [slug, frameCount, heroFrame, drawn] of PAGES) {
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
    fail(slug, `the mark never played on landing (waited ${LAND_TIMEOUT_MS / 1000}s)`);
    await page.close();
    continue;
  }

  /* Let the run finish. */
  await page.waitForTimeout(frameCount * 1700 + 1500);
  const hero = await page.evaluate(() => window.__frames.hero);
  const clips = await page.evaluate(() => window.__frames.heroClips ?? []);

  const reached = Math.max(...hero.map((s) => s.top));
  if (reached < frameCount - 1)
    fail(slug, `only reached frame ${reached + 1} of ${frameCount}`);

  const resting = hero[hero.length - 1].top + 1;
  if (resting !== heroFrame)
    fail(slug, `rested on frame ${resting}, expected heroFrame ${heroFrame}`);

  if (drawn) {
    const stacked = hero.some((s) => s.count > 1);
    if (!stacked) fail(slug, "a drawn object should keep earlier strokes on screen");
    if (!clips.length) fail(slug, "a drawn object should be uncovered through a growing disc");
    else if (!clips.some((c) => /circle\(0(\.0+)?%/.test(c)))
      fail(slug, "each stroke should start from a point");
  } else {
    const multi = hero.filter((s) => s.count > 1).length;
    if (multi) fail(slug, `${multi} samples had more than one frame visible — frames must CUT`);
  }

  /* REPLAYS — a click runs it again. */
  const before = (await page.evaluate(() => window.__frames.hero.length)) ?? 0;
  await page.evaluate(() => {
    const bar = document.querySelector(".proj-bar-symbol");
    const a = [...document.querySelectorAll('img[src*="project-animations"]')].find(
      (x) => !bar || !bar.contains(x)
    );
    a.parentElement.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(frameCount * 1700 + 1200);
  const after = await page.evaluate(() => window.__frames.hero.length);
  if (after <= before) fail(slug, "a click did not replay it");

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
    await page.waitForTimeout(frameCount * 1700 + 1200);
    const bar = await page.evaluate(() => window.__frames.bar);
    if (!bar.some((s) => s.top > 0)) fail(slug, "the bar symbol never animated");
    const now = await page.evaluate(() => {
      const r = document.querySelector(".proj-bar-symbol").getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    if (Math.abs(now.h - barBox.h) > 1 || Math.abs(now.w - barBox.w) > 1)
      fail(slug, `the bar symbol resized while playing: ${barBox.w}x${barBox.h} -> ${now.w}x${now.h}`);
  }

  if (!failures) console.log(`  ${slug.padEnd(27)} lands, rests on ${heroFrame}, replays, bar animates`);
  else console.log(`  ${slug.padEnd(27)} checked`);
  await page.close();
}

await browser.close();

if (failures) {
  console.log(`\n${failures} problem${failures === 1 ? "" : "s"}.\n`);
  process.exit(1);
}
console.log("\nEvery project's mark plays on landing, rests right, and replays.\n");
