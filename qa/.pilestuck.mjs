/* One body in the Valley Strong pile never stops after being thrown
 * (qa/.pilerest.mjs). Is it rocking on its own, or chattering against a
 * neighbour? Throw it, then watch EVERY body for 25s and report which ones
 * are still moving at the end, with path-vs-net for each. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const PATH = process.env.SLUG || "/valley-strong-credit-union";
const IDX = Number(process.env.IDX ?? 6);
const WATCH = Number(process.env.WATCH_MS || 25000);
const SEL = "section > div.absolute.inset-x-0.top-0";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto(BASE + PATH, { waitUntil: "domcontentloaded" });
await p.waitForTimeout(14000);
const at = await p.evaluate(({ s, k }) => { const e = document.querySelector(s).children[k];
  const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; }, { s: SEL, k: IDX });
console.log(`thrown: body ${IDX} from ${at.x},${at.y}`);
await p.mouse.move(at.x, at.y); await p.mouse.down();
for (let j = 1; j <= 6; j++) { await p.mouse.move(at.x + j*36, at.y - j*22); await p.waitForTimeout(8); }
await p.mouse.up();
const tracks = await p.evaluate(({ s, ms }) => new Promise((res) => {
  const kids = [...document.querySelector(s).children];
  const log = kids.map(() => []); const t0 = performance.now();
  const tick = () => { const t = performance.now() - t0;
    kids.forEach((e, i) => { const m = new DOMMatrixReadOnly(getComputedStyle(e).transform);
      log[i].push([t, m.e, m.f, Math.atan2(m.b, m.a) * 180 / Math.PI]); });
    if (t < ms) requestAnimationFrame(tick); else res(log); };
  requestAnimationFrame(tick); }), { s: SEL, ms: WATCH });
const TAIL = WATCH - 8000;
tracks.forEach((tr, i) => {
  let path = 0, turn = 0, n = 0, from = null, to = null;
  for (let j = 1; j < tr.length; j++) {
    if (tr[j][0] <= TAIL) continue;
    const dp = Math.hypot(tr[j][1]-tr[j-1][1], tr[j][2]-tr[j-1][2]);
    let dr = Math.abs(tr[j][3]-tr[j-1][3]); if (dr > 180) dr = 360 - dr;
    if (dp > 0.25 || dr > 0.15) { path += dp; turn += dr; n++; if (from === null) from = j-1; to = j; }
  }
  if (!n) return;
  const netP = Math.hypot(tr[to][1]-tr[from][1], tr[to][2]-tr[from][2]);
  let netR = Math.abs(tr[to][3]-tr[from][3]); if (netR > 180) netR = 360 - netR;
  const a = tr.filter(r => r[0] > TAIL).map(r => r[3]);
  console.log(`  body ${String(i).padStart(2)}${i === IDX ? " (thrown)" : "        "}  ${n} moving frames in the last 8s` +
    `  move path ${path.toFixed(1)}px net ${netP.toFixed(1)}px   turn path ${turn.toFixed(1)}deg net ${netR.toFixed(2)}deg` +
    `   angle ${Math.min(...a).toFixed(2)}..${Math.max(...a).toFixed(2)}`);
});
await b.close();
