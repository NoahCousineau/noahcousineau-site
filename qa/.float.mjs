/* DOES THE MARK EVER LEAVE THE RULE, ON ANY FRAME OF ITS SEQUENCE?
   2026-11-29, Noah: "icons are still floating at times ... make sure icons
   never appear floating during an animation sequence."
   Everything measured so far looked at the OPENING frame only. This holds
   for each frame of the loop in turn and measures the painted ink's lowest
   pixel against the rule, through the element's own accumulated transform,
   so a tilted body is measured where its ink actually lands. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PAGES = (process.env.PAGES ||
  "socal-earth:socal-earth,corita-art-center:cac,cultural-olympiad-poster:olympics," +
  "more-work:ampersand,valley-strong-credit-union:valley-strong," +
  "sprouts-farmers-market:sprouts").split(",");
const SECS = Number(process.env.SECS || 30);

const browser = await chromium.launch({ executablePath: EXE });
for (const pair of PAGES) {
  const [slug, dir] = pair.split(":");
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

  /* MEASURE AFTER IT HAS LANDED. A mark on its opening frame halfway down
     the arena is not floating, it is falling. */
  await page.waitForFunction(() => {
    const a = document.querySelector("section > div.absolute.inset-x-0.top-0");
    if (!a) return false;
    const sig = [...a.children].map((c) => getComputedStyle(c).transform).join("|");
    const p = window.__s; window.__s = sig; return p === sig && sig.includes("matrix");
  }, null, { timeout: 45000, polling: 400 });
  await page.waitForTimeout(1500); // ...and after the tuck, which follows it.

  const seen = await page.evaluate(async ({ dir, secs, trace }) => {
    const arena = document.querySelector("section > div.absolute.inset-x-0.top-0");
    const ar = arena.getBoundingClientRect();
    const bar = document.querySelector(".proj-bar-symbol");
    const mine = () => [...document.querySelectorAll("img")].filter(
      (i) => (!bar || !bar.contains(i)) &&
        decodeURIComponent(i.src).includes(`project-animations/${dir}/`));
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
    /* The lowest painted pixel of EVERY frame currently on show — a drawn
       mark stacks its frames, so the one being added is not the only one
       that counts. */
    const lowest = () => {
      const on = mine().filter((i) => getComputedStyle(i).opacity === "1" && i.naturalWidth);
      if (!on.length) return null;
      let bot = -Infinity;
      for (const img of on) {
        const map = mapOf(img);
        if (!map) continue;
        const sc = 0.4;
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(ar.width * sc));
        c.height = Math.max(1, Math.round((ar.height + 120) * sc));
        const g = c.getContext("2d", { willReadFrequently: true });
        g.scale(sc, sc);
        g.transform(map.M.a, map.M.b, map.M.c, map.M.d, map.M.e, map.M.f);
        try { g.drawImage(img, 0, 0, map.ow, map.oh); } catch { continue; }
        const d2 = g.getImageData(0, 0, c.width, c.height).data;
        for (let y = c.height - 1; y >= 0; y--) {
          let hit = false;
          for (let x = 0; x < c.width; x++) if (d2[(y * c.width + x) * 4 + 3] > 24) { hit = true; break; }
          if (hit) { const vy = (y + 1) / sc; if (vy > bot) bot = vy; break; }
        }
      }
      if (bot === -Infinity) return null;
      return { above: Math.round(ar.height - bot) };
    };
    const out = {};
    const t0 = performance.now();
    while (performance.now() - t0 < secs * 1000) {
      const on = mine().filter((i) => getComputedStyle(i).opacity === "1");
      const key = on.length
        ? decodeURIComponent(on[on.length - 1].src).split("/").pop().split("&")[0]
        : "none";
      const L = lowest();
      if (L && trace) (out.__trace || (out.__trace = [])).push(
        `${Math.round(performance.now() - t0)} ${key} ${L.above}`);
      if (L) {
        const p = out[key] || (out[key] = { n: 0, min: 1e9, max: -1e9 });
        p.n++;
        if (L.above < p.min) p.min = L.above;
        if (L.above > p.max) p.max = L.above;
      }
      await new Promise((r) => setTimeout(r, 70));
    }
    return out;
  }, { dir, secs: SECS, trace: !!process.env.TRACE });

  if (seen.__trace) {
    console.log(`--- ${slug} trace (ms frame above-rule)`);
    for (const line of seen.__trace) console.log(`    ${line}`);
    delete seen.__trace;
  }
  const rows = Object.entries(seen).sort((a, b) => a[0].localeCompare(b[0]));
  const worst = Math.max(0, ...rows.map(([, v]) => v.max));
  console.log(`${slug}  worst ${worst}px above the rule`);
  for (const [k, v] of rows) {
    const flag = v.max > 6 ? "  <-- FLOATS" : "";
    console.log(`    ${k.padEnd(10)} n=${String(v.n).padStart(3)}  above-rule ${String(v.min).padStart(4)}..${String(v.max).padStart(4)}px${flag}`);
  }
  await ctx.close();
}
await browser.close();
