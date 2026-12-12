/*
 * THE FOOTER'S PIECES, AND WHERE THEY LAND.
 *
 * Names each block inside the footer with its box, so a short screen can
 * be read as numbers rather than guessed at from a screenshot, and
 * reports every pair whose INK overlaps.
 */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE, ROUTE = process.env.ROUTE || "/";
const SIZES = (process.env.SIZES || "844x390").split(",").map((s) => s.split("x").map(Number));
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const [W, H] of SIZES) {
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await p.goto(`${BASE}${ROUTE}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await p.waitForTimeout(3000);
  const r = await p.evaluate(() => {
    const foot = document.querySelector(".site-footer");
    const fb = foot.getBoundingClientRect();
    const items = [];
    const seen = new Set();
    const label = (el) => {
      if (el.tagName === "IMG") return "img:" + decodeURIComponent(el.currentSrc || "").split("/assets/")[1]?.split("&")[0].slice(-28);
      const t = el.textContent.trim().replace(/\s+/g, " ");
      return (el.tagName.toLowerCase() + ":" + t).slice(0, 34);
    };
    for (const el of foot.querySelectorAll("img, a, h2, h3, p, span")) {
      const bb = el.getBoundingClientRect();
      if (bb.width < 6 || bb.height < 6) continue;
      if (el.querySelector("img, a")) continue;
      const key = `${Math.round(bb.x)},${Math.round(bb.y)},${Math.round(bb.width)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        n: label(el),
        x: Math.round(bb.left), y: Math.round(bb.top - fb.top),
        w: Math.round(bb.width), h: Math.round(bb.height),
        px: +parseFloat(getComputedStyle(el).fontSize).toFixed(1),
      });
    }
    /* Overlaps: a picture over text, or two texts. Boxes are enough here —
       the question is whether a block is sitting on another block. */
    const hits = [];
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], c = items[j];
        const ox = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x);
        const oy = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
        if (ox > 2 && oy > 2) hits.push(`${a.n} X ${c.n}  (${ox}x${oy})`);
      }
    return { foot: { w: Math.round(fb.width), h: Math.round(fb.height) }, items: items.sort((a, b) => a.y - b.y), hits };
  });
  console.log(`\n=== ${W}x${H} ${ROUTE} — footer ${r.foot.w}x${r.foot.h} ===`);
  for (const i of r.items) console.log(`  y${String(i.y).padStart(5)} x${String(i.x).padStart(5)} ${String(i.w).padStart(5)}x${String(i.h).padStart(4)} ${String(i.px).padStart(6)}px  ${i.n}`);
  console.log(r.hits.length ? "  OVERLAPS:\n    " + r.hits.join("\n    ") : "  no overlaps");
  await p.close();
}
await b.close();
