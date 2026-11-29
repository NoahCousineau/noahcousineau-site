import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const browser = await chromium.launch({ executablePath: EXE });
for (const url of (process.env.URLS || "/no-such-page-at-all,/,/socal-earth").split(",")) {
  const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 } });
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 60000 });
  const t = [];
  for (let i = 0; i < 16; i++) {
    const s = await page.evaluate(() => {
      const o = [...document.querySelectorAll("div")].filter((d) => {
        const c = getComputedStyle(d);
        return c.position === "fixed" && +c.zIndex >= 9999;
      });
      return o.map((d) => getComputedStyle(d).opacity).join(",") || "none";
    });
    t.push(`${i}s:${s}`);
    await page.waitForTimeout(1000);
  }
  console.log(`${url.padEnd(22)} ${t.join("  ")}`);
  await ctx.close();
}
await browser.close();
