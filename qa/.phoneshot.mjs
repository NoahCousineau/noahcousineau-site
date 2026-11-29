import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.OUT || "/tmp";
const browser = await chromium.launch({ executablePath: EXE });
for (const [slug, dir, frame, w, h, dark] of [
  ["socal-earth", "socal-earth", 1, 390, 844, false],
  ["socal-earth", "socal-earth", 4, 390, 844, false],
  ["socal-earth", "socal-earth", 4, 1440, 900, true],
]) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    colorScheme: dark ? "dark" : "light",
    isMobile: w < 500, hasTouch: w < 500,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => {
    const o = [...document.querySelectorAll("div")].filter((d) => {
      const c = getComputedStyle(d);
      return c.position === "fixed" && +c.zIndex >= 9999;
    });
    return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
  }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => {
    const a = document.querySelector("section > div.absolute.inset-x-0.top-0");
    if (!a) return false;
    const sig = [...a.children].map((c) => getComputedStyle(c).transform).join("|");
    const p = window.__s; window.__s = sig; return p === sig && sig.includes("matrix");
  }, null, { timeout: 45000, polling: 400 });
  await page.waitForFunction(({ dir, want }) => {
    const n = (e) => Number(decodeURIComponent(e.src).match(/\/(\d+)\.webp/)?.[1] ?? 0);
    const hit = [...document.querySelectorAll("img")]
      .filter((i) => decodeURIComponent(i.src).includes(`project-animations/${dir}/`) && n(i) === want)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    return hit && getComputedStyle(hit).opacity === "1";
  }, { dir, want: frame }, { timeout: 30000, polling: 50 });
  const rule = await page.evaluate(() => {
    const a = document.querySelector("section > div.absolute.inset-x-0.top-0");
    return a ? a.getBoundingClientRect().bottom : 400;
  });
  await page.screenshot({ path: `${OUT}/P-${w}-${dark ? "dark" : "light"}-f${frame}.png`,
    clip: { x: 0, y: Math.max(0, rule - 320), width: w, height: Math.min(420, h - Math.max(0, rule - 320)) } });
  await ctx.close();
}
await browser.close();
console.log("ok");
