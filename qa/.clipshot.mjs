import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const OUT = process.env.OUT || "/tmp/clipshot.png";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(4000);
/* Scroll the reveal through to the end, the way a reader does: the lines
   are hidden behind their own rules until it runs. */
const target = Number(process.env.SCROLL || 2150);
for (let i = 0; i < 80; i++) {
  const y = await page.evaluate(() => window.scrollY);
  if (y >= target) break;
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(120);
}
await page.waitForTimeout(1200);
const box = await page.evaluate(() => {
  const lines = [...document.querySelectorAll(".js-desc-line")];
  const first = lines[0].parentElement.getBoundingClientRect();
  const last = lines[lines.length - 1].parentElement.getBoundingClientRect();
  return { sy: window.scrollY, x: first.left, y: first.top, w: Math.max(...lines.map((l) => l.parentElement.getBoundingClientRect().width)), h: last.bottom - first.top };
});
await page.screenshot({
  path: OUT,
  clip: { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 10), width: box.w + 60, height: box.h + 20 },
});
console.log("shot of the right-hand edge:", OUT, JSON.stringify(box));
await browser.close();
