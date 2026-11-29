import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.OUT || "/tmp/homescan";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction(() => {
  const o = [...document.querySelectorAll("div")].filter((d) => {
    const c = getComputedStyle(d);
    return c.position === "fixed" && +c.zIndex >= 9999;
  });
  return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
}, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(1200);
/* Smooth-scrolled pages ignore an instant jump — Lenis owns the position —
   so this wheels down the way a reader does and shoots as it goes. */
let y = 0;
for (let i = 0; i < Number(process.env.STEPS || 28); i++) {
  for (let k = 0; k < Number(process.env.PER || 6); k++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
  await page.waitForTimeout(260);
  y = await page.evaluate(() => Math.round(window.scrollY));
  await page.screenshot({ path: `${OUT}/${String(i).padStart(2, "0")}-y${y}.png` });
}
await browser.close();
console.log("scanned to y=" + y);
