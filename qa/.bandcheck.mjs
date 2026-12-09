import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";

const measure = () => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), h: +b.height.toFixed(2) }; };
  const lockup = document.querySelector(".nl-lockup");
  const bands = [...document.querySelectorAll(".nl-band")];
  const out = {
    viewport: document.documentElement.clientWidth,
    lockup: lockup ? { ...r(lockup), pct: ((r(lockup).w / document.documentElement.clientWidth) * 100).toFixed(1) + "%" } : null,
    bands: bands.map((b) => {
      const inner = b.firstElementChild;
      const p = b.querySelector("p");
      const arrows = [...b.querySelectorAll("img")].map((i) => r(i));
      /* How far each arrow is from the type it points at, which is the
         whole question on desktop. Negative would mean overlapping. */
      const tb = r(p);
      const gaps = arrows.length === 2
        ? [tb.x - (arrows[0].x + arrows[0].w), arrows[1].x - (tb.x + tb.w)]
        : [];
      const cs = getComputedStyle(inner);
      return {
        text: p.textContent.trim().slice(0, 26),
        rule: { x: r(inner).x, w: r(inner).w, right: r(inner).x + r(inner).w },
        gapBetweenRules: r(inner).h,
        fs: +getComputedStyle(p).fontSize.replace("px", ""),
        ruleWeight: cs.borderTopWidth,
        arrows: arrows.map((a) => a.w),
        textBox: { x: tb.x, w: tb.w },
        gapsToText: gaps,
      };
    }),
    cardKeyline: (() => {
      const c = document.querySelector("ul li a > div");
      return c ? getComputedStyle(c).borderTopWidth : null;
    })(),
    /* The envelope is sized in artboard units off its own container, so
       this is the number that says whether the subscribe rule's breakout
       dragged the card along with it. */
    envelope: (() => {
      const a = document.querySelector('a[href*="beehiiv"]');
      return a ? r(a).w : null;
    })(),
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
  return out;
};

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
for (const [label, width] of [["desktop 1512", 1512], ["desktop 1920", 1920], ["tablet 820", 820], ["phone 375", 375]]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/newsletter`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  console.log(label, JSON.stringify(await page.evaluate(measure), null, 1));
  if (width === 1512) {
    await page.goto(`${BASE}/newsletter/welcome-to-the-irregular`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const issue = await page.evaluate(measure);
    console.log("issue page 1512", JSON.stringify({ lockup: issue.lockup, bands: issue.bands, overflow: issue.docOverflow }, null, 1));
  }
  await page.close();
}
await browser.close();
