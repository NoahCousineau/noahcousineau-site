/* What a story's slot measures, and what that is as a share of the SCREEN.
   2026-12-08: "the story slot ... on mobile is too large. Let's have it
   take up 60% of the screen." Desktop is in here as the control — it is a
   three-column grid of the page measure and must not have moved. */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
for (const [label, width] of [["phone 375", 375], ["phone 390", 390], ["phone 430", 430], ["tablet 767", 767], ["tablet 768", 768], ["desktop 1512", 1512]]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(`${BASE}/newsletter`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(900);
  const out = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const li = document.querySelector("ul li");
    const frame = li.querySelector("a > div");
    const title = li.querySelector("h2");
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), h: Math.round(b.height) }; };
    return {
      slot: r(li), pctOfScreen: ((r(li).w / vw) * 100).toFixed(1) + "%",
      frame: r(frame), titleW: r(title).w, titleLines: Math.round(r(title).h / parseFloat(getComputedStyle(title).lineHeight)),
      columns: getComputedStyle(document.querySelector("ul")).gridTemplateColumns.split(" ").length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  console.log(label.padEnd(13), JSON.stringify(out));
  await page.close();
}
await browser.close();
