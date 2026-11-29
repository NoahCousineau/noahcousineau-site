/* How far above the rule does each mark come to rest at its opening frame?
   Calibration for the "on the rule" check in qa/project-objects.mjs. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LOADS = Number(process.env.LOADS || 4);
const PAGES = (process.env.SLUGS || "sprouts-farmers-market,corita-art-center,socal-earth,cultural-olympiad-poster,valley-strong-credit-union,more-work").split(",");
const browser = await chromium.launch({ executablePath: EXE });
for (const slug of PAGES) {
  const vals = [];
  for (let k = 0; k < LOADS; k++) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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
    const v = await page.evaluate(() => {
      const bar = document.querySelector(".proj-bar-symbol");
      const imgs = [...document.querySelectorAll('img[src*="project-animations"]')].filter((x) => !bar || !bar.contains(x));
      const arenaEl = document.querySelector("section > div.absolute.inset-x-0.top-0");
      const arena = arenaEl.getBoundingClientRect();
      const shown = imgs.find((i) => getComputedStyle(i).opacity === "1") || imgs[0];
      const host = shown.parentElement;
      const ow = shown.offsetWidth, oh = shown.offsetHeight;
      const probe = (x, y) => {
        const d = document.createElement("div");
        d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;`;
        host.appendChild(d); const r = d.getBoundingClientRect(); host.removeChild(d);
        return { x: r.left - arena.left, y: r.top - arena.top };
      };
      const o = probe(shown.offsetLeft, shown.offsetTop);
      const ux = probe(shown.offsetLeft + ow, shown.offsetTop);
      const uy = probe(shown.offsetLeft, shown.offsetTop + oh);
      let M = new DOMMatrix([(ux.x-o.x)/ow,(ux.y-o.y)/ow,(uy.x-o.x)/oh,(uy.y-o.y)/oh,o.x,o.y]);
      const cs = getComputedStyle(shown);
      if (cs.transform && cs.transform !== "none") {
        const g = cs.transformOrigin.split(" ").map(parseFloat);
        M = M.translate(g[0]||0, g[1]||0).multiply(new DOMMatrix(cs.transform)).translate(-(g[0]||0), -(g[1]||0));
      }
      const sc = Math.min(1, 500 / arena.width);
      const c = document.createElement("canvas");
      c.width = Math.round(arena.width*sc); c.height = Math.round(arena.height*sc);
      const g2 = c.getContext("2d", { willReadFrequently: true });
      g2.scale(sc, sc); g2.transform(M.a, M.b, M.c, M.d, M.e, M.f);
      g2.drawImage(shown, 0, 0, ow, oh);
      const d = g2.getImageData(0, 0, c.width, c.height).data;
      let bottom = -1;
      for (let y = c.height - 1; y >= 0 && bottom < 0; y--)
        for (let x = 0; x < c.width; x++) if (d[(y*c.width+x)*4+3] > 24) { bottom = y; break; }
      return { arenaH: Math.round(arena.height), above: Math.round(arena.height - bottom / sc) };
    });
    vals.push(v);
    await ctx.close();
  }
  const a = vals.map((v) => v.above);
  console.log(`${slug.padEnd(27)} arenaH ${vals[0].arenaH}  above rule: ${a.join(", ")}   max ${Math.max(...a)}`);
}
await browser.close();
