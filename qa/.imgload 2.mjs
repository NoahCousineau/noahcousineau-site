import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3211";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: Number(process.env.VW || 390), height: 844 } });
const page = await ctx.newPage();
const bad = [];
page.on("response", (r) => { if (r.status() >= 400 && /\.(png|jpg|webp|gif)|_next\/image/.test(r.url())) bad.push(`${r.status()} ${r.url().slice(0, 100)}`); });
await page.goto(BASE + "/newsletter/welcome-to-the-irregular", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(2000);
// walk the page so every lazy image is asked for
const h = await page.evaluate(() => document.body.scrollHeight);
for (let y = 0; y < h; y += 600) {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(220);
}
await page.waitForTimeout(2500);
const imgs = await page.evaluate(() =>
  [...document.querySelectorAll("img")].map((i) => ({
    src: decodeURIComponent(i.currentSrc || i.src).split("/").pop()?.slice(0, 52),
    ok: i.complete && i.naturalWidth > 0,
    w: i.naturalWidth,
    shown: getComputedStyle(i).display !== "none",
    box: Math.round(i.getBoundingClientRect().width),
  }))
);
console.log("images on the article page:");
imgs.forEach((i) => console.log(`  ${i.ok ? "ok  " : "FAIL"} box ${String(i.box).padStart(4)}px  natural ${String(i.w).padStart(5)}  ${i.shown ? "" : "(hidden) "}${i.src}`));
if (bad.length) console.log("failed requests:\n  " + [...new Set(bad)].join("\n  "));
await browser.close();
