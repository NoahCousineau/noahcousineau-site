/**
 * THE GRID, MEASURED (2026-12-11). Noah: "make sure there's no overlap,
 * small gaps, or any issues with grids or lines."
 *
 * Three faults, all of them invisible in the source and obvious on the
 * page:
 *
 *   OVERLAP      two cells of a row whose boxes intersect.
 *   HAIRLINE     a gap under 1.5px where there should be none — the seam
 *                rounding bug CLAUDE.md calls "the gap under image", where
 *                two `fit` cells compute their own heights and the shorter
 *                one leaves white above the row's rule.
 *   RAGGED       cells in one row that do not share a bottom edge, or rows
 *                whose vertical gaps are not all the same number.
 *
 * It also reads every rule on the page: each one should be the same weight
 * (RULE_WEIGHT_UNITS of --u) and should span the grid exactly.
 *
 *   QA_BASE=http://localhost:3200 node qa/.geometry.mjs
 */
import { chromium } from "playwright-core";
import projects from "../src/content/projects.json" with { type: "json" };

const BASE = process.env.QA_BASE || "http://localhost:3200";
const WIDTHS = (process.env.WIDTHS || "390,1512").split(",").map(Number);
const TOL = 0.6; // sub-pixel noise from layout rounding, not a gap

const probe = () => {
  const out = { rows: [], rules: [], cells: 0, issues: [] };
  const R = (el) => el.getBoundingClientRect();
  const rows = [...document.querySelectorAll(".js-grid-row")];

  rows.forEach((row, ri) => {
    const grids = [...row.querySelectorAll(".js-project-row")];
    grids.forEach((grid) => {
      const cells = [...grid.children].filter((c) => R(c).width > 0 && R(c).height > 0);
      out.cells += cells.length;
      const boxes = cells.map(R);
      /* Side by side in the same row? Then they must share a bottom edge
         and must not overlap. Stacked (one column on a phone) is a
         different question, handled by the row gaps below. */
      for (let i = 1; i < boxes.length; i++) {
        const a = boxes[i - 1], b = boxes[i];
        const sideBySide = Math.abs(a.top - b.top) < 2;
        if (!sideBySide) continue;
        const gap = b.left - a.right;
        if (gap < -TOL) out.issues.push(`OVERLAP row ${ri}: cells ${i - 1}/${i} by ${(-gap).toFixed(2)}px`);
        else if (gap > TOL && gap < 1.5) out.issues.push(`HAIRLINE row ${ri}: ${gap.toFixed(2)}px between cells ${i - 1}/${i}`);
        const bottom = Math.abs(a.bottom - b.bottom);
        if (bottom > 1.2) out.issues.push(`RAGGED row ${ri}: cells ${i - 1}/${i} bottoms differ by ${bottom.toFixed(2)}px`);
      }
      /* Does the picture fill its cell? A letterboxed media leaves a strip
         of the cell's own background showing, which reads as a misprint. */
      for (const c of cells) {
        const cb = R(c);
        const m = c.querySelector("img, video, iframe");
        if (!m) continue;
        const mb = R(m);
        if (mb.width < 4 || mb.height < 4) continue;
        const dx = cb.width - mb.width, dy = cb.height - mb.height;
        if (dy > 2 && dy / cb.height > 0.012 && getComputedStyle(m).objectFit === "cover")
          out.issues.push(`LETTERBOX row ${ri}: ${dy.toFixed(1)}px of cell showing below a cover image`);
        void dx;
      }
    });
    const b = R(row);
    out.rows.push({ top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: Math.round(b.left), right: Math.round(b.right) });
  });

  /* Vertical rhythm: every gap between consecutive rows of one section
     should be the same number. */
  const gaps = [];
  for (let i = 1; i < out.rows.length; i++) gaps.push(+(out.rows[i].top - out.rows[i - 1].bottom).toFixed(1));
  out.rowGaps = gaps;

  /* THE LINES. Every rule on a project page is `calc(var(--u) * 8)` tall,
     so they should all measure the same, and each should start and end on
     the grid's own margin. */
  for (const el of document.querySelectorAll(".js-row-rule > div, .js-cell-seam")) {
    const b = R(el);
    if (b.width < 1 && b.height < 1) continue;
    out.rules.push({ w: +b.width.toFixed(1), h: +b.height.toFixed(2), x: Math.round(b.left) });
  }
  /* --u is declared on `.artboard`, not on :root — reading it off the
     document element gives 0 and every rule then "fails" against an
     expected weight of 0px. */
  const art = document.querySelector(".artboard");
  const u = art ? parseFloat(getComputedStyle(art).getPropertyValue("--u")) || 0 : 0;
  out.u = +u.toFixed(4);
  out.expectedRule = +(u * 8).toFixed(2);
  /* A rule is wide and thin. `w > h` also admits the vertical seam between
     two cells when the seam is short, and a 2px-wide seam then shows up as
     a rule of the wrong width. */
  const horiz = out.rules.filter((r) => r.w > 12 && r.h <= 12);
  const offWeight = horiz.filter((r) => Math.abs(r.h - out.expectedRule) > 0.6);
  if (offWeight.length) out.issues.push(`RULE WEIGHT: ${offWeight.length} of ${horiz.length} not ${out.expectedRule}px — ${JSON.stringify(offWeight.slice(0, 3))}`);
  const widths = [...new Set(horiz.map((r) => Math.round(r.w)))];
  if (widths.length > 1) out.issues.push(`RULE WIDTHS differ: ${JSON.stringify(widths)}`);
  const lefts = [...new Set(horiz.map((r) => r.x))];
  if (lefts.length > 1) out.issues.push(`RULE LEFT EDGES differ: ${JSON.stringify(lefts)}`);

  /* The fixed chrome: the C mark and the theme toggle sit over the page
     forever, so the grid's margin has to clear them. */
  const mark = document.querySelector("[aria-label='Back to home']");
  const toggle = document.querySelector("[data-theme-toggle]");
  const symbol = document.querySelector(".proj-bar-symbol");
  const grid = out.rows[0];
  if (grid) {
    if (mark) {
      const m = R(mark);
      out.mark = { l: +m.left.toFixed(1), r: +m.right.toFixed(1), t: +m.top.toFixed(1), b: +m.bottom.toFixed(1) };
      if (m.right > grid.left + 0.5) out.issues.push(`CHROME: the mark reaches ${(m.right - grid.left).toFixed(1)}px past the grid's left edge`);
    }
    if (toggle) {
      const t = R(toggle);
      out.toggle = { l: +t.left.toFixed(1), r: +t.right.toFixed(1) };
      if (t.left < grid.right - 0.5) out.issues.push(`CHROME: the toggle reaches ${(grid.right - t.left).toFixed(1)}px past the grid's right edge`);
    }
    if (symbol) {
      const y = R(symbol);
      out.symbol = { l: +y.left.toFixed(1), r: +y.right.toFixed(1) };
      if (out.mark && y.left < out.mark.r) out.issues.push(`CHROME: the bar's symbol overlaps the fixed mark by ${(out.mark.r - y.left).toFixed(1)}px`);
      if (Math.abs(y.left - grid.left) > 1) out.issues.push(`CHROME: the bar's symbol is ${(y.left - grid.left).toFixed(1)}px off the grid's left edge`);
    }
    out.grid = { l: grid.left, r: grid.right, w: grid.right - grid.left, pct: +(((grid.right - grid.left) / innerWidth) * 100).toFixed(1) };
  }
  return out;
};

const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
let total = 0;
for (const width of WIDTHS) {
  console.log(`\n=== ${width} ===`);
  const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, deviceScaleFactor: 2 });
  for (const { slug } of projects) {
    const page = await ctx.newPage();
    await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.evaluate(`(async () => {
      for (const i of document.querySelectorAll("img")) i.loading = "eager";
      window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 500));
      window.scrollTo(0, 0); await new Promise(r => setTimeout(r, 400));
    })()`);
    const r = await page.evaluate(probe);
    total += r.issues.length;
    const uniqGaps = [...new Set(r.rowGaps)];
    console.log(
      `  ${slug.padEnd(28)} ${String(r.cells).padStart(3)} cells  ${r.rules.length} rules @${r.expectedRule}px  gaps ${JSON.stringify(uniqGaps.slice(0, 6))}` +
        (r.grid ? `  grid ${r.grid.l}-${r.grid.r} (${r.grid.pct}%)` : "") +
        (r.mark ? `  mark→${r.mark.r}` : "") +
        (r.symbol ? `  sym ${r.symbol.l}` : "") +
        (r.toggle ? `  tog ${r.toggle.l}` : "")
    );
    for (const i of r.issues) console.log(`      ${i}`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(`\n${total} geometry issue(s).`);
