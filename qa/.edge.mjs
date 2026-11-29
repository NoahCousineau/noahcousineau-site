/* Does the finished mark stay inside the header, or is it cut off by the
   edge? Reports the mark's painted ink against the arena, per load. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const W = Number(process.env.VW || 390);
const LOADS = Number(process.env.LOADS || 5);
const slug = process.env.SLUG || "socal-earth";
const dir = process.env.DIR || slug;
const browser = await chromium.launch({ executablePath: EXE });
const rows = [];
for (let k = 0; k < LOADS; k++) {
  const ctx = await browser.newContext({ viewport: { width: W, height: 844 }, isMobile: W < 500, hasTouch: W < 500 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => {
    const o = [...document.querySelectorAll("div")].filter((d) => {
      const c = getComputedStyle(d); return c.position === "fixed" && +c.zIndex >= 9999; });
    return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
  }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => {
    const a = document.querySelector("section > div.absolute.inset-x-0.top-0");
    if (!a) return false;
    const sig = [...a.children].map((c) => getComputedStyle(c).transform).join("|");
    const p = window.__s; window.__s = sig; return p === sig && sig.includes("matrix");
  }, null, { timeout: 45000, polling: 400 });
  const r = await page.evaluate(async ({ dir }) => {
    const n = (e) => Number(decodeURIComponent(e.src).match(/\/(\d+)\.webp/)?.[1] ?? 0);
    const imgs = [...document.querySelectorAll("img")]
      .filter((i) => decodeURIComponent(i.src).includes(`project-animations/${dir}/`));
    const last = Math.max(...imgs.map(n));
    const hero = imgs.filter((i) => n(i) === last)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    const arena = document.querySelector("section > div.absolute.inset-x-0.top-0").getBoundingClientRect();
    /* THE WHOLE CHAIN, measured. `getComputedStyle(img).transform` is only
       the <img>'s own; the physics writes translate+rotate to an ancestor.
       getBoxQuads is not in this Chrome, so three zero-size probes inside
       the picture's container give the accumulated affine exactly. */
    const mapOf = (el, ox, oy) => {
      const host = el.parentElement;
      const ow = el.offsetWidth, oh = el.offsetHeight;
      if (!ow || !oh) return null;
      const probe = (x, y) => {
        const d = document.createElement("div");
        d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;`;
        host.appendChild(d);
        const r = d.getBoundingClientRect();
        host.removeChild(d);
        return { x: r.left - ox, y: r.top - oy };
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
    /* Read the alpha back so this is the INK, not the padded box. The
       canvas is WIDER than the arena on purpose: ink that has run off the
       side is the thing being measured, and a canvas the size of the arena
       would clip it away and report a clean edge. */
    const map = mapOf(hero, arena.left, arena.top);
    const PAD = 400;
    const sc = Math.min(1, 500 / (arena.width + 2 * PAD));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((arena.width + 2 * PAD) * sc));
    c.height = Math.max(1, Math.round(arena.height * sc));
    const g = c.getContext("2d", { willReadFrequently: true });
    g.scale(sc, sc);
    g.translate(PAD, 0);
    g.transform(map.M.a, map.M.b, map.M.c, map.M.d, map.M.e, map.M.f);
    g.drawImage(hero, 0, 0, map.ow, map.oh);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let lo = Infinity, hi = -Infinity;
    for (let x = 0; x < c.width; x++) {
      for (let y = 0; y < c.height; y++) {
        if (d[(y * c.width + x) * 4 + 3] > 24) { if (x < lo) lo = x; if (x > hi) hi = x; break; }
      }
    }
    const inkLeft = lo / sc - PAD;
    const inkRight = hi / sc - PAD;
    return { arenaW: Math.round(arena.width), inkLeft: Math.round(inkLeft),
             inkRight: Math.round(inkRight) };
  }, { dir });
  rows.push(r);
  await ctx.close();
}
await browser.close();
for (const r of rows)
  console.log(`arena ${r.arenaW}  ink ${r.inkLeft}..${r.inkRight}  overLeft ${Math.max(0, -r.inkLeft)}  overRight ${Math.max(0, r.inkRight - r.arenaW)}`);
const worst = Math.max(...rows.map((r) => Math.max(Math.max(0, -r.inkLeft), Math.max(0, r.inkRight - r.arenaW))));
console.log(`WORST overflow: ${worst}px`);
