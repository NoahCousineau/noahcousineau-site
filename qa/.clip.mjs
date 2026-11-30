/* Is any line's ink being clipped by its reveal mask? */
import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const W = Number(process.env.VW || 1512), H = Number(process.env.VH || 982);
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(4000);
const rows = await page.evaluate(() => {
  const out = [];
  for (const line of document.querySelectorAll(".js-desc-line")) {
    const mask = line.parentElement;
    const text = line.textContent.trim();
    /* Where the INK actually ends, measured with a range over the last
       character rather than from the element box, because an italic's final
       glyph overhangs its own advance width. */
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let lastText = null, firstText = null;
    while (walker.nextNode()) { if (!firstText) firstText = walker.currentNode; lastText = walker.currentNode; }
    let inkRight = null, inkLeft = null;
    if (lastText && lastText.length) {
      const r = document.createRange();
      r.setStart(lastText, Math.max(0, lastText.length - 1));
      r.setEnd(lastText, lastText.length);
      inkRight = r.getBoundingClientRect().right;
    }
    if (firstText && firstText.length) {
      const r = document.createRange();
      r.setStart(firstText, 0); r.setEnd(firstText, 1);
      inkLeft = r.getBoundingClientRect().left;
    }
    const mb = mask.getBoundingClientRect();
    out.push({
      text: text.slice(0, 44),
      maskLeft: Math.round(mb.left), maskRight: Math.round(mb.right),
      inkLeft: inkLeft === null ? null : Math.round(inkLeft),
      inkRight: inkRight === null ? null : Math.round(inkRight),
      overflowRight: inkRight === null ? null : +(inkRight - mb.right).toFixed(1),
      overflowLeft: inkLeft === null ? null : +(mb.left - inkLeft).toFixed(1),
      overflowX: getComputedStyle(mask).overflowX,
    });
  }
  return out;
});
for (const r of rows) {
  const flag = (r.overflowRight > 0 || r.overflowLeft > 0) ? "  <-- CLIPPED" : "";
  console.log(`${r.text.padEnd(46)} mask ${r.maskLeft}..${r.maskRight}  ink ${r.inkLeft}..${r.inkRight}  over R${r.overflowRight} L${r.overflowLeft}${flag}`);
}
await browser.close();
