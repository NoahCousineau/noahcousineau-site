/*
 * THE WHOLE PILE, ONE STRIP PER PAGE, AT REST.
 *
 * Frames the band of the header the objects land in and shoots it on
 * every project page, so a change to paint order can be looked at rather
 * than argued about. OUT and TAG name the run.
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE, OUT = process.env.OUT, TAG = process.env.TAG || "run";
const SLUGS = (process.env.SLUGS || "socal-earth,cultural-olympiad-poster,corita-art-center,more-work,sprouts-farmers-market,valley-strong-credit-union").split(",");
const [W, H] = (process.env.SIZE || "1512x900").split("x").map(Number);
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const slug of SLUGS) {
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await p.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(Number(process.env.WAIT || 20000));
  const band = await p.evaluate(() => {
    const rule = [...document.querySelectorAll("div")].reverse().find((d) => {
      const r = d.getBoundingClientRect();
      return r.height > 0 && r.height < 14 && r.width > innerWidth * 0.8 && r.top > innerHeight * 0.3;
    });
    const y = rule ? rule.getBoundingClientRect().bottom : innerHeight;
    return Math.max(0, Math.min(innerHeight - 340, Math.round(y) - 330));
  });
  await p.screenshot({ path: `${OUT}/${TAG}_${slug}.png`, clip: { x: 0, y: band, width: W, height: Math.min(340, H - band) } });
  await p.close();
  console.log(`  ${slug}`);
}
await b.close();
