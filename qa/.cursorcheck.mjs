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

/* AT EVERY SIZE ON A DESKTOP, AND AT NO SIZE ON A TOUCH DEVICE.
   Noah, 2026-12-13: "make sure that desktop at any size always has the
   cursor while viewing this on a mobile device will never use the cursor."
   The query asks about the primary INPUT, so the ladder below is the proof
   that it does not ask about the width: the same machine from a full screen
   down to a window narrower than a phone, and then touch devices up to an
   iPad in landscape, which is 1366 wide and must still come back bare. */
async function cursorIn(label, opts) {
  const c = await browser.newContext(opts);
  const p2 = await c.newPage();
  await p2.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await p2.waitForTimeout(900);
  const v = await p2.evaluate(() => getComputedStyle(document.documentElement).cursor);
  await c.close();
  console.log(`   ${label.padEnd(26)} ${v.includes("arrow-red") ? "the clay arrow" : v}`);
  return v.includes("arrow-red");
}

console.log("a desktop, window by window");
for (const [w, h] of [[1920,1080],[1512,900],[1280,800],[1100,800],[1024,768],[900,900],[767,700],[600,700],[480,700],[360,700]]) {
  if (!await cursorIn(`${w}x${h}`, { viewport: { width: w, height: h } }))
    fail(`a desktop window at ${w}x${h} has no clay cursor`);
}

console.log("a touch device, which never has one");
for (const [label, w, h] of [
  ["phone 390x844", 390, 844],
  ["phone sideways 844x390", 844, 390],
  ["tablet 1024x1366", 1024, 1366],
  ["tablet sideways 1366x1024", 1366, 1024],
]) {
  if (await cursorIn(label, { viewport: { width: w, height: h }, hasTouch: true, isMobile: true }))
    fail(`${label} should not have a custom cursor`);
}

await browser.close();
console.log(bad ? `\n  ${bad} problem(s)` : "\n  the clay arrow is the only cursor on a desktop, and there is none anywhere else");
process.exit(bad ? 1 : 0);
