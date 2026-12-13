/* The clay cursor: that it is actually there, that it is small enough for
 * Chrome to paint, that nothing on the site still claims a cursor of its
 * own, and that none of it reaches a phone.
 *
 * The image's own size is the part worth checking automatically. Chrome
 * hides a custom cursor bigger than 32x32 as soon as any of it would reach
 * the browser's own interface — so a cursor that measures 33 is a cursor
 * that vanishes at the top of the window, and no computed style will say
 * so. A screenshot cannot help here either: a cursor is drawn by the
 * window server and is not in the page.
 *
 * The grab hand is written four ways across this site — a Tailwind class
 * in a cascade layer, an inline style in three components, and a JS
 * assignment mid-drag — so each of them is checked on the page it lives
 * on rather than assumed. There is no exception to look for: the arrow is
 * on everything a pointer can reach, the text caret included.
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

const look = async (path, picks, scrollToEnd = false) => {
  await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  if (scrollToEnd) {
    await page.mouse.move(700, 500);
    for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(90); }
    await page.waitForTimeout(1500);
  }
  console.log(path);
  return page.evaluate((picks) =>
    picks.map(([label, sel]) => {
      const el = document.querySelector(sel);
      return [label, el ? getComputedStyle(el).cursor.replace(/https?:\/\/[^/]+/g, "") : null];
    }), picks);
};

const want = (rows, kind) => {
  for (const [k, v] of rows) {
    console.log("   " + k.padEnd(22), v ?? "— not on page —");
    if (v === null) { fail(`${k} was not found — the check cannot see what it claims to`); continue; }
    if (kind === "arrow" && !v.includes("arrow-red")) fail(`${k} is not wearing the clay cursor`);
  }
};

want(await look("/", [
  ["html", "html"],
  ["a link", "a[href]"],
  ["the theme switch", "[data-theme-toggle]"],
  ["the rotating head", "canvas"],          // Tailwind .cursor-grab, in a layer
]), "arrow");

want(await look("/sprouts-farmers-market", [
  ["html", "html"],
  ["a header object", ".cursor-grab"],      // the throwable pile
]), "arrow");

want(await look("/no-such-page-here", [
  ["a 404 numeral", "[data-404-glyph]"],    // inline style={{ cursor: "grab" }}
]), "arrow");

want(await look("/about", [
  ["the ragdoll head", "canvas, [class*='ragdoll'], main img"], // JS-assigned mid-drag
]), "arrow");

want(await look("/", [["the footer mark", ".js-footer-c"]], true), "arrow");

/* No exception, not even the caret — Noah: "never a drag hand or pointer
   hand or anything else." */
want(await look("/password", [["the password field", "input"]]), "arrow");

/* The image itself: served, decodable, and inside the band Chrome paints. */
const url = await page.evaluate(() =>
  (getComputedStyle(document.documentElement).cursor.match(/url\("([^"]+)"\)/) || [])[1]);
if (!url) fail("no cursor url on html");
else {
  /* The computed value carries the absolute URL, so do not glue BASE on. */
  const abs = url.startsWith("http") ? url : BASE + url;
  const res = await page.request.get(abs);
  const size = await page.evaluate((u) => new Promise((ok) => {
    const i = new Image();
    i.onload = () => ok([i.naturalWidth, i.naturalHeight]);
    i.onerror = () => ok([0, 0]);
    i.src = u;
  }), abs);
  console.log(`the image\n   ${abs.replace(BASE, "")}  ${size[0]}x${size[1]}  (${res.status()})`);
  if (res.status() !== 200) fail(`${abs} -> ${res.status()}`);
  if (!size[0]) fail("the cursor image does not decode");
  if (size[0] > SAFE || size[1] > SAFE)
    fail(`${size[0]}x${size[1]} is over ${SAFE}: Chrome will hide it near its own UI`);
}

/* And nowhere a pointer cannot go. */
for (const [label, opts] of [
  ["phone 390x844 (touch)", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ["narrow window 900x900", { viewport: { width: 900, height: 900 } }],
]) {
  const c = await browser.newContext(opts);
  const p2 = await c.newPage();
  await p2.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await p2.waitForTimeout(1200);
  const v = await p2.evaluate(() => getComputedStyle(document.documentElement).cursor);
  console.log(`${label}\n   html                   ${v}`);
  if (v.includes("arrow-red")) fail(`${label} should not have a custom cursor`);
  await c.close();
}

await browser.close();
console.log(bad ? `\n  ${bad} problem(s)` : "\n  the clay arrow is the only cursor on a desktop, and there is none anywhere else");
process.exit(bad ? 1 : 0);
