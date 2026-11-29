/* WATCH ONE MARK THROUGH A WHOLE LOOP.
   2026-11-29, Noah: "there's still strange floating and ... strange move[ment]".
   Neither word is a number, so this records what there is to see: every
   frame change, where the mark's INK actually is (gap to the rule, left and
   right edges in arena coords), and how far every other object moved since
   the last sample. A mark that hops as it grows, or a pile that shuffles
   when it does, shows up as a non-zero jump in a column. Shots are saved at
   each frame change so the trace can be checked against a picture. */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const slug = process.env.SLUG || "cultural-olympiad-poster";
const dir = process.env.DIR || slug;
const SECS = Number(process.env.SECS || 26);
const OUT = process.env.OUT || "/tmp/watch";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction(() => {
  const o = [...document.querySelectorAll("div")].filter((d) => {
    const c = getComputedStyle(d);
    return c.position === "fixed" && +c.zIndex >= 9999;
  });
  return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
}, null, { timeout: 60000 }).catch(() => {});

await page.waitForFunction(() => {
  const a = document.querySelector("section > div.absolute.inset-x-0.top-0");
  if (!a) return false;
  const sig = [...a.children].map((c) => getComputedStyle(c).transform).join("|");
  const p = window.__s; window.__s = sig; return p === sig && sig.includes("matrix");
}, null, { timeout: 45000, polling: 400 });

/* Ink box of every frame of the mark, in that frame's own natural px. Done
   once: the artwork does not change, only which frame is on show. */
await page.evaluate(async ({ dir }) => {
  const srcs = [...new Set([...document.querySelectorAll("img")]
    .map((i) => i.src)
    .filter((s) => decodeURIComponent(s).includes(`project-animations/${dir}/`)))];
  window.__dir = dir;
  window.__ink = {};
  for (const src of srcs) {
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => {});
    const W = 200, H = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * W));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    let l = W, r = -1, t = H, b = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 40) {
        if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
      }
    }
    /* As fractions of the box, which is what the transform works in. */
    window.__ink[src] = r < 0 ? null : { l: l / W, r: (r + 1) / W, t: t / H, b: (b + 1) / H };
  }
  return Object.keys(window.__ink).length;
}, { dir });

