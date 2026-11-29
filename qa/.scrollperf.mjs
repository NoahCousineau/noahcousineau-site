/* HOW CHOPPY IS THE SCROLL, and is it the header?
   2026-11-29, Noah: "on some of these, the page scroll is choppier."
   Scrolls a page in wheel steps and records the interval between animation
   frames, plus any long task. Run it on a project page and on one without
   the falling-objects header to see whether the header is the cost. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PAGES = (process.env.SLUGS || "socal-earth,corita-art-center,work,about").split(",");
const STEPS = Number(process.env.STEPS || 40);

const browser = await chromium.launch({ executablePath: EXE });
for (const slug of PAGES) {
  const ctx = await browser.newContext({
    viewport: { width: Number(process.env.VW || 1440), height: Number(process.env.VH || 900) },
    deviceScaleFactor: Number(process.env.DPR || 1),
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => {
    const o = [...document.querySelectorAll("div")].filter((d) => {
      const c = getComputedStyle(d);
      return c.position === "fixed" && +c.zIndex >= 9999;
    });
    return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
  }, null, { timeout: 60000 }).catch(() => {});
  // SETTLE=0 scrolls as soon as the page is up, which is when the images
  // are still decoding — the moment a reader actually scrolls.
  await page.waitForTimeout(Number(process.env.SETTLE ?? 9000));

  await page.evaluate(() => {
    window.__f = [];
    window.__long = [];
    let last = performance.now();
    const tick = (t) => { window.__f.push(t - last); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__long.push(Math.round(e.duration));
      }).observe({ entryTypes: ["longtask"] });
    } catch {}
  });
  await page.mouse.move(720, 450);
  for (let i = 0; i < STEPS; i++) {
    await page.mouse.wheel(0, Number(process.env.DELTA || 120));
    await page.waitForTimeout(Number(process.env.GAP ?? 40));
  }
  const r = await page.evaluate(() => {
    const f = window.__f.slice(2).sort((a, b) => a - b);
    const q = (p) => Math.round(f[Math.floor(f.length * p)] || 0);
    return {
      frames: f.length,
      p50: q(0.5), p95: q(0.95), worst: Math.round(f[f.length - 1] || 0),
      over20: f.filter((x) => x > 20).length,
      over33: f.filter((x) => x > 33).length,
      long: window.__long.length,
      longWorst: Math.max(0, ...window.__long),
      y: Math.round(window.scrollY),
    };
  });
  console.log(
    `${slug.padEnd(22)} frames ${String(r.frames).padStart(4)}  p50 ${String(r.p50).padStart(3)}ms  ` +
    `p95 ${String(r.p95).padStart(3)}ms  worst ${String(r.worst).padStart(4)}ms  ` +
    `>20ms ${String(r.over20).padStart(3)}  >33ms ${String(r.over33).padStart(3)}  ` +
    `longtasks ${r.long} (worst ${r.longWorst}ms)  scrolled ${r.y}px`
  );
  await ctx.close();
}
await browser.close();
