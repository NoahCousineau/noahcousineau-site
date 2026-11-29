/* Quick look at a few pages, for eyes rather than numbers. */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.OUT || "/tmp/shots";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const settle = async () => {
  await page.waitForFunction(() => {
    const o = [...document.querySelectorAll("div")].filter((d) => {
      const c = getComputedStyle(d);
      return c.position === "fixed" && +c.zIndex >= 9999;
    });
    return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
  }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);
};
for (const [name, url] of [["newsletter", "/newsletter"], ["issue", "/newsletter/welcome-to-the-irregular"]]) {
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle();
  await page.screenshot({ path: `${OUT}/${name}.png` });
  if (name === "issue") {
    await page.evaluate(() => window.scrollTo(0, 1400));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/issue-body.png` });
  }
}
// Home: the pinned paragraph, then the closer.
await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await settle();
await page.screenshot({ path: `${OUT}/home-top.png` });
for (const [tag, y] of [["para", 900], ["closer", 1750], ["grid", 2600]]) {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${OUT}/home-${tag}.png` });
}
await browser.close();
console.log("shots in " + OUT);