const sample = () => page.evaluate(() => {
  const arenaEl = document.querySelector("section > div.absolute.inset-x-0.top-0");
  const ar = arenaEl.getBoundingClientRect();
  const kids = [...arenaEl.children];
  const bar = document.querySelector(".proj-bar-symbol");
  const mine = [...arenaEl.querySelectorAll("img")].filter(
    (i) => (!bar || !bar.contains(i)) &&
      decodeURIComponent(i.src).includes(`project-animations/${window.__dir}/`));
  if (!mine.length) return { t: Math.round(performance.now()), frame: "(none)", box: null,
    arenaH: ar.height, arenaW: ar.width, others: [], heroKid: -1 };
  const shown = mine.find((i) => getComputedStyle(i).opacity === "1") || mine[0];
  const host = shown.parentElement;
  const ow = shown.offsetWidth, oh = shown.offsetHeight;
  const probe = (x, y) => {
    const d = document.createElement("div");
    d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;`;
    host.appendChild(d);
    const r = d.getBoundingClientRect();
    host.removeChild(d);
    return { x: r.left - ar.left, y: r.top - ar.top };
  };
  const o = probe(shown.offsetLeft, shown.offsetTop);
  const ux = probe(shown.offsetLeft + ow, shown.offsetTop);
  const uy = probe(shown.offsetLeft, shown.offsetTop + oh);
  let M = new DOMMatrix([
    (ux.x - o.x) / ow, (ux.y - o.y) / ow,
    (uy.x - o.x) / oh, (uy.y - o.y) / oh, o.x, o.y,
  ]);
  const cs = getComputedStyle(shown);
  if (cs.transform && cs.transform !== "none") {
    const g = cs.transformOrigin.split(" ").map(parseFloat);
    M = M.translate(g[0] || 0, g[1] || 0)
      .multiply(new DOMMatrix(cs.transform))
      .translate(-(g[0] || 0), -(g[1] || 0));
  }
  const ink = window.__ink[shown.src];
  let box = null;
  if (ink) {
    const pts = [[ink.l, ink.t], [ink.r, ink.t], [ink.l, ink.b], [ink.r, ink.b]]
      .map(([fx, fy]) => M.transformPoint(new DOMPoint(fx * ow, fy * oh)));
    box = {
      l: Math.min(...pts.map((p) => p.x)), r: Math.max(...pts.map((p) => p.x)),
      t: Math.min(...pts.map((p) => p.y)), b: Math.max(...pts.map((p) => p.y)),
    };
  }
  const rot = Math.round(Math.atan2(M.b, M.a) * 180 / Math.PI * 10) / 10;
  return {
    t: Math.round(performance.now()),
    frame: decodeURIComponent(shown.src).split("/").pop(),
    box, rot,
    arenaTop: ar.top + window.scrollY,
    arenaH: ar.height, arenaW: ar.width,
    others: kids.map((k) => {
      const m = new DOMMatrix(getComputedStyle(k).transform);
      return [Math.round(m.e * 10) / 10, Math.round(m.f * 10) / 10];
    }),
    heroKid: kids.findIndex((k) => k.contains(shown)),
  };
});

const rows = [];
let lastFrame = null, shot = 0;
const t0 = Date.now();
while (Date.now() - t0 < SECS * 1000) {
  const s = await sample();
  const prev = rows[rows.length - 1];
  let moved = 0, movedWho = -1;
  if (prev && prev.others.length === s.others.length) {
    s.others.forEach((p, i) => {
      if (i === s.heroKid) return;
      const d = Math.hypot(p[0] - prev.others[i][0], p[1] - prev.others[i][1]);
      if (d > moved) { moved = d; movedWho = i; }
    });
  }
  s.moved = Math.round(moved * 10) / 10;
  s.movedWho = movedWho;
  rows.push(s);
  if (s.frame !== lastFrame) {
    lastFrame = s.frame;
    await page.screenshot({
      path: `${OUT}/${slug}-${String(shot++).padStart(2, "0")}-${s.frame}.png`,
      fullPage: true,
      clip: { x: 0, y: Math.max(0, s.arenaTop - 10), width: 1440, height: s.arenaH + 30 },
    });
  }
  await page.waitForTimeout(90);
}
await browser.close();

console.log(`${slug}: arena ${Math.round(rows[0].arenaW)}x${Math.round(rows[0].arenaH)}`);
console.log("    t   frame            inkL  inkR  inkW  above-rule   rot  pileJump");
let prevBox = null, prevFrame = null;
for (const r of rows) {
  const changed = r.frame !== prevFrame;
  const jump = prevBox && r.box
    ? Math.round(Math.hypot(r.box.l - prevBox.l, r.box.b - prevBox.b) * 10) / 10 : 0;
  if (changed || jump > 1.5 || r.moved > 1.5) {
    const b = r.box;
    console.log(
      `${String(r.t).padStart(6)}  ${(changed ? "* " : "  ") + r.frame.padEnd(24)}` +
      `${b ? Math.round(b.l).toString().padStart(5) : "    -"}` +
      `${b ? Math.round(b.r).toString().padStart(6) : "     -"}` +
      `${b ? Math.round(b.r - b.l).toString().padStart(6) : "     -"}` +
      `${b ? Math.round(r.arenaH - b.b).toString().padStart(12) : "           -"}` +
      `${String(r.rot).padStart(6)}` +
      `${r.moved.toString().padStart(10)}${r.moved > 1.5 ? ` (#${r.movedWho})` : ""}`);
  }
  prevFrame = r.frame;
  if (r.box) prevBox = r.box;
}
