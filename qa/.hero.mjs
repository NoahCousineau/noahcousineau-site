/*
 * THE HERO'S GEOMETRY, AS A FINGERPRINT.
 *
 * For proving that a refactor changed nothing: every element inside the
 * hero, by its position in the tree, with its rect rounded to the pixel.
 * Run it before a change and after, and diff the two files.
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(Number(process.env.SETTLE || 11000));

const rows = await page.evaluate(() => {
  const hero = document.querySelector("main")?.firstElementChild;
  if (!hero) return ["no hero"];
  const out = [];
  const walk = (el, path) => {
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    out.push(
      `${path}  ${el.tagName.toLowerCase()}` +
        ` box[${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)}]` +
        ` u=${cs.getPropertyValue("--u").trim() || "-"}`
    );
    [...el.children].forEach((c, i) => walk(c, `${path}.${i}`));
  };
  walk(hero, "0");
  return out;
});
console.log(rows.join("\n"));
await browser.close();
