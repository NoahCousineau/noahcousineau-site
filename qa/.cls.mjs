/*
 * WHAT MOVES, FROM WHERE TO WHERE.
 *
 * Layout shift on this site is nearly always the same shape of bug:
 * `useIsPhone()` cannot know the width on the server, so it returns false
 * for the first render and a phone builds the DESKTOP layout before
 * rebuilding itself. The loading curtain hides it from a reader and not
 * from the metric.
 *
 * So this reports each shift's SOURCES with their previous and current
 * rects — the jump itself, not just a score — which is what identifies
 * the component.
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const DPR = Number(process.env.DPR || 3);
const ROUTES = process.argv.slice(2).length ? process.argv.slice(2) : ["/"];

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});

for (const route of ROUTES) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  await page.addInitScript(() => {
    window.__shifts = [];
    const name = (n) => {
      if (!n || n.nodeType !== 1) return String(n);
      const cls = typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 4).join(".") : "";
      const up = [];
      for (let p = n.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
        const pc = typeof p.className === "string" && p.className.trim() ? "." + p.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
        up.push(p.tagName.toLowerCase() + pc);
      }
      return `${n.tagName.toLowerCase()}${cls}  <in ${up.join(" < ")}>`;
    };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__shifts.push({
          value: +e.value.toFixed(4),
          at: Math.round(e.startTime),
          sources: (e.sources || []).map((s) => ({
            node: name(s.node),
            from: s.previousRect ? [Math.round(s.previousRect.x), Math.round(s.previousRect.y), Math.round(s.previousRect.width), Math.round(s.previousRect.height)] : null,
            to: s.currentRect ? [Math.round(s.currentRect.x), Math.round(s.currentRect.y), Math.round(s.currentRect.width), Math.round(s.currentRect.height)] : null,
          })),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(8000);
  const shifts = await page.evaluate(() => window.__shifts);
  const total = shifts.reduce((a, s) => a + s.value, 0);
  console.log(`\n=== ${route} @${W}x${H} dpr${DPR} ===  CLS ${total.toFixed(3)} over ${shifts.length} shift(s)`);
  for (const s of shifts) {
    console.log(`  ${s.value} at ${s.at}ms`);
    for (const src of s.sources) {
      console.log(`      ${src.node}`);
      console.log(`         ${JSON.stringify(src.from)} → ${JSON.stringify(src.to)}`);
    }
  }
  await page.close();
}
await browser.close();
