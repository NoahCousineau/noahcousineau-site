import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const SECS = Number(process.env.SECS || 45);
const browser = await chromium.launch({ executablePath: EXE });
for (const url of (process.env.URLS || "/no-such-page-at-all").split(",")) {
  const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 } });
  const page = await ctx.newPage();
  const net404 = [];
  page.on("response", (r) => { if (r.status() >= 400) net404.push(`${r.status()} ${r.url().slice(0, 110)}`); });
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 60000 });
  const marks = [];
  let last = "";
  for (let i = 0; i < SECS * 2; i++) {
    const s = await page.evaluate(() => {
      const d = document.querySelector("[data-page-loader]");
      return d ? `present op=${getComputedStyle(d).opacity}` : "gone";
    });
    if (s !== last) { marks.push(`${(i / 2).toFixed(1)}s ${s}`); last = s; }
    await page.waitForTimeout(500);
  }
  console.log(`${url}\n  ${marks.join("\n  ")}`);
  if (net404.length) console.log("  failed requests:\n   " + [...new Set(net404)].slice(0, 6).join("\n   "));
  await ctx.close();
}
await browser.close();
