/* The shape of the footer hand's tail: is the rock decaying, and about what
 * angle? Samples rotation every frame for 40s after one throw. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const SLUG = process.env.SLUG || "/sprouts-farmers-market";
const FIND = `[...document.querySelectorAll("a")].find(a => a.style.cursor === "grab" && /pointing-hand/.test(a.querySelector("img")?.src || ""))`;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto(BASE + SLUG, { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
for (let i = 0; i < 26; i++) { await p.mouse.wheel(0, 1400); await p.waitForTimeout(100); }
await p.waitForTimeout(3500);
const at = await p.evaluate((f) => { const el = eval(f); const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; }, FIND);
await p.mouse.move(at.x, at.y); await p.mouse.down();
for (let j = 1; j <= 6; j++) { await p.mouse.move(at.x + j*30, at.y - j*34); await p.waitForTimeout(8); }
await p.mouse.up();
const tr = await p.evaluate(({ f, ms }) => new Promise((res) => {
  const el = eval(f); const s = []; const t0 = performance.now();
  const tick = () => { const t = performance.now() - t0;
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    s.push([t, m.e, m.f, Math.atan2(m.b, m.a) * 180 / Math.PI]);
    if (t < ms) requestAnimationFrame(tick); else res(s); };
  requestAnimationFrame(tick); }), { f: FIND, ms: 40000 });
/* Per 2s bucket: angle range, number of turning points, mean |step|. */
console.log("  window      angle min..max    swing   reversals   mean|step|");
for (let w = 0; w < 40000; w += 2000) {
  const seg = tr.filter((r) => r[0] >= w && r[0] < w + 2000);
  if (seg.length < 4) continue;
  const a = seg.map((r) => r[3]);
  let rev = 0, sum = 0, prev = 0;
  for (let i = 1; i < a.length; i++) {
    let d = a[i] - a[i-1]; if (d > 180) d -= 360; if (d < -180) d += 360;
    sum += Math.abs(d);
    if (d !== 0) { if (prev !== 0 && Math.sign(d) !== Math.sign(prev)) rev++; prev = d; }
  }
  console.log(`  ${String(w/1000).padStart(2)}-${String(w/1000+2).padEnd(2)}s   ${Math.min(...a).toFixed(2).padStart(8)}..${Math.max(...a).toFixed(2).padStart(7)}  ${(Math.max(...a)-Math.min(...a)).toFixed(3).padStart(7)}   ${String(rev).padStart(5)}      ${(sum/a.length).toFixed(4)}`);
}
await b.close();
