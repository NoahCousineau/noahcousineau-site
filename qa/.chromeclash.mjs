/*
 * DOES ANY MARK SIT ON ANY WORD?
 *
 * The site's two fixed controls — the C mark and the theme toggle — and the
 * project bar's own symbol are all positioned in pixels or in artboard
 * units while the type around them has floors of its own, so the three
 * drift apart at widths nobody measured. Noah, 2026-12-12: "look how the
 * apple is intersecting the C logo and page title... let's make sure that
 * the icons in the headers are shrunk down enough to not intersect with
 * other elements."
 *
 * This takes every MARK (the two controls, the bar symbol) against every
 * run of TEXT on screen — measured as Range rects, which are the glyphs'
 * own boxes and not their elements' — and reports any pair that overlaps
 * by more than a hair. Run it unscrolled for the hero and scrolled for the
 * sticky bar.
 *
 *   QA_BASE=http://localhost:3200 node qa/.chromeclash.mjs
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3200";
const ROUTES = (process.env.ROUTES ||
  "/,/about,/newsletter,/work,/sprouts-farmers-market,/corita-art-center,/socal-earth,/cultural-olympiad-poster,/valley-strong-credit-union,/more-work").split(",");
const SIZES = (process.env.SIZES || "568x320,667x375,740x360,844x390,932x430,768x1024,1024x768,1199x800,390x844")
  .split(",").map((s) => s.split("x").map(Number));
/* A text node's rect is its LINE box, which carries leading above the caps
   and below the baseline, so a couple of pixels of box overlap is slop and
   not ink. 3px is the floor at which the eye starts to see a touch — the
   C mark reads as comfortably clear of "sprouts" at 390 with 1.1px of
   line-box overlap, and as sitting ON the "a" of "about me" at 768 with
   14.2. Anything this flags is worth looking at in a screenshot. */
const TOLERANCE = 3;

const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext();
const p = await ctx.newPage();
let clashes = 0;

const PROBE = (tol) => {
  const vis = (el) => {
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05;
  };
  const marks = [];
  const add = (el, label, inset = 0) => {
    if (!el || !vis(el)) return;
    const b = el.getBoundingClientRect();
    const r = { left: b.left + inset, right: b.right - inset,
      top: b.top + inset, bottom: b.bottom - inset,
      width: b.width - inset * 2, height: b.height - inset * 2 };
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) return;
    marks.push({ label, r });
  };
  add(document.querySelector('a[aria-label="Back to home"] svg'), "C mark");
  /* The switch carries `p-2 -m-2`, so its ink is its box inset by 8px on
     every side. Measuring the box instead cries wolf by 8px. */
  add(document.querySelector("[data-theme-toggle]"), "theme toggle", 8);
  add(document.querySelector(".proj-bar-symbol"), "bar symbol");

  /* Every run of text on screen, as its glyphs' own boxes. */
  const texts = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!el || !vis(el)) continue;
    /* Hidden from a reader AND from the eye is not text on screen. */
    if (el.closest('[aria-hidden="true"]') && getComputedStyle(el).visibility === "hidden") continue;
    const rng = document.createRange();
    rng.selectNodeContents(n);
    for (const r of rng.getClientRects()) {
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) continue;
      texts.push({ label: JSON.stringify(n.nodeValue.trim().slice(0, 42)), r });
    }
  }
  const out = [];
  for (const m of marks) {
    for (const t of texts) {
      const ox = Math.min(m.r.right, t.r.right) - Math.max(m.r.left, t.r.left);
      const oy = Math.min(m.r.bottom, t.r.bottom) - Math.max(m.r.top, t.r.top);
      if (ox > tol && oy > tol) out.push(`${m.label} x ${t.label}  ${ox.toFixed(1)}x${oy.toFixed(1)}px`);
    }
  }
  return out;
};

for (const [w, h] of SIZES) {
  console.log(`\n=== ${w}x${h} ===`);
  for (const route of ROUTES) {
    await p.setViewportSize({ width: w, height: h });
    await p.goto(BASE + route, { waitUntil: "networkidle" });
    await p.waitForTimeout(1200);
    const top = await p.evaluate(PROBE, TOLERANCE);
    /* And again with the project bar pinned. */
    const pinned = await p.evaluate(async () => {
      const first = document.querySelector(".proj-bar-fade")?.closest(".sticky");
      if (!first) return false;
      scrollTo(0, scrollY + first.getBoundingClientRect().top + 40);
      await new Promise((r) => setTimeout(r, 900));
      return true;
    });
    const bar = pinned ? await p.evaluate(PROBE, TOLERANCE) : [];
    const all = [...top.map((s) => "hero: " + s), ...bar.map((s) => "bar:  " + s)];
    clashes += all.length;
    console.log(`  ${route.padEnd(29)} ${all.length ? "" : "clear"}`);
    all.forEach((s) => console.log("      " + s));
  }
}
console.log(clashes ? `\n${clashes} overlapping pairs.` : "\nNo mark sits on any word, at any size tested.");
await b.close();
process.exit(clashes ? 1 : 0);
