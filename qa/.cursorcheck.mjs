/* The clay cursor: what each kind of element actually computes to.
 * A mouse gets the arrow, a touch screen gets nothing, and the two
 * deliberate exceptions — the grab hand and the text caret — survive. */
import { chromium } from "playwright-core";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const browser = await chromium.launch({ executablePath: CHROME });

const read = async (ctx, path, picks) => {
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const out = await page.evaluate((picks) =>
    picks.map(([label, sel]) => {
      const el = document.querySelector(sel);
      return [label, el ? getComputedStyle(el).cursor.replace(/https?:\/\/[^/]+/g, "") : "— not on page —"];
    }), picks);
  await page.close();
  return out;
};

const mouse = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

let bad = 0;
for (const [label, ctx, path, picks] of [
  ["mouse, home", mouse, "/", [
    ["html", "html"], ["body", "body"],
    ["wordmark link", "h1 a, a[aria-label]"],
    ["theme toggle", "[data-theme-toggle]"],
    ["grid tile", "main a[href^='/']"],
    ["rotating head", "canvas"],
  ]],
  ["mouse, project", mouse, "/sprouts-farmers-market", [
    ["html", "html"], ["home link", "a[aria-label='Back to home']"],
  ]],
  ["touch, home", touch, "/", [["html", "html"], ["body", "body"]]],
]) {
  console.log("\n" + label);
  for (const [k, v] of await read(ctx, path, picks)) {
    console.log("   " + k.padEnd(16), v);
    if (label.startsWith("mouse") && k === "html" && !v.includes("arrow-red")) bad++;
    if (label.startsWith("touch") && v.includes("arrow-red")) bad++;
  }
}
await browser.close();
console.log(bad ? `\n  ${bad} wrong` : "\n  the clay cursor is on every mouse and on no touch screen");
process.exit(bad ? 1 : 0);
