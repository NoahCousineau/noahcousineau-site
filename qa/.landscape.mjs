/*
 * A PHONE ON ITS SIDE.
 *
 * `useIsPhone()` and every media query on this site key off WIDTH, and a
 * phone in landscape is 844px wide — so it is served the desktop layout
 * inside 390px of height. This shoots the bottom of each route at the
 * landscape sizes real phones have, and reports the type sizes and any
 * overlap between the footer's pieces.
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const OUT = process.env.OUT || "/tmp/landscape";
const ROUTES = (process.env.ROUTES || "/,/socal-earth").split(",");
const SIZES = (process.env.SIZES || "844x390,932x430,740x360").split(",").map((s) => s.split("x").map(Number));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});

for (const [W, H] of SIZES) {
  console.log(`\n=== ${W}x${H} ===`);
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(6000);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(2500);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(2000);

    const r = await page.evaluate(() => {
      const R = (el) => {
        const b = el.getBoundingClientRect();
        return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
      };
      const foot = document.querySelector(".site-footer");
      const texts = [];
      for (const el of document.querySelectorAll("a,p,li,span,h1,h2,h3")) {
        const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join("");
        if (!t) continue;
        const cs = getComputedStyle(el);
        const b = el.getBoundingClientRect();
        if (b.width < 3 || b.height < 3 || b.bottom < 0 || b.top > innerHeight) continue;
        texts.push({ px: +parseFloat(cs.fontSize).toFixed(1), t: t.slice(0, 22) });
      }
      texts.sort((a, b) => a.px - b.px);
      const hand = document.querySelector("img[alt*='hand'], .js-fallen-hand, [data-fallen-hand]") ||
        [...document.querySelectorAll("img")].find((i) => /hand|finger/i.test(i.currentSrc || i.src || ""));
      return {
        doc: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight },
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        footer: foot ? R(foot) : null,
        hand: hand ? { ...R(hand), src: (hand.currentSrc || "").split("/").pop().slice(0, 28) } : null,
        smallest: texts.slice(0, 5),
        largest: texts.slice(-3),
      };
    });
    const tag = `${route.replace(/\W+/g, "_") || "home"}_${W}x${H}`;
    await page.screenshot({ path: `${OUT}/${tag}.png` });
    console.log(`  ${route.padEnd(16)} doc ${r.doc.w}x${r.doc.h}  overflow ${r.over}  footer ${JSON.stringify(r.footer)}`);
    console.log(`      hand ${JSON.stringify(r.hand)}`);
    console.log(`      smallest type ${r.smallest.map((x) => x.px + "px").join(", ")}  largest ${r.largest.map((x) => x.px + "px").join(", ")}`);
    await page.close();
  }
}
await browser.close();
console.log(`\nshots in ${OUT}`);
