/*
 * THE SMALLEST TYPE ON THE PAGE, AND WHERE IT IS.
 *
 * Noah, 2026-12-11: "Resize any small text in horizontal mode to be
 * slightly larger for mobile reading." Walks the whole document rather
 * than one viewport, reports every distinct rendered size under the
 * threshold with a sample of the words set in it and the element's class,
 * so the ones worth raising can be found rather than guessed at.
 */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE;
const ROUTES = (process.env.ROUTES || "/").split(",");
const [W, H] = (process.env.SIZE || "844x390").split("x").map(Number);
const MAX = Number(process.env.MAX || 13);
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const route of ROUTES) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  const rows = await p.evaluate((MAX) => {
    const out = new Map();
    for (const el of document.querySelectorAll("*")) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
      if (!own) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0" || cs.display === "none") continue;
      const px = +parseFloat(cs.fontSize).toFixed(1);
      if (px >= MAX) continue;
      const key = `${px}|${el.tagName}|${(el.className || "").toString().split(" ")[0]}`;
      if (!out.has(key)) out.set(key, { px, tag: el.tagName.toLowerCase(), cls: (el.className || "").toString().slice(0, 30), text: own.slice(0, 34), n: 0 });
      out.get(key).n++;
    }
    return [...out.values()].sort((a, b) => a.px - b.px);
  }, MAX);
  console.log(`\n=== ${route} @ ${W}x${H} — under ${MAX}px ===`);
  if (!rows.length) console.log("  nothing");
  for (const r of rows) console.log(`  ${String(r.px).padStart(5)}px x${String(r.n).padStart(3)}  ${r.tag.padEnd(6)} ${r.cls.padEnd(30)} "${r.text}"`);
  await p.close();
}
await b.close();
