/**
 * ARE THE PICTURES SHARP, AND DOES THE PAGE HOLD STILL? (2026-12-11)
 *
 * Two questions a reviewer answers with their eyes and a developer can
 * only answer with numbers:
 *
 *   SHARPNESS   decoded pixels against the pixels the screen will paint.
 *               Under 1 on a 2x phone is a soft photograph. The culprit is
 *               almost always a `sizes` attribute describing a layout the
 *               element no longer has.
 *   STILLNESS   every layout shift, with the element that moved. A number
 *               on its own ("CLS 1.04") says nothing about what to fix.
 *
 *   QA_BASE=http://localhost:3200 node qa/.sharpness.mjs /socal-earth
 */
import { chromium } from "playwright-core";
import projects from "../src/content/projects.json" with { type: "json" };

const BASE = process.env.QA_BASE || "http://localhost:3200";
const ROUTES = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["/", "/about", "/work", ...projects.map((p) => `/${p.slug}`), "/newsletter"];
const WIDTH = +(process.env.W || 390);
const DPR = +(process.env.DPR || 3);

const INIT = `
  window.__shifts = [];
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput || e.value < 0.01) continue;
        window.__shifts.push({
          v: +e.value.toFixed(3),
          at: Math.round(e.startTime),
          who: (e.sources || []).slice(0, 2).map((s) => {
            const n = s.node;
            if (!n || !n.tagName) return "?";
            const c = typeof n.className === "string" ? n.className : "";
            return n.tagName.toLowerCase() + (c ? "." + c.split(/\\s+/).slice(0, 2).join(".") : "");
          }),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
`;

const probe = () => {
  const name = (src) => {
    try {
      const u = new URL(src, location.href);
      const inner = u.searchParams.get("url");
      const path = inner ? decodeURIComponent(inner) : u.pathname;
      return path.replace(/^\/assets\//, "") + (u.searchParams.get("w") ? ` [w=${u.searchParams.get("w")}]` : "");
    } catch { return String(src).slice(-40); }
  };
  const soft = [];
  for (const i of document.querySelectorAll("img")) {
    const b = i.getBoundingClientRect();
    if (b.width < 8 || !i.naturalWidth) continue;
    if (/\.svg(\?|$)/i.test(i.currentSrc || i.src)) continue;
    /* The painted width, not the layout width: a cell inside a
       `transform: scale()` is drawn smaller than its box, and asking for
       pixels it never paints would be the opposite error. */
    const painted = b.width;
    /* NOT naturalWidth. With a `w`-descriptor srcset the spec makes
       naturalWidth report the image's CSS size — intrinsic pixels divided
       by the density the browser worked out — so a sharp 384px file in a
       117px box reads back as 117 and every picture on the site looks
       four times too soft. The decoded width is the `w` the optimiser was
       asked for; naturalWidth is right only when nothing was asked. */
    const u = new URL(i.currentSrc || i.src, location.href);
    const decoded = +(u.searchParams.get("w") || 0) || i.naturalWidth;
    const r = decoded / (painted * devicePixelRatio);
    if (r < 0.85)
      soft.push({
        f: name(i.currentSrc || i.src),
        nat: decoded,
        css: Math.round(painted),
        need: Math.round(painted * devicePixelRatio),
        r: +r.toFixed(2),
        sizes: (i.getAttribute("sizes") || "—").slice(0, 46),
        where: (i.closest("[class]")?.className || "").toString().split(/\s+/).slice(0, 2).join("."),
        loaded: i.complete,
      });
  }
  return { soft, shifts: window.__shifts || [], dpr: devicePixelRatio };
};

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const ctx = await browser.newContext({
  viewport: { width: WIDTH, height: 844 },
  deviceScaleFactor: DPR,
});
await ctx.addInitScript(INIT);
console.log(`${WIDTH}px at ${DPR}x — an image needs ${DPR}x its CSS width to be sharp\n`);
for (const route of ROUTES) {
  const page = await ctx.newPage();
  await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const i of document.querySelectorAll("img")) { i.loading = "eager"; i.scrollIntoView({ block: "center" }); }
    await Promise.all([...document.querySelectorAll("img")].map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { window.scrollTo(0, y); await sleep(80); }
    window.scrollTo(0, 0); await sleep(600);
  })()`);
  const r = await page.evaluate(probe);
  const worst = r.soft.sort((a, b) => a.r - b.r).slice(0, 6);
  const cls = r.shifts.reduce((n, s) => n + s.v, 0).toFixed(3);
  console.log(`${route.padEnd(30)} soft ${String(r.soft.length).padStart(3)}   shift ${cls}`);
  for (const s of worst) console.log(`    ${String(s.r).padEnd(5)} ${String(s.nat).padStart(4)}px for ${String(s.need).padStart(4)}px  sizes="${s.sizes}"\n          ${s.f}   in .${s.where}`);
  for (const s of r.shifts.slice(0, 4)) console.log(`    shift ${s.v} at ${s.at}ms  ${JSON.stringify(s.who)}`);
  await page.close();
}
await browser.close();
