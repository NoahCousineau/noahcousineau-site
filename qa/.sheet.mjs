/* CONTACT SHEET: the same page, N times, each shot the moment the mark is
   at its smallest and everything has stopped. Medians hid what Noah was
   actually seeing — the gap beside a mark varies load to load, and he was
   looking at the unlucky end of it. A column of loads shows the spread. */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const slug = process.env.SLUG || "cultural-olympiad-poster";
const dir = process.env.DIR || slug;
const LOADS = Number(process.env.LOADS || 6);
const OUT = process.env.OUT || "/tmp/sheet";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE });
for (let k = 0; k < LOADS; k++) {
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
  }, null, { timeout: 45000, polling: 300 });
  /* ...and catch it on its opening frame, which is the one being complained
     about. The loop comes back round to it, so this is a wait, not a race. */
  await page.waitForFunction(({ dir }) => {
    const bar = document.querySelector(".proj-bar-symbol");
    const mine = [...document.querySelectorAll("img")].filter(
      (i) => (!bar || !bar.contains(i)) &&
        decodeURIComponent(i.src).includes(`project-animations/${dir}/`));
    const shown = mine.find((i) => getComputedStyle(i).opacity === "1");
    return !!shown && /\/1\.webp/.test(decodeURIComponent(shown.src));
  }, { dir }, { timeout: 40000, polling: 60 }).catch(() => {});
  /* ...and say in numbers what the shot shows: where the mark's INK sits
     against the rule, and how much daylight there is to the nearest ink
     either side. Painted through each element's own accumulated transform,
     so a tilted body is measured where its ink lands. */
  const ink = await page.evaluate(async ({ dir }) => {
    const arena = document.querySelector("section > div.absolute.inset-x-0.top-0");
    const ar = arena.getBoundingClientRect();
    const kids = [...arena.children];
    const bar = document.querySelector(".proj-bar-symbol");
    const heroImg = [...document.querySelectorAll("img")].find(
      (i) => (!bar || !bar.contains(i)) &&
        decodeURIComponent(i.src).includes(`project-animations/${dir}/`) &&
        getComputedStyle(i).opacity === "1");
    const heroKid = kids.find((k) => k.contains(heroImg));
    const mapOf = (el) => {
      const host = el.parentElement;
      const ow = el.offsetWidth, oh = el.offsetHeight;
      if (!ow || !oh) return null;
      const probe = (x, y) => {
        const d = document.createElement("div");
        d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;`;
        host.appendChild(d);
        const r = d.getBoundingClientRect();
        host.removeChild(d);
        return { x: r.left - ar.left, y: r.top - ar.top };
      };
      const o = probe(el.offsetLeft, el.offsetTop);
      const ux = probe(el.offsetLeft + ow, el.offsetTop);
      const uy = probe(el.offsetLeft, el.offsetTop + oh);
      let M = new DOMMatrix([
        (ux.x - o.x) / ow, (ux.y - o.y) / ow,
        (uy.x - o.x) / oh, (uy.y - o.y) / oh, o.x, o.y,
      ]);
      const cs = getComputedStyle(el);
      if (cs.transform && cs.transform !== "none") {
        const g = cs.transformOrigin.split(" ").map(parseFloat);
        M = M.translate(g[0] || 0, g[1] || 0)
          .multiply(new DOMMatrix(cs.transform))
          .translate(-(g[0] || 0), -(g[1] || 0));
      }
      return { M, ow, oh };
    };
    const boxOf = (kid) => {
      const imgs = [...kid.querySelectorAll("img")].filter(
        (i) => getComputedStyle(i).opacity === "1" && i.naturalWidth);
      let lo = Infinity, hi = -Infinity, bot = -Infinity;
      for (const img of imgs) {
        const map = mapOf(img);
        if (!map) continue;
        const sc = 0.35;
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(ar.width * sc));
        c.height = Math.max(1, Math.round((ar.height + 60) * sc));
        const g = c.getContext("2d", { willReadFrequently: true });
        g.scale(sc, sc);
        g.transform(map.M.a, map.M.b, map.M.c, map.M.d, map.M.e, map.M.f);
        try { g.drawImage(img, 0, 0, map.ow, map.oh); } catch { continue; }
        const d2 = g.getImageData(0, 0, c.width, c.height).data;
        for (let x = 0; x < c.width; x++) {
          for (let y = 0; y < c.height; y++) {
            if (d2[(y * c.width + x) * 4 + 3] > 24) {
              const vx = x / sc, vy = y / sc;
              if (vx < lo) lo = vx;
              if (vx > hi) hi = vx;
              if (vy > bot) bot = vy;
            }
          }
        }
      }
      return lo === Infinity ? null : { lo, hi, bot };
    };
    const out = [];
    for (const k of kids) {
      const b = boxOf(k);
      if (b) out.push({ ...b, hero: k === heroKid });
    }
    out.sort((a, b) => a.lo - b.lo);
    const i = out.findIndex((o) => o.hero);
    if (i < 0) return null;
    return {
      width: Math.round(out[i].hi - out[i].lo),
      aboveRule: Math.round(ar.height - out[i].bot),
      gapL: i > 0 ? Math.round(out[i].lo - out[i - 1].hi) : null,
      gapR: i < out.length - 1 ? Math.round(out[i + 1].lo - out[i].hi) : null,
    };
  }, { dir });
  if (ink) console.log(`  load ${k}: mark ${ink.width}px wide, ${ink.aboveRule}px above the rule, gapL ${ink.gapL}, gapR ${ink.gapR}`);

  const geo = await page.evaluate(() => {
    const a = document.querySelector("section > div.absolute.inset-x-0.top-0");
    const r = a.getBoundingClientRect();
    return { top: r.top + window.scrollY, h: r.height };
  });
  await page.screenshot({
    path: `${OUT}/load-${String(k).padStart(2, "0")}.png`,
    fullPage: true,
    clip: { x: 760, y: geo.top + geo.h - 230, width: 680, height: 240 },
  });
  await ctx.close();
}
await browser.close();
console.log(`${LOADS} shots in ${OUT}`);
