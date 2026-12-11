/*
 * IS ANY TYPE INVISIBLE, IN EITHER THEME.
 *
 * `qa:theme` proves the HEAD's sprite sheet follows the theme. This asks
 * the other half of the question: after the swap, is every piece of type
 * still legible against whatever is behind it. A hard-coded ink colour or
 * a surface that only flips in one direction shows up here as a contrast
 * ratio near 1.
 *
 * The background is the first non-transparent one up the tree, which is
 * what a reader sees unless something is painted between — so a low ratio
 * is a candidate to LOOK at, not a proof. Anything over 3:1 is fine for
 * display type and is not reported.
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const ROUTES = (process.env.ROUTES || "/,/about,/work,/newsletter").split(",");
const W = Number(process.env.W || 1512);
const H = Number(process.env.H || 900);
const MIN = Number(process.env.MIN || 3);

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
let findings = 0;

for (const theme of ["light", "dark"]) {
  console.log(`\n##### ${theme} #####`);
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(6500);
    /* EVERY LOAD STARTS LIGHT, by Noah's own instruction — the theme does
       not follow the OS and is not remembered, so `emulateMedia` does
       nothing here and an earlier version of this script measured the
       light theme twice and called it a pass. Dark is only reachable the
       way a reader reaches it. */
    if (theme === "dark") {
      await page.click("[data-theme-toggle]", { force: true });
      await page.waitForTimeout(1800);
    }
    const got = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    if (got !== theme) {
      console.log(`  ${route.padEnd(36)} SKIPPED — the page is in ${got}, not ${theme}`);
      await page.close();
      findings++;
      continue;
    }

    const r = await page.evaluate((min) => {
      const rgb = (s) => {
        const m = s.match(/[\d.]+/g);
        return m ? m.slice(0, 3).map(Number).concat(m[3] === undefined ? 1 : Number(m[3])) : null;
      };
      const lum = ([r, g, b]) =>
        [r, g, b]
          .map((v) => v / 255)
          .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      const bgOf = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const c = rgb(getComputedStyle(n).backgroundColor);
          if (c && c[3] > 0.5) return c;
        }
        const c = rgb(getComputedStyle(document.body).backgroundColor);
        return c && c[3] > 0.5 ? c : [255, 255, 255, 1];
      };
      const out = [];
      for (const el of document.querySelectorAll("p,h1,h2,h3,h4,li,a,span,td,th,label,button,figcaption")) {
        const txt = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join("");
        if (!txt) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.15) continue;
        const b = el.getBoundingClientRect();
        if (b.width < 4 || b.height < 4) continue;
        const fg = rgb(cs.color);
        if (!fg || fg[3] < 0.15) continue;
        const cr = ratio(fg, bgOf(el));
        if (cr >= min) continue;
        out.push({
          r: +cr.toFixed(2),
          txt: txt.slice(0, 32),
          tag: el.tagName.toLowerCase(),
          fg: cs.color,
          bg: `rgb(${bgOf(el).slice(0, 3).join(",")})`,
        });
      }
      return out.sort((a, b) => a.r - b.r).slice(0, 8);
    }, MIN);

    console.log(`  ${route.padEnd(36)} ${r.length ? r.length + " under " + MIN + ":1" : "all type clears " + MIN + ":1"}`);
    for (const f of r) {
      findings++;
      console.log(`      ${f.r}:1  <${f.tag}> "${f.txt}"  ${f.fg} on ${f.bg}`);
    }
    await page.close();
  }
}
await browser.close();
console.log(findings ? `\n${findings} low-contrast element(s) to look at.` : "\nEvery piece of type clears the threshold in both themes.");
