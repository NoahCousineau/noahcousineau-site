import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE;
const SLUGS = ["sprouts-farmers-market","corita-art-center","socal-earth","cultural-olympiad-poster","valley-strong-credit-union","more-work"];
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const [W, H] of [[390, 844], [1512, 900]]) {
  console.log(`=== ${W} ===`);
  for (const slug of SLUGS) {
    const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(7000);
    const r = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll("img")].filter((i) => {
        const b = i.getBoundingClientRect();
        return b.top < innerHeight && b.width > 20 && /assets/.test(i.currentSrc || i.src);
      });
      const mark = imgs.map((i) => {
        const b = i.getBoundingClientRect();
        const m = (i.currentSrc || "").match(/[?&]w=(\d+)/);
        return { vw: +((b.width / innerWidth) * 100).toFixed(1), px: Math.round(b.width), served: m ? +m[1] : null, sizes: i.sizes || "-" };
      });
      /* The header marks are the ones whose `sizes` carries the phone
         branch — see ObjectFrames / ProjectHeader. Reported with the ratio
         of served pixels to painted device pixels: under 1 is soft. */
      return mark
        .filter((m) => m.sizes.includes("48vw"))
        .map((m) => ({ ...m, r: +(m.served / (m.px * devicePixelRatio)).toFixed(2) }))
        .slice(0, 4);
    });
    console.log(`  ${slug.padEnd(28)} ${JSON.stringify(r)}`);
    await page.close();
  }
}
await b.close();
