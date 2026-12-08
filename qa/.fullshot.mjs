import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3211";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({
  viewport: { width: Number(process.env.VW || 1440), height: Number(process.env.VH || 900) },
});
const page = await ctx.newPage();
await page.goto(BASE + (process.env.PATHNAME || "/newsletter"), { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction(() => {
  const o = [...document.querySelectorAll("div")].filter((d) => {
    const c = getComputedStyle(d);
    return c.position === "fixed" && +c.zIndex >= 9999;
  });
  return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
}, null, { timeout: 60000 }).catch(() => {});
if (process.env.THEME === "dark") {
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
}
await page.waitForTimeout(2500);
await page.screenshot({ path: process.env.OUT || "/tmp/full.png", fullPage: true });
console.log("shot", process.env.OUT);
await browser.close();
