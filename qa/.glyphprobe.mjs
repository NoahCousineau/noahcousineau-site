import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 } });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 200)); });
await page.goto(BASE + "/no-such-page-at-all", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction(() => !document.querySelector("[data-page-loader]"), null, { timeout: 40000 }).catch(() => {});
await page.waitForTimeout(600);
const info = await page.evaluate(() => {
  const el = document.querySelector('[data-404-glyph="felt"]');
  if (!el) return { err: "no felt glyph" };
  const r = el.getBoundingClientRect();
  const cx = Math.round(r.x + r.width / 2), cy = Math.round(r.y + r.height / 2);
  const hit = document.elementFromPoint(cx, cy);
  const chain = [];
  for (let n = hit; n && chain.length < 5; n = n.parentElement) {
    const cs = getComputedStyle(n);
    chain.push(`${n.tagName.toLowerCase()}${n.className ? "." + String(n.className).split(" ").slice(0, 3).join(".") : ""}` +
      ` [pos=${cs.position} z=${cs.zIndex} op=${cs.opacity} pe=${cs.pointerEvents} inset=${cs.top}/${cs.left} size=${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}]`);
  }
  return {
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    cx, cy,
    pointerEvents: getComputedStyle(el).pointerEvents,
    touchAction: getComputedStyle(el).touchAction,
    hitIsGlyph: !!(hit && el.contains(hit)),
    hitChain: chain,
    bob: !!el.querySelector(".nc-404-bob"),
    coverHTML: hit ? hit.outerHTML.slice(0, 300) : null,
    coverAttrs: hit ? [...hit.attributes].map((a) => `${a.name}="${a.value.slice(0, 80)}"`) : null,
    fixedTops: [...document.querySelectorAll("div")].filter((d) => {
      const c = getComputedStyle(d);
      return c.position === "fixed" && +c.zIndex >= 999;
    }).map((d) => {
      const c = getComputedStyle(d);
      const tag = d.getAttribute("data-page-loader") !== null ? "data-page-loader" : (d.className || "(no class)");
      return tag + " op=" + c.opacity + " z=" + c.zIndex + " pe=" + c.pointerEvents;
    }),
  };
});
console.log(JSON.stringify(info, null, 1));
if (errs.length) console.log("PAGE ERRORS:\n" + errs.slice(0, 5).join("\n"));
await browser.close();
