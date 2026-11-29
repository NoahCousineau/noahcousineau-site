import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 } });
const page = await ctx.newPage();
await page.goto(BASE + (process.env.URL || "/no-such-page-at-all"), { waitUntil: "domcontentloaded", timeout: 60000 });
if (process.env.TIMELINE) {
  const t0 = Date.now();
  let last = "";
  for (let i = 0; i < 40; i++) {
    const s = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll("img")];
      const d = document.querySelector("[data-page-loader]");
      return imgs.filter((x) => !x.complete).length + "/" + imgs.length + " pending, loader " +
        (d ? getComputedStyle(d).opacity : "gone");
    });
    if (s !== last) { console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${s}`); last = s; }
    await page.waitForTimeout(400);
  }
}
await page.waitForTimeout(Number(process.env.AT || 4000));
const info = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll("img")].map((i) => ({
    src: (i.currentSrc || i.src || "").split("/").pop()?.slice(0, 60),
    complete: i.complete,
    nw: i.naturalWidth,
    loading: i.loading,
    inView: (() => { const r = i.getBoundingClientRect(); return r.bottom > -200 && r.top < innerHeight + 200; })(),
  }));
  const vids = [...document.querySelectorAll("video")].map((v) => ({
    src: (v.currentSrc || "").split("/").pop()?.slice(0, 60), readyState: v.readyState,
  }));
  return { imgs, vids, imgCount: imgs.length, notComplete: imgs.filter((i) => !i.complete).length };
});
console.log(JSON.stringify(info, null, 1).slice(0, 2200));
await browser.close();
