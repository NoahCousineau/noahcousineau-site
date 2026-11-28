/* qa/throw-settle.mjs watches a thrown header icon for 7 seconds, which
 * could not have seen the footer hand's 30-second rock. So: throw every
 * body in the pile and watch each for 25, asking only "did it stop". */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const WATCH = Number(process.env.WATCH_MS || 25000);
const PAGES = (process.env.PAGES || "/cultural-olympiad-poster,/valley-strong-credit-union,/socal-earth").split(",");
const PILE = `document.querySelector("section > div.absolute.inset-x-0.top-0")`;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const path of PAGES) {
  const ctx = await b.newContext({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(14000);
  const n = await p.evaluate(`${PILE}.children.length`);
  console.log(`\n### ${path}  (${n} bodies)`);
  let worst = 0, stuck = 0;
  for (let i = 0; i < n; i++) {
    const at = await p.evaluate((k) => { const e = document.querySelector("section > div.absolute.inset-x-0.top-0").children[k];
      const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; }, i);
    if (at.y < 20 || at.y > 880) { console.log(`  body ${i}: off screen, skipped`); continue; }
    await p.mouse.move(at.x, at.y); await p.mouse.down();
    for (let j = 1; j <= 6; j++) { await p.mouse.move(at.x + j*36, at.y - j*22); await p.waitForTimeout(8); }
    await p.mouse.up();
    const tr = await p.evaluate(({ k, ms }) => new Promise((res) => {
      const e = document.querySelector("section > div.absolute.inset-x-0.top-0").children[k];
      const s = []; const t0 = performance.now();
      const tick = () => { const t = performance.now() - t0;
        const m = new DOMMatrixReadOnly(getComputedStyle(e).transform);
        s.push([t, m.e, m.f, Math.atan2(m.b, m.a) * 180 / Math.PI]);
        if (t < ms) requestAnimationFrame(tick); else res(s); };
      requestAnimationFrame(tick); }), { k: i, ms: WATCH });
    let last = 0, tail = 0;
    for (let j = 1; j < tr.length; j++) {
      const dp = Math.hypot(tr[j][1]-tr[j-1][1], tr[j][2]-tr[j-1][2]);
      let dr = Math.abs(tr[j][3]-tr[j-1][3]); if (dr > 180) dr = 360 - dr;
      if (dp > 0.25 || dr > 0.15) { last = tr[j][0]; if (tr[j][0] > WATCH - 8000) tail++; }
    }
    worst = Math.max(worst, last);
    if (tail) stuck++;
    console.log(`  body ${String(i).padStart(2)}  still @${String(Math.round(last)).padStart(5)}ms${tail ? `   <- STILL MOVING in the last 8s (${tail} frames)` : ""}`);
    await p.waitForTimeout(300);
  }
  console.log(`  worst ${worst}ms,  never-stopped ${stuck}/${n}`);
  await ctx.close();
}
await b.close();
