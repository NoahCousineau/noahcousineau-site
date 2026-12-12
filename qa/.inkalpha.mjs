/*
 * DOES A HEADER SHAPE CARRY A BACKGROUND.
 *
 * Every object in the pile is a cut-out: the artwork is its ink and the
 * rest of the frame must be transparent, or the shape blots out whatever
 * it is in front of. This decodes each one and reports what share of its
 * frame is opaque, and what share of THAT is near-white — a drawing whose
 * interior is white rather than empty reads as a solid card.
 */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3000";
const SLUGS = (process.env.SLUGS || "more-work").split(",");
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const slug of SLUGS) {
  const p = await b.newPage({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 1 });
  await p.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(14000);
  const rows = await p.evaluate(async () => {
    const out = [];
    for (const img of document.querySelectorAll("img")) {
      const bb = img.getBoundingClientRect();
      if (bb.width < 20 || bb.height < 20 || bb.top > innerHeight) continue;
      const src = img.currentSrc || img.src;
      if (!/url=%2Fassets/.test(src) && !/\/assets\//.test(src)) continue;
      const c = document.createElement("canvas");
      const w = (c.width = Math.min(220, img.naturalWidth || 220));
      const h = (c.height = Math.min(220, img.naturalHeight || 220));
      const g = c.getContext("2d", { willReadFrequently: true });
      try { g.drawImage(img, 0, 0, w, h); } catch { continue; }
      const d = g.getImageData(0, 0, w, h).data;
      let opaque = 0, white = 0, total = w * h;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 200) {
          opaque++;
          if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) white++;
        }
      }
      const file = decodeURIComponent(src).split("/assets/")[1]?.split("&")[0] || src.slice(-30);
      out.push({
        file: file.slice(0, 54),
        opaquePct: +((opaque / total) * 100).toFixed(1),
        whiteOfOpaque: opaque ? +((white / opaque) * 100).toFixed(1) : 0,
      });
    }
    return out;
  });
  console.log(`=== ${slug} ===`);
  for (const r of rows.sort((a, b) => b.whiteOfOpaque - a.whiteOfOpaque)) {
    const flag = r.opaquePct > 85 ? "  <-- FULL FRAME OPAQUE" : r.whiteOfOpaque > 40 && r.opaquePct > 30 ? "  <-- white fill, not empty" : "";
    console.log(`  ${String(r.opaquePct).padStart(5)}% opaque   ${String(r.whiteOfOpaque).padStart(5)}% of that is white   ${r.file}${flag}`);
  }
  await p.close();
}
await b.close();
