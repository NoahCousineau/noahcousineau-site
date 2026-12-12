/*
 * LAYOUT SHIFT, the way a phone sees it.
 *
 * Reports CLS and the single worst shift with the element that moved, so
 * a number that got worse names its own cause. Hero.tsx is the known one
 * (it picks a whole layout table from useIsPhone), left deliberately.
 */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE;
const [W, H] = (process.env.SIZE || "390x844").split("x").map(Number);
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const route of (process.env.ROUTES || "/").split(",")) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.addInitScript(() => {
    window.__cls = 0; window.__worst = null;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__cls += e.value;
        if (!window.__worst || e.value > window.__worst.value) {
          window.__worst = { value: e.value,
            who: (e.sources || []).map((s) => s.node && s.node.nodeName
              ? `${s.node.nodeName.toLowerCase()}.${(s.node.className || "").toString().split(" ")[0]}` : "?").slice(0, 3) };
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await p.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(9000);
  const r = await p.evaluate(() => ({ cls: window.__cls, worst: window.__worst }));
  const flag = r.cls < 0.1 ? "good" : r.cls < 0.25 ? "needs work" : "poor";
  console.log(`${route.padEnd(26)} CLS ${r.cls.toFixed(3)}  (${flag})` +
    (r.worst ? `   worst ${r.worst.value.toFixed(3)} ${r.worst.who.join(" ")}` : ""));
  await p.close();
}
await b.close();
