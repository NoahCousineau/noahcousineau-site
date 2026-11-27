/*
 * Watch the header's shapes fall and settle, from before the page's own
 * scripts run — the only way to see the whole drop, since anything injected
 * afterwards arrives with the pile already on the floor.
 *
 * Reports, per body: when it first moved, when it last moved, and — the
 * number that matters — how much it moved AFTER it had first gone still for
 * a beat. That residual is what reads as jitter.
 *
 * Usage: QA_BASE=http://localhost:3200 node qa/.settlejitter.mjs [slug]
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3200";
const CHROME =
  process.env.QA_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SLUGS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["sprouts-farmers-market", "corita-art-center", "cultural-olympiad-poster", "valley-strong-credit-union"];
const WATCH_MS = Number(process.env.WATCH_MS || 30000);

const RECORDER = () => {
  const log = [];
  window.__settle = log;
  const tick = () => {
    const bodies = [...document.querySelectorAll(".cursor-grab")];
    if (bodies.length) {
      const t = Math.round(performance.now());
      bodies.forEach((b, i) => {
        const m = new DOMMatrixReadOnly(getComputedStyle(b).transform);
        (log[i] ??= []).push([t, m.e, m.f, Math.atan2(m.b, m.a) * (180 / Math.PI)]);
      });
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
  await page.waitForTimeout(WATCH_MS);
  const tracks = await page.evaluate(() => window.__settle ?? []);

  console.log(`\n### ${slug}  (${tracks.length} bodies)`);
  let worst = 0;
  tracks.forEach((tr, i) => {
    if (!tr || tr.length < 10) return;
    const step = (k) =>
      Math.hypot(tr[k][1] - tr[k - 1][1], tr[k][2] - tr[k - 1][2]) + Math.abs(tr[k][3] - tr[k - 1][3]);
    let firstMove = null, lastMove = null;
    for (let k = 1; k < tr.length; k++) {
      if (step(k) > 0.08) {
        if (firstMove === null) firstMove = tr[k][0];
        lastMove = tr[k][0];
      }
    }
    if (firstMove === null) {
      console.log(`  body ${String(i).padStart(2)}  never moved`);
      return;
    }
    /* The first moment AFTER it started falling that it held still for
       400ms. Anything past that is the pile twitching rather than settling.
       The "after it started" is load-bearing: every body sits motionless on
       the launch pad until its staggered release, so without it the quiet
       point is found at t=0 and the whole drop is counted as jitter. */
    let quietAt = null;
    for (let k = 1; k < tr.length; k++) {
      if (tr[k][0] <= firstMove) continue;
      if (step(k) > 0.08) continue;
      const t = tr[k][0];
      let held = true;
      for (let j = k; j < tr.length && tr[j][0] - t < 400; j++) if (step(j) > 0.08) { held = false; break; }
      if (held) { quietAt = t; break; }
    }
    let after = 0, afterFrames = 0;
    let fromIdx = null, toIdx = null;
    if (quietAt !== null)
      for (let k = 1; k < tr.length; k++)
        if (tr[k][0] > quietAt + 400) {
          const d = step(k);
          if (d > 0.08) {
            after += d;
            afterFrames++;
            if (fromIdx === null) fromIdx = k - 1;
            toIdx = k;
          }
        }
    /* PATH vs NET tells jitter from sliding. A body that vibrates travels a
       long path and ends up where it started; a body that creeps travels
       about as far as it moves. */
    let net = 0;
    if (fromIdx !== null)
      net =
        Math.hypot(tr[toIdx][1] - tr[fromIdx][1], tr[toIdx][2] - tr[fromIdx][2]) +
        Math.abs(tr[toIdx][3] - tr[fromIdx][3]);
    const kind = afterFrames === 0 ? "" : net > after * 0.6 ? "  <- SLIDE" : "  <- VIBRATION";
    worst = Math.max(worst, after);
    console.log(
      `  body ${String(i).padStart(2)}  moves ${String(firstMove).padStart(5)}..${String(lastMove).padStart(5)}ms` +
        `  quiet@${quietAt ?? "never"}  path ${after.toFixed(1)} net ${net.toFixed(1)} over ${afterFrames}f${kind}`
    );
  });
  console.log(`  worst residual: ${worst.toFixed(2)}`);
  await page.close();
}
await browser.close();
