/* The clay cursor: that it is actually there, that it is small enough for
 * Chrome to paint, and that it only exists on a desktop.
 *
 * The image's own size is the part worth checking automatically. Chrome
 * hides a custom cursor bigger than 32x32 as soon as any of it would reach
 * the browser's own interface — so a cursor that measures 33 is a cursor
 * that vanishes at the top of the window, and no computed style will say
 * so. A screenshot cannot help here either: a cursor is drawn by the
 * window server and is not in the page.
 */
import { chromium } from "playwright-core";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const SAFE = 32;

const browser = await chromium.launch({ executablePath: CHROME });
let bad = 0;
const fail = (m) => { bad++; console.log("   ✗ " + m); };

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);

/* Every kind of element a reader's pointer meets. */
const picks = [
  ["html", "html"],
  ["body", "body"],
  ["a link", "a[href]"],
  ["the theme switch", "[data-theme-toggle]"],
  ["a heading", "h1"],
  ["the head", "canvas"],
];
console.log("desktop 1440x900");
const got = await page.evaluate((picks) =>
  picks.map(([label, sel]) => {
    const el = document.querySelector(sel);
    return [label, el ? getComputedStyle(el).cursor.replace(/https?:\/\/[^/]+/g, "") : "— absent —"];
  }), picks);
for (const [k, v] of got) {
  console.log("   " + k.padEnd(18), v);
  const wantsGrab = k === "the head";
  if (wantsGrab && !v.includes("grab")) fail("the head should keep its grab hand");
  if (!wantsGrab && !v.includes("arrow-red")) fail(`${k} is not wearing the clay cursor`);
}

/* The image itself: served, and inside the band Chrome will paint. */
const url = (got[0][1].match(/url\("([^"]+)"\)/) || [])[1];
if (!url) fail("no cursor url on html");
else {
  const res = await page.request.get(BASE + url);
  if (res.status() !== 200) fail(`${url} -> ${res.status()}`);
  const size = await page.evaluate(
    (u) => new Promise((ok) => {
      const i = new Image();
      i.onload = () => ok([i.naturalWidth, i.naturalHeight]);
      i.onerror = () => ok([0, 0]);
      i.src = u;
    }), url);
  console.log(`   image            ${url}  ${size[0]}x${size[1]}  (${res.status()})`);
  if (!size[0]) fail("the cursor image does not decode");
  if (size[0] > SAFE || size[1] > SAFE)
    fail(`${size[0]}x${size[1]} is over ${SAFE}: Chrome will hide it near its own UI`);
}

/* And nowhere else. */
for (const [label, opts] of [
  ["phone 390x844 (touch)", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ["narrow window 900x900", { viewport: { width: 900, height: 900 } }],
]) {
  const c = await browser.newContext(opts);
  const p2 = await c.newPage();
  await p2.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await p2.waitForTimeout(1200);
  const v = await p2.evaluate(() => getComputedStyle(document.documentElement).cursor);
  console.log(`${label}\n   html              ${v}`);
  if (v.includes("arrow-red")) fail(`${label} should not have a custom cursor`);
  await c.close();
}

await browser.close();
console.log(bad ? `\n  ${bad} problem(s)` : "\n  the clay cursor is on every desktop pointer, and nowhere else");
process.exit(bad ? 1 : 0);
