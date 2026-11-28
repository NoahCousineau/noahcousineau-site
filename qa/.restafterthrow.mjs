/*
 * DOES A THROWN THING ACTUALLY STOP? (2026-11-27)
 *
 * Noah: "In general make sure things come to a rest after being thrown.
 * I'm currently looking at the live site and the hand in the footer is
 * jittering a bit after being thrown."
 *
 * qa/throw-settle.mjs asks how LONG the header pile takes to stop, over a
 * 7s window, and the footer hand is not in that pile at all. This throws
 * the three throwables that live outside the drop field — the footer hand,
 * the footer C mark, the about page's head — and then watches for half a
 * minute, which is long enough for "still going" to be unambiguous.
 *
 * Per throw it reports the last frame anything moved, and for the tail it
 * separates ROCKING from DRIFTING: a rock turns back and forth and ends up
 * where it started, so its summed |turn| is far larger than its net turn.
 *
 * Usage: QA_BASE=http://localhost:3200 node qa/.restafterthrow.mjs
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3200";
const CHROME =
  process.env.QA_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WATCH_MS = Number(process.env.WATCH_MS || 30000);
const THROWS = Number(process.env.THROWS || 3);

/* Each target: where it lives, how to reach it, and how to find it. */
const TARGETS = [
  {
    name: "footer hand",
    path: process.env.SLUG || "/sprouts-farmers-market",
    find: `[...document.querySelectorAll("a")].find(a => a.style.cursor === "grab" && /pointing-hand/.test(a.querySelector("img")?.src || ""))`,
  },
  {
    name: "footer C mark",
    path: "/",
    find: `[...document.querySelectorAll('a[aria-label="About me"]')].find(e => e.style.cursor === "grab")`,
  },
  {
    name: "about head",
    path: "/about",
    find: `[...document.querySelectorAll("div.absolute.select-none")].find(e => e.style.cursor === "grab" && e.querySelector("img"))`,
  },
];

const RECORD = ({ find, ms }) =>
  new Promise((res) => {
    const el = eval(find);
    if (!el) return res(null);
    const s = [];
    const t0 = performance.now();
    const tick = () => {
      const t = performance.now() - t0;
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      s.push([t, m.e, m.f, (Math.atan2(m.b, m.a) * 180) / Math.PI]);
      if (t < ms) requestAnimationFrame(tick);
      else res(s);
    };
    requestAnimationFrame(tick);
  });

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 1 });

for (const tgt of TARGETS) {
  const page = await ctx.newPage();
  await page.goto(BASE + tgt.path, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4000);
  // Down to the bottom, in steps, then let the curtain finish moving.
  for (let i = 0; i < 24; i++) {
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(4000);

  const measure = () =>
    page.evaluate((find) => {
      const el = eval(find);
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    }, tgt.find);

  let box = await measure();
  if (box && (box.y < 40 || box.y > 860)) {
    await page.waitForTimeout(1200);
    box = await measure();
  }

  if (!box) {
    console.log(`\n### ${tgt.name}: NOT FOUND on ${tgt.path}`);
    await page.close();
    continue;
  }
  console.log(`\n### ${tgt.name}  (${tgt.path}, ${box.w}x${box.h} at ${box.x},${box.y})`);

  for (let rep = 0; rep < THROWS; rep++) {
    const dirs = [[38, -20], [-40, -16], [30, -34]][rep % 3];
    // Where it is NOW, not where it started: a throw moves it.
    const at = (await measure()) || box;
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (let j = 1; j <= 6; j++) {
      await page.mouse.move(at.x + j * dirs[0], at.y + j * dirs[1]);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();

    const tr = await page.evaluate(RECORD, { find: tgt.find, ms: WATCH_MS });
    const EPS_P = 0.25; // a quarter pixel
    const EPS_R = 0.15; // a sixth of a degree
    let last = 0, frames = 0, turnPath = 0, movePath = 0;
    const TAIL = WATCH_MS - 10000;
    let tailTurnPath = 0, tailMovePath = 0, tailFrames = 0, tailFrom = null, tailTo = null;
    for (let j = 1; j < tr.length; j++) {
      const dp = Math.hypot(tr[j][1] - tr[j - 1][1], tr[j][2] - tr[j - 1][2]);
      let dr = Math.abs(tr[j][3] - tr[j - 1][3]);
      if (dr > 180) dr = 360 - dr;
      if (dp > EPS_P || dr > EPS_R) { last = tr[j][0]; frames++; movePath += dp; turnPath += dr; }
      if (tr[j][0] > TAIL && (dp > EPS_P || dr > EPS_R)) {
        tailMovePath += dp; tailTurnPath += dr; tailFrames++;
        if (tailFrom === null) tailFrom = j - 1;
        tailTo = j;
      }
    }
    let netTurn = 0, netMove = 0;
    if (tailFrom !== null) {
      netMove = Math.hypot(tr[tailTo][1] - tr[tailFrom][1], tr[tailTo][2] - tr[tailFrom][2]);
      netTurn = Math.abs(tr[tailTo][3] - tr[tailFrom][3]);
      if (netTurn > 180) netTurn = 360 - netTurn;
    }
    const verdict =
      tailFrames === 0
        ? "STOPS"
        : netTurn + netMove > (tailTurnPath + tailMovePath) * 0.5
          ? "STILL DRIFTING"
          : "STILL ROCKING";
    console.log(
      `  throw ${rep + 1}: last movement @${String(Math.round(last)).padStart(5)}ms of ${WATCH_MS}` +
        `  (${frames} moving frames)  ->  ${verdict}` +
        (tailFrames
          ? `\n            tail ${(TAIL / 1000).toFixed(0)}-${(WATCH_MS / 1000).toFixed(0)}s: ${tailFrames} frames, turn path ${tailTurnPath.toFixed(1)}deg net ${netTurn.toFixed(1)}deg, move path ${tailMovePath.toFixed(1)}px net ${netMove.toFixed(1)}px`
          : "")
    );
    await page.waitForTimeout(400);
  }
  await page.close();
}
await browser.close();
