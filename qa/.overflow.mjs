/*
 * WHO IS MAKING THE PAGE WIDER THAN THE SCREEN.
 *
 * `qa:responsive` answers "does anything overflow" at load. This answers
 * "what, exactly" — and it looks AFTER walking the page, because the one
 * overflow this site had left (33px on /cultural-olympiad-poster at 390)
 * only appears once something below the fold has been laid out.
 *
 * It reports the element AND its ancestors' overflow values, because an
 * element reaching past the screen inside an `overflow: hidden` parent is
 * not the culprit: it cannot widen the document. Only a chain with no
 * clip in it can.
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const ROUTES = (process.env.ROUTES || "/cultural-olympiad-poster").split(",");
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
let findings = 0;

for (const route of ROUTES) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4000);

  // walk the page so everything below the fold is laid out
  const steps = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight / innerHeight));
  for (let i = 0; i <= steps; i++) {
    await page.evaluate((y) => scrollTo(0, y * innerHeight), i);
    await page.waitForTimeout(220);
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);

  const r = await page.evaluate(() => {
    const de = document.documentElement;
    const over = de.scrollWidth - de.clientWidth;
    const w = de.clientWidth;
    const path = (el) => {
      const bits = [];
      for (let n = el; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) {
        const cs = getComputedStyle(n);
        const clip = cs.overflowX !== "visible" || cs.overflowY !== "visible";
        bits.push(
          `${n.tagName.toLowerCase()}${n.id ? "#" + n.id : ""}` +
            (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/).slice(0, 3).join(".") : "") +
            (clip ? ` [${cs.overflowX}/${cs.overflowY}]` : "")
        );
      }
      return bits;
    };
    const hits = [];
    for (const el of document.querySelectorAll("*")) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const past = Math.max(b.right - w, -b.left);
      if (past < 1) continue;
      const chain = path(el);
      const clipped = chain.slice(1).some((s) => s.includes("["));
      hits.push({ past: +past.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1), chain, clipped });
    }
    hits.sort((a, b) => b.past - a.past);
    return { over, w, docW: de.scrollWidth, bodyW: document.body.scrollWidth, hits: hits.slice(0, 14) };
  });

  console.log(`\n=== ${route} @${W} ===  document ${r.docW} vs viewport ${r.w}  → overflow ${r.over}px`);
  if (r.over > 0) findings++;
  const unclipped = r.hits.filter((h) => !h.clipped);
  const show = unclipped.length ? unclipped : r.hits;
  if (!show.length) console.log("  nothing reaches past the edge");
  for (const h of show.slice(0, 6)) {
    console.log(`  ${h.past}px past${h.clipped ? " (clipped by an ancestor)" : ""}  [${h.left} → ${h.right}]`);
    h.chain.slice(0, 6).forEach((c, i) => console.log(`      ${i === 0 ? "" : "↑ "}${c}`));
  }
  await page.close();
}

await browser.close();
console.log(findings ? `\n${findings} route(s) wider than the screen.` : "\nNo route is wider than its screen.");
process.exit(findings ? 1 : 0);
