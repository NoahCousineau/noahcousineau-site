import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3211";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const hits = [];
page.on("response", (r) => {
  const u = r.url();
  if (/youtube|tiktok/.test(u)) hits.push(`${r.status()} ${u.slice(0, 90)}`);
});
await page.goto(BASE + "/newsletter/welcome-to-the-irregular", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(3000);
const frames = await page.evaluate(() =>
  [...document.querySelectorAll("iframe")].map((f) => {
    const r = f.getBoundingClientRect();
    return { src: f.src.slice(0, 70), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top + window.scrollY) };
  })
);
console.log("iframes on the page:");
frames.forEach((f) => console.log(`  ${f.w}x${f.h} at y=${f.top}  ${f.src}`));
// scroll each into view so a lazy iframe actually loads, then look again
for (const f of frames) {
  await page.evaluate((y) => window.scrollTo(0, y - 300), f.top);
  await page.waitForTimeout(2500);
}
console.log("\nnetwork to youtube/tiktok:");
[...new Set(hits)].slice(0, 12).forEach((h) => console.log("  " + h));
console.log(hits.length ? "" : "  (nothing — the embeds never requested anything)");
await browser.close();
