/* WHAT A SCREEN READER IS ACTUALLY HANDED, out of Chrome's own accessibility
   tree rather than the DOM.
 *
 * A DOM walk cannot answer this: it ignores ARIA, so it reports text that
 * `aria-hidden` has pruned and misses the accessible name an `aria-label`
 * supplies. `page.accessibility` is gone from Playwright, so this goes
 * through CDP's Accessibility.getFullAXTree.
 *
 * THE ONE TRAP. getFullAXTree returns Chrome's INTERNAL nodes too, and the
 * one that matters here is InlineTextBox: Chrome's per-glyph layout node,
 * which sits BELOW a text node and which no screen reader reads. SVG text
 * produces one per glyph, so a naive count says every arc and wordmark on
 * the site is spelled out letter by letter. Only a single-character
 * StaticText is a real defect. See "role=\"img\" does not stop Chrome
 * spelling an SVG out" in CLAUDE.md.
 *
 *   QA_BASE=http://localhost:3200 node qa/.axtree.mjs
 */
import { chromium } from "playwright-core";

const BASE = process.env.QA_BASE || "https://noahcousineau.com";
const ROUTES = (process.env.ROUTES || "/,/about,/work,/sprouts-farmers-market,/newsletter,/more-work").split(",");
/* Below a text node; never announced. Not a bug, and not fixable. */
const INTERNAL = new Set(["InlineTextBox"]);

const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1512, height: 950 } });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send("Accessibility.enable");

let bad = 0;
for (const route of ROUTES) {
  await p.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await p.waitForFunction(() => !document.querySelector("[data-page-loader]"), null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const live = nodes.filter((n) => !n.ignored);
  const name = (n) => (n.name && n.name.value ? String(n.name.value).trim() : "");
  const role = (n) => (n.role && n.role.value) || "";

  const headings = live.filter((n) => role(n) === "heading");
  const h1s = headings.filter((n) => (n.properties || []).some((q) => q.name === "level" && q.value?.value === 1));
  /* A single-character StaticText is only a defect when it is a LETTER or a
     digit — one glyph of a word that something has split up. A lone "·" or
     "—" is an ordinary separator between two text nodes (/newsletter's
     "Issue 01 · 7 December" is three nodes), reads as punctuation in the
     flow of its paragraph, and is not worth touching. */
  const spelled = live.filter(
    (n) => role(n) === "StaticText" && name(n).length === 1 && /[\p{L}\p{N}]/u.test(name(n))
  );
  const unnamed = live.filter((n) => ["button", "link"].includes(role(n)) && !name(n));

  const problems = [];
  if (!h1s.length) problems.push(`no level-1 heading (${headings.length} heading(s) in all)`);
  if (spelled.length) problems.push(`${spelled.length} single-character StaticText node(s): ${JSON.stringify(spelled.map(name).join(""))}`);
  if (unnamed.length) problems.push(`${unnamed.length} unnamed button/link`);

  console.log(`\n${route}`);
  console.log(`   h1: ${h1s.length ? JSON.stringify(h1s.map(name)) : "NONE"}`);
  console.log(`   headings: ${headings.length}   unnamed controls: ${unnamed.length}   spelled-out glyphs: ${spelled.length}`);
  const internal = live.filter((n) => INTERNAL.has(role(n)) && name(n).length === 1).length;
  if (internal) console.log(`   (${internal} InlineTextBox glyph node(s) — Chrome internals, not announced, ignore)`);
  if (problems.length) { bad++; for (const q of problems) console.log(`   ✗ ${q}`); }
  else console.log("   ✓ clean");
}
await b.close();
console.log(bad ? `\n✗ ${bad} route(s) with accessibility-tree problems` : "\n✓ Every route exposes an h1, names every control, and spells nothing out.");
process.exit(bad ? 1 : 0);
