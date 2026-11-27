/*
 * How long after the page starts loading does the project's mark make its
 * first cut? Recorded from before the page's own scripts run, so the clock
 * starts where the reader's does.
 *
 * Usage: QA_BASE=http://localhost:3200 node qa/.firstcut.mjs [slug ...]
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3200";
const CHROME =
  process.env.QA_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SLUGS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["sprouts-farmers-market", "corita-art-center", "socal-earth", "cultural-olympiad-poster", "valley-strong-credit-union", "more-work"];

const RECORDER = () => {
  const out = { landed: null, firstCut: null, lastBodyStill: null };
  window.__fc = out;
  let lastMoved = null;
  const prev = new Map();
  const tick = () => {
    const t = Math.round(performance.now());
    const bodies = [...document.querySelectorAll(".cursor-grab")];
    let moved = false;
    bodies.forEach((b, i) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(b).transform);
      const cur = `${m.e.toFixed(1)},${m.f.toFixed(1)},${m.b.toFixed(3)}`;
      if (prev.get(i) && prev.get(i) !== cur) moved = true;
      prev.set(i, cur);
    });
    if (moved) lastMoved = t;
    if (lastMoved && !moved && out.lastBodyStill === null && t - lastMoved > 600)
      out.lastBodyStill = lastMoved;
    const bar = document.querySelector(".proj-bar-symbol");
    const hero = [...document.querySelectorAll('img[src*="project-animations"]')].filter(
      (i) => !bar || !bar.contains(i)
    );
    if (hero.length && out.firstCut === null) {
      const on = hero.map((i) => getComputedStyle(i).opacity === "1");
      if (on.lastIndexOf(true) > 0) out.firstCut = t;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(RECORDER);

for (const slug of SLUGS) {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(26000);
  const r = await page.evaluate(() => window.__fc);
  console.log(
    `${slug.padEnd(27)} pile still @${String(r.lastBodyStill ?? "?").padStart(5)}ms` +
      `   first cut @${String(r.firstCut ?? "never").padStart(5)}ms` +
      (r.firstCut && r.lastBodyStill ? `   (${r.firstCut - r.lastBodyStill}ms after it settled)` : "")
  );
  await page.close();
}
await browser.close();
