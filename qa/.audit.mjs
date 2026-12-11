/**
 * THE AWWWARDS SWEEP (2026-12-11).
 *
 * One pass over every route at several widths, reporting the things a
 * professional reviewer notices first and a developer never sees from
 * inside the code: uncaught errors, requests that failed, images that did
 * not decode, horizontal overflow and WHICH element caused it, layout that
 * moves after it is painted, and the weight of the page.
 *
 *   QA_BASE=http://localhost:3200 node qa/.audit.mjs
 *   WIDTHS=390,1512 ROUTES=/,/about node qa/.audit.mjs
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXECUTABLE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const ROUTES = (process.env.ROUTES || [
  "/",
  "/about",
  "/work",
  "/sprouts-farmers-market",
  "/corita-art-center",
  "/socal-earth",
  "/cultural-olympiad-poster",
  "/valley-strong-credit-union",
  "/more-work",
  "/newsletter",
  "/newsletter/welcome-to-the-irregular",
  "/password",
].join(",")).split(",");

const WIDTHS = (process.env.WIDTHS || "390,834,1512").split(",").map(Number);
const HEIGHTS = { 320: 568, 375: 667, 390: 844, 430: 932, 768: 1024, 834: 1112, 1024: 768, 1280: 800, 1512: 900, 1920: 1080, 2560: 1440 };

/* Noise we do not want to read 132 times: the optimiser's own warning, and
   anything a browser says about a page it is not being asked about. */
const IGNORE = [/Download the React DevTools/i, /\[Fast Refresh\]/i];

/* MAKE THE PAGE ACTUALLY LOAD. A first version scrolled once and waited
   450ms, and reported "124 img never finished" on every page — it was
   measuring a page whose pictures had not arrived, so every number after
   that was about a blank. Each image is walked into view and decoded, the
   way qa/assets.mjs does it, then the page is walked down in viewport
   steps so anything that reveals on scroll has revealed. */
const settle = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const imgs = [...document.querySelectorAll("img")];
  for (const img of imgs) { img.loading = "eager"; img.scrollIntoView({ block: "center" }); }
  await Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve())));
  const h = innerHeight;
  for (let y = 0; y < document.body.scrollHeight; y += h) { window.scrollTo(0, y); await sleep(90); }
  window.scrollTo(0, 0);
  await sleep(700);
})()`;

const probe = () => {
  const vw = document.documentElement.clientWidth;
  /* WHICH element overflows, not just that one does. An element counts only
     if its own box reaches past the viewport — a wide child inside a
     clipping parent is not a horizontal scrollbar. */
  const over = [];
  if (document.documentElement.scrollWidth > vw + 1) {
    for (const el of document.querySelectorAll("body *")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right <= vw + 1 && b.left >= -1) continue;
      let clipped = false;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === "hidden" || o === "clip" || o === "auto" || o === "scroll") { clipped = true; break; }
      }
      if (clipped) continue;
      over.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className || "")).slice(0, 60),
        left: Math.round(b.left),
        right: Math.round(b.right),
      });
    }
  }
  const imgs = [...document.querySelectorAll("img")];
  const broken = imgs
    .filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc)
    .map((i) => i.currentSrc.split("/").pop().slice(0, 60));
  const pending = imgs.filter((i) => !i.complete).length;
  /* Pixels asked for against pixels delivered. Under 1 is a soft image on a
     retina screen; far over 1 is bytes nobody can see. */
  const ratios = imgs
    .filter((i) => i.naturalWidth > 0 && i.getBoundingClientRect().width > 4)
    .filter((i) => !/\.svg(\?|$)/i.test(i.currentSrc || i.src))
    .map((i) => ({
      f: (i.currentSrc || i.src).split("?")[0].split("/").pop().slice(0, 44),
      r: +(i.naturalWidth / (i.getBoundingClientRect().width * devicePixelRatio)).toFixed(2),
    }));
  return {
    overflowPx: document.documentElement.scrollWidth - vw,
    over: over.slice(0, 6),
    imgs: imgs.length,
    broken,
    pending,
    soft: ratios.filter((x) => x.r < 0.72).slice(0, 4),
    waste: ratios.filter((x) => x.r > 2.6).slice(0, 4),
    bytes: performance.getEntriesByType("resource").reduce((n, e) => n + (e.transferSize || 0), 0),
    cls: +(window.__cls || 0).toFixed(4),
    longTasks: window.__long || 0,
    docH: Math.round(document.documentElement.scrollHeight),
  };
};

const INIT = `
  window.__cls = 0; window.__long = 0;
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { window.__long += l.getEntries().length; })
      .observe({ type: "longtask", buffered: true });
  } catch {}
`;

const browser = await chromium.launch({ executablePath: EXECUTABLE });
let findings = 0;

for (const width of WIDTHS) {
  const height = HEIGHTS[width] || 900;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await ctx.addInitScript(INIT);
  console.log(`\n=== ${width}x${height} ===`);
  for (const route of ROUTES) {
    const page = await ctx.newPage();
    const errs = [], failed = [], bad = [];
    let reqs = 0;
    page.on("pageerror", (e) => errs.push("UNCAUGHT " + e.message.slice(0, 120)));
    page.on("console", (m) => {
      if (m.type() !== "error" && m.type() !== "warning") return;
      const t = m.text();
      if (IGNORE.some((re) => re.test(t))) return;
      errs.push(m.type().toUpperCase() + " " + t.slice(0, 120));
    });
    page.on("requestfailed", (r) => failed.push(r.url().split("/").pop().slice(0, 50) + " " + (r.failure()?.errorText || "")));
    page.on("response", (r) => {
      reqs++;
      if (r.status() >= 400) bad.push(r.status() + " " + r.url().replace(BASE, "").slice(0, 70));
    });
    let out;
    try {
      await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.evaluate(settle);
      out = await page.evaluate(probe);
    } catch (e) {
      console.log(`  ${route.padEnd(36)} LOAD FAILED: ${e.message.split("\n")[0].slice(0, 80)}`);
      findings++;
      await page.close();
      continue;
    }
    const flags = [];
    if (out.overflowPx > 1) flags.push(`OVERFLOW ${out.overflowPx}px ${JSON.stringify(out.over)}`);
    if (out.broken.length) flags.push(`BROKEN IMG ${JSON.stringify(out.broken)}`);
    if (out.pending) flags.push(`${out.pending} img never finished`);
    if (out.cls > 0.1) flags.push(`CLS ${out.cls}`);
    if (errs.length) flags.push(`JS ${JSON.stringify(errs.slice(0, 3))}`);
    if (bad.length) flags.push(`HTTP ${JSON.stringify(bad.slice(0, 3))}`);
    if (failed.length) flags.push(`REQ FAILED ${JSON.stringify(failed.slice(0, 3))}`);
    if (out.soft.length) flags.push(`SOFT ${JSON.stringify(out.soft)}`);
    findings += flags.length;
    console.log(
      `  ${route.padEnd(36)} img ${String(out.imgs).padStart(3)}  cls ${String(out.cls).padEnd(6)} ` +
        `long ${String(out.longTasks).padStart(2)}  ${(out.bytes / 1048576).toFixed(1)}MB/${reqs}req  h${out.docH}` +
        (flags.length ? "\n      " + flags.join("\n      ") : "")
    );
    if (out.waste.length) console.log(`      (oversized: ${JSON.stringify(out.waste)})`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(`\n${findings} flag(s).`);
