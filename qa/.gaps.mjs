/* GAPS ALONG THE RULE: is the hole beside the small mark the mark's own
   reserved footprint, or is the whole pile simply that loose?
   For each load: the horizontal gap between every pair of objects that are
   neighbours along the rule, measured on INK, with the hero's gaps called
   out at its smallest frame and at its finished frame. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LOADS = Number(process.env.LOADS || 6);
const slug = process.env.SLUG || "socal-earth";
const dir = process.env.DIR || slug;

const browser = await chromium.launch({ executablePath: EXE });
const rows = [];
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
  }, null, { timeout: 45000, polling: 400 });
  await page.waitForTimeout(300);

  /* Paint each object's PAINTED PIXELS to an offscreen canvas column-wise:
     the honest way to ask "where is there ink along the rule", with no
     bounding-box or rotation guesswork. */
  const r = await page.evaluate(async ({ dir }) => {
    const arena = document.querySelector("section > div.absolute.inset-x-0.top-0");
    const kids = [...arena.children];
    const W = Math.round(arena.getBoundingClientRect().width);
    const ar = arena.getBoundingClientRect();

    /* Which child holds the hero mark? */
    const heroImg = [...document.querySelectorAll("img")].find((i) =>
      decodeURIComponent(i.src).includes(`project-animations/${dir}/`) &&
      i.getBoundingClientRect().width > 60);
    const heroKid = kids.find((k) => k.contains(heroImg));

    /* THE WHOLE CHAIN. `getComputedStyle(img).transform` is only the
       <img>'s own — `seat()`'s translateY — while the physics writes its
       translate and rotate to an ancestor and the nudge writes another in
       between. Reading the img alone paints a tilted object upright and
       reports an x-extent that is nobody's. getBoxQuads would answer this
       and is not in this Chrome, so three zero-size probes inside the
       picture's own container measure the accumulated affine exactly. */
    const mapOf = (el, originX, originY) => {
      const host = el.parentElement;
      const ow = el.offsetWidth, oh = el.offsetHeight;
      if (!ow || !oh) return null;
      const probe = (x, y) => {
        const d = document.createElement("div");
        d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;`;
        host.appendChild(d);
        const r = d.getBoundingClientRect();
        host.removeChild(d);
        return { x: r.left - originX, y: r.top - originY };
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

    /* Occupied column spans, from each object's rendered ink. */
    const spanOf = async (kid) => {
      const imgs = [...kid.querySelectorAll("img")].filter(
        (i) => getComputedStyle(i).opacity === "1" && i.naturalWidth);
      let lo = Infinity, hi = -Infinity;
      for (const img of imgs) {
        const map = mapOf(img, ar.left, ar.top);
        if (!map) continue;
        const b = img.getBoundingClientRect();
        const sc = Math.min(1, 300 / Math.max(b.width, b.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(ar.width * sc));
        c.height = Math.max(1, Math.round(ar.height * sc));
        const g = c.getContext("2d", { willReadFrequently: true });
        g.scale(sc, sc);
        g.transform(map.M.a, map.M.b, map.M.c, map.M.d, map.M.e, map.M.f);
        try { g.drawImage(img, 0, 0, map.ow, map.oh); } catch { continue; }
        const d2 = g.getImageData(0, 0, c.width, c.height).data;
        for (let x = 0; x < c.width; x++) {
          let on = false;
          for (let y = 0; y < c.height && !on; y++) if (d2[(y * c.width + x) * 4 + 3] > 24) on = true;
          if (on) { const vx = x / sc; if (vx < lo) lo = vx; if (vx > hi) hi = vx; }
        }
      }
      return lo === Infinity ? null : { lo, hi };
    };

    const out = [];
    for (const k of kids) {
      const s = await spanOf(k);
      if (s) out.push({ ...s, hero: k === heroKid });
    }
    out.sort((a, b) => a.lo - b.lo);
    return { W, spans: out };
  }, { dir });

  const gaps = [];
  for (let i = 1; i < r.spans.length; i++) gaps.push(Math.round(r.spans[i].lo - r.spans[i - 1].hi));
  const hi = r.spans.findIndex((s) => s.hero);
  rows.push({
    gaps,
    heroIndex: hi,
    heroWidth: hi < 0 ? null : Math.round(r.spans[hi].hi - r.spans[hi].lo),
    heroLeftGap: hi > 0 ? gaps[hi - 1] : null,
    heroRightGap: hi >= 0 && hi < gaps.length ? gaps[hi] : null,
  });
  await ctx.close();
}
await browser.close();

const all = rows.flatMap((r) => r.gaps);
const others = rows.flatMap((r) => r.gaps.filter((_, i) => i !== r.heroIndex - 1 && i !== r.heroIndex));
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (const r of rows)
  console.log(`hero w=${r.heroWidth} gapL=${r.heroLeftGap} gapR=${r.heroRightGap} | all gaps ${r.gaps.join(", ")}`);
console.log(`\nALL gaps: n=${all.length} median ${med(all)} min ${Math.min(...all)} max ${Math.max(...all)}`);
console.log(`NON-HERO gaps: n=${others.length} median ${med(others)} min ${Math.min(...others)} max ${Math.max(...others)}`);
const hg = rows.flatMap((r) => [r.heroLeftGap, r.heroRightGap]).filter((v) => v != null);
console.log(`HERO gaps: n=${hg.length} median ${med(hg)} min ${Math.min(...hg)} max ${Math.max(...hg)}`);
