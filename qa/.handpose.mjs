/* Where does the footer hand END UP, and how long does it take to get
 * there? Ten throws from varied angles. Guards two things at once: that
 * every throw comes to rest (Noah, 2026-11-27) and that none of them comes
 * to rest standing on its wrist, which is what the topple exists to
 * prevent (Noah, 2026-10-19: "sometimes it will get stuck upright which
 * feels unrealistic") — the settle watchdog must not buy the first by
 * giving up the second. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const SLUG = process.env.SLUG || "/sprouts-farmers-market";
const N = Number(process.env.N || 10);
const SETTLE_MS = Number(process.env.SETTLE_MS || 15000);
const FIND = `[...document.querySelectorAll("a")].find(a => a.style.cursor === "grab" && /pointing-hand/.test(a.querySelector("img")?.src || ""))`;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto(BASE + SLUG, { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
for (let i = 0; i < 26; i++) { await p.mouse.wheel(0, 1400); await p.waitForTimeout(100); }
await p.waitForTimeout(3500);

const norm = (a) => { let x = ((a % 360) + 360) % 360; if (x > 180) x -= 360; return x; };
const rows = [];
for (let k = 0; k < N; k++) {
  const ang = (k / N) * Math.PI * 2;
  const dx = Math.round(Math.cos(ang) * 44), dy = Math.round(Math.sin(ang) * 44);
  /* PRESS A POINT THAT IS ACTUALLY THE HAND. Its box is the unrotated
     layout box of a long thin shape, so after a throw the box centre can
     sit off the artwork, off screen, or under the label beside it — and a
     press that misses reads in the data as a throw that came to rest
     instantly, which is the opposite of the truth. So: hunt the hand's own
     hit area, and say so when there isn't one. */
  const at = await p.evaluate((f) => {
    const el = eval(f);
    const r = el.getBoundingClientRect();
    const cands = [[0.5, 0.5], [0.5, 0.35], [0.5, 0.65], [0.35, 0.5], [0.65, 0.5], [0.25, 0.5], [0.75, 0.5]];
    for (const [fx, fy] of cands) {
      const x = Math.round(r.left + r.width * fx);
      const y = Math.round(r.top + r.height * fy);
      if (x < 2 || y < 2 || x > innerWidth - 2 || y > innerHeight - 2) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit === el || el.contains(hit)) return { x, y, ok: true };
    }
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), ok: false };
  }, FIND);
  if (!at.ok) { console.log(`  throw ${String(k+1).padStart(2)}  SKIPPED: nothing of the hand is clickable at ${at.x},${at.y}`); continue; }
  await p.mouse.move(at.x, at.y); await p.mouse.down();
  for (let j = 1; j <= 6; j++) { await p.mouse.move(at.x + j*dx, at.y + j*dy); await p.waitForTimeout(8); }
  await p.mouse.up();
  const tr = await p.evaluate(({ f, ms }) => new Promise((res) => {
    const el = eval(f); const s = []; const t0 = performance.now();
    const tick = () => { const t = performance.now() - t0;
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      s.push([t, m.e, m.f, Math.atan2(m.b, m.a) * 180 / Math.PI]);
      if (t < ms) requestAnimationFrame(tick); else res(s); };
    requestAnimationFrame(tick); }), { f: FIND, ms: SETTLE_MS });
  let last = 0;
  for (let j = 1; j < tr.length; j++) {
    const dp = Math.hypot(tr[j][1]-tr[j-1][1], tr[j][2]-tr[j-1][2]);
    let dr = Math.abs(tr[j][3]-tr[j-1][3]); if (dr > 180) dr = 360 - dr;
    if (dp > 0.25 || dr > 0.15) last = tr[j][0];
  }
  const end = norm(tr[tr.length-1][3]);
  const upright = Math.abs(Math.abs(end) - 90) < 25;
  rows.push({ k, dx, dy, last: Math.round(last), end, upright, stopped: last < SETTLE_MS - 500 });
  console.log(`  throw ${String(k+1).padStart(2)}  flick (${String(dx).padStart(4)},${String(dy).padStart(4)})  rests at ${end.toFixed(1).padStart(7)}deg  still @${String(Math.round(last)).padStart(5)}ms` +
    `${rows[k].stopped ? "" : "   <- NEVER STOPPED"}${upright ? "   <- UPRIGHT" : ""}`);
  await p.waitForTimeout(400);
}
const stops = rows.filter(r => r.stopped).map(r => r.last).sort((a,b)=>a-b);
console.log(`\n  ${rows.length} throws landed, ${N - rows.length} skipped` +
  `   stopped ${stops.length}/${rows.length}   median ${stops[stops.length>>1]}ms  max ${stops[stops.length-1]}ms` +
  `   upright rests ${rows.filter(r=>r.upright).length}/${rows.length}`);
await b.close();
