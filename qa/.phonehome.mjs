import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.OUT || "/tmp/phonehome";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction(() => {
  const o = [...document.querySelectorAll("div")].filter((d) => {
    const c = getComputedStyle(d);
    return c.position === "fixed" && +c.zIndex >= 9999;
  });
  return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
}, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(1500);
for (let i = 0; i < Number(process.env.STEPS || 6); i++) {
  await page.screenshot({ path: `${OUT}/${String(i).padStart(2, "0")}.png` });
  await page.evaluate(() => window.scrollBy(0, 700));
  await page.waitForTimeout(700);
}
/* Does any line run past the gutter? */
const over = await page.evaluate(() => {
  const bad = [];
  for (const el of document.querySelectorAll("div,span,p")) {
    if (el.children.length) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && el.textContent.trim())
      bad.push(`${el.textContent.trim().slice(0, 30)} -> ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  return bad.slice(0, 8);
});
console.log(over.length ? "OVERFLOWS:\n  " + over.join("\n  ") : "no text runs past the screen edge");
await browser.close();
