/*
 * THE 404, AND THE CLOCK THAT MUST NOT COVER IT.
 *
 * Rewritten 2026-11-27, when the page stopped being the away screen's clock
 * and became Noah's own artwork: a chalk 4, a felt 0 and a clay 4 that float
 * where he placed them and can be thrown, a red arrow, and the © mark as the
 * way home. What this file checks changed with it; what it checks LAST did
 * not. Noah, 2026-09-20: "On the 404 page, I would NOT like for the 'it's
 * time to contact Noah' page to come up over the 404 page if the user isn't
 * interacting with the site." Both of the away screen's triggers are still
 * run here and against the home page as a control — without the control a
 * check that simply never sees the screen would pass on a site where it was
 * broken everywhere.
 *
 * The idle wait is read from AwayOverlay's own source, so it keeps testing
 * the real threshold if that number moves again.
 */
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const B = process.env.QA_BASE || "http://localhost:3000";
const MISSING = "/this-page-does-not-exist-404-check";

{
  let res;
  try {
    res = await fetch(B + "/");
  } catch (e) {
    console.error(`\nNothing answering at ${B}/ — ${e.message}\n`);
    process.exit(2);
  }
  if (!res.ok) {
    console.error(`\n${B}/ returned ${res.status}. Is QA_BASE right?\n`);
    process.exit(2);
  }
  const missing = await fetch(B + MISSING);
  if (missing.status !== 404) {
    console.error(`\n${B}${MISSING} returned ${missing.status}, wanted 404.\n`);
    process.exit(2);
  }
}

const src = readFileSync(new URL("../src/components/AwayOverlay.tsx", import.meta.url), "utf8");
const num = (name) => {
  const m = src.match(new RegExp(`${name}\\s*=\\s*([\\d_]+)`));
  if (!m) {
    console.error(`\nCould not find ${name} in AwayOverlay.tsx.\n`);
    process.exit(2);
  }
  return Number(m[1].replace(/_/g, ""));
};
const IDLE_MS = num("IDLE_MS");
const LEAVE_DELAY_MS = num("LEAVE_DELAY_MS");

const browser = await chromium.launch({
  executablePath:
    process.env.QA_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
let fails = 0;
const report = (ok, label, detail) => {
  if (!ok) fails++;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${label.padEnd(46)} ${detail}`);
};

const away = (page) =>
  page.evaluate(() => {
    const el = document.querySelector("[data-away-screen]");
    if (!el) return false;
    const cs = getComputedStyle(el);
    return cs.visibility === "visible" && parseFloat(cs.opacity) > 0.5;
  });

async function open(path, viewport = { width: 1280, height: 860 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(B + path, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page
    .waitForFunction(() => !document.querySelector("[data-page-loader]"), null, { timeout: 40000 })
    .catch(() => {});
  await page.waitForTimeout(600);
  return { ctx, page, errs };
}

/* ---------------------------------------------------------------- *
 * 1. THE LOCKUP, AT THE PROPORTIONS NOAH'S REFERENCE FRAMES SET.
 *
 * Checked as fractions of the viewport rather than in pixels, because
 * that is how FourOhFour.tsx is written and it is what has to survive a
 * window of the wrong shape. The tolerances are wide enough to let the
 * `min(dvh, vw)` pair swap over — at a window narrower than the
 * reference the width twin binds and every piece comes out smaller
 * together, which is correct — so these check the ARRANGEMENT: the
 * numerals left to right (or stacked), the arrow left of the mark, and
 * nothing hanging off an edge.
 * ---------------------------------------------------------------- */
const geometry = () =>
  // eslint-disable-next-line no-undef
  ((W, H) => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        cx: +((r.x + r.width / 2) / W * 100).toFixed(2),
        cy: +((r.y + r.height / 2) / H * 100).toFixed(2),
        h: +(r.height / H * 100).toFixed(2),
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
      };
    };
    return {
      chalk: box('[data-404-glyph="chalk"]'),
      felt: box('[data-404-glyph="felt"]'),
      clay: box('[data-404-glyph="clay"]'),
      arrow: box("[data-404-arrow]"),
      mark: box("[data-return-home]"),
      scrollX: document.documentElement.scrollWidth - W,
      W,
      H,
    };
  })(innerWidth, innerHeight);

for (const [w, h, shape] of [
  [1512, 982, "desktop"],
  [1280, 860, "desktop"],
  [390, 844, "phone"],
  [375, 667, "phone"],
]) {
  const { ctx, page, errs } = await open(
    MISSING,
    { width: w, height: h },
    w < 768 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}
  );
  const g = await page.evaluate(geometry);
  const all = [g.chalk, g.felt, g.clay, g.arrow, g.mark];

  report(
    all.every(Boolean) && !errs.length,
    `${w}x${h}: every piece is on the page`,
    `missing=${["chalk", "felt", "clay", "arrow", "mark"].filter((k, i) => !all[i]).join(",") || "none"}${errs.length ? ` errors=${errs.length}` : ""}`
  );
  if (!all.every(Boolean)) {
    await ctx.close();
    continue;
  }

  const onScreen = all.every((b) => b.left >= -1 && b.top >= -1 && b.right <= w + 1 && b.bottom <= h + 1);
  report(onScreen && g.scrollX <= 0, `${w}x${h}: nothing hangs off an edge`, `sideways scroll=${g.scrollX}px`);

  if (shape === "desktop") {
    /* 404, left to right, on one rough line — and deliberately NOT a
       perfectly level one: Noah's frame places them at 43.61, 42.10 and
       43.43, which is kept. 4% of the viewport's height is room for that
       and nothing like enough for a stack. */
    const order = g.chalk.cx < g.felt.cx && g.felt.cx < g.clay.cx;
    const spread = Math.max(g.chalk.cy, g.felt.cy, g.clay.cy) - Math.min(g.chalk.cy, g.felt.cy, g.clay.cy);
    report(order && spread < 4, "desktop: the numerals read 4 0 4 across", `centres ${g.chalk.cx}/${g.felt.cx}/${g.clay.cx}%, vertical spread ${spread.toFixed(2)}%`);
  } else {
    const order = g.chalk.cy < g.felt.cy && g.felt.cy < g.clay.cy;
    const spread = Math.max(g.chalk.cx, g.felt.cx, g.clay.cx) - Math.min(g.chalk.cx, g.felt.cx, g.clay.cx);
    report(order && spread < 4, "phone: the numerals stack 4 0 4", `centres ${g.chalk.cy}/${g.felt.cy}/${g.clay.cy}%, sideways spread ${spread.toFixed(2)}%`);
  }

  /* The arrow points at the mark, so it sits to its left and on its line. */
  report(
    g.arrow.right <= g.mark.left + 2 && Math.abs(g.arrow.cy - g.mark.cy) < 6,
    `${w}x${h}: the arrow sits beside the mark, pointing at it`,
    `arrow right=${g.arrow.right} mark left=${g.mark.left}, centres ${g.arrow.cy}% vs ${g.mark.cy}%`
  );

  /* And the lockup is below the numerals, not among them. */
  report(
    g.mark.top > Math.max(g.chalk.bottom, g.felt.bottom, g.clay.bottom),
    `${w}x${h}: the way home is below the numerals`,
    `mark top=${g.mark.top}, lowest numeral=${Math.max(g.chalk.bottom, g.felt.bottom, g.clay.bottom)}`
  );

  await ctx.close();
}

/* ---------------------------------------------------------------- *
 * 2. IT FLOATS — and not in lockstep.
 *
 * Noah: "Have these letters slowly move up and down so they feel floaty,
 * but aren't moving too fast." Both halves are checked: that each one
 * moves at all, and that the three are not all at the same point in the
 * same cycle, which would read as one object in three pieces.
 * ---------------------------------------------------------------- */
{
  const { ctx, page } = await open(MISSING);
  const float = await page.evaluate(async () => {
    const wraps = [...document.querySelectorAll("[data-404-glyph] > div")];
    const y = () =>
      wraps.map((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).f);
    const seen = wraps.map(() => new Set());
    const spreads = [];
    for (let i = 0; i < 90; i++) {
      const row = y();
      row.forEach((v, k) => seen[k].add(v.toFixed(2)));
      spreads.push(Math.max(...row) - Math.min(...row));
      await new Promise((r) => setTimeout(r, 100));
    }
    const travel = wraps.map((_, k) => {
      const v = [...seen[k]].map(Number);
      return +(Math.max(...v) - Math.min(...v)).toFixed(1);
    });
    return { travel, maxSpread: +Math.max(...spreads).toFixed(1) };
  });
  report(
    float.travel.every((t) => t > 6 && t < 60),
    "each numeral floats, gently",
    `travel ${float.travel.join(", ")}px over 9s`
  );
  report(float.maxSpread > 6, "they are not all in step", `widest gap between them ${float.maxSpread}px`);

  /* The arrow has its own, smaller movement. */
  const arrow = await page.evaluate(async () => {
    const el = document.querySelector("[data-404-arrow] .nc-404-arrow");
    if (!el) return null;
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      seen.add(getComputedStyle(el).transform);
      await new Promise((r) => setTimeout(r, 100));
    }
    return seen.size;
  });
  report(arrow > 3, "the arrow is animated too", `distinct transforms=${arrow}`);
  await ctx.close();
}

/* ---------------------------------------------------------------- *
 * 3. THEY CAN BE THROWN — and they come to rest.
 *
 * "Have it so the user can drag and throw the numbers if they want to."
 * The second half is the site-wide rule (see CLAUDE.md, "Everything has
 * to come to rest after a throw"): a numeral that never stops is the bug
 * that cost a day on the footer hand.
 * ---------------------------------------------------------------- */
{
  const { ctx, page } = await open(MISSING);
  const start = await page.evaluate(() => {
    const el = document.querySelector('[data-404-glyph="felt"]');
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(start.x + i * 22, start.y - i * 9);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();

  const after = await page.evaluate(async () => {
    const el = document.querySelector('[data-404-glyph="felt"]');
    const at = () => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return { x: m.e, y: m.f, r: Math.atan2(m.b, m.a) * (180 / Math.PI) };
    };
    const first = at();
    let moved = 0;
    let last = first;
    let stillFor = 0;
    const t0 = performance.now();
    let stoppedAt = null;
    while (performance.now() - t0 < 30000) {
      await new Promise((r) => setTimeout(r, 100));
      const now = at();
      const d = Math.hypot(now.x - last.x, now.y - last.y) + Math.abs(now.r - last.r);
      moved += d;
      if (d < 0.05) {
        stillFor += 100;
        if (stillFor >= 2000 && stoppedAt === null) stoppedAt = performance.now() - t0;
      } else {
        stillFor = 0;
        stoppedAt = null;
      }
      last = now;
    }
    return { moved: +moved.toFixed(1), stoppedAfterMs: stoppedAt === null ? null : Math.round(stoppedAt - 2000), bob: !!el.querySelector(".nc-404-bob") };
  });

  report(after.moved > 40, "a numeral can be dragged and thrown", `it travelled ${after.moved}px of path`);
  report(
    after.stoppedAfterMs !== null,
    "and it comes to rest",
    after.stoppedAfterMs === null ? "STILL MOVING after 30s" : `stopped after ${(after.stoppedAfterMs / 1000).toFixed(1)}s`
  );
  report(!after.bob, "the float lets go once it has been touched", `bob class still on=${after.bob}`);
  await ctx.close();
}

/* ---------------------------------------------------------------- *
 * 4. THE WAY HOME.
 * ---------------------------------------------------------------- */
{
  const { ctx, page } = await open(MISSING);
  const link = await page.evaluate(() => {
    const a = document.querySelector("[data-return-home]");
    return a && { href: a.getAttribute("href"), label: a.getAttribute("aria-label") };
  });
  report(link?.href === "/", "the mark is a link home", `href=${link?.href} label=${JSON.stringify(link?.label)}`);
  await page.click("[data-return-home]");
  await page
    .waitForFunction(() => location.pathname === "/", null, { timeout: 15000 })
    .catch(() => {});
  const path = new URL(page.url()).pathname;
  report(path === "/", "clicking it lands on the homepage", `url path=${path}`);
  await ctx.close();
}

/* ---------------------------------------------------------------- *
 * 5. THE AWAY SCREEN: down here, alive elsewhere.
 * ---------------------------------------------------------------- */
const AWAY_ENABLED = /AWAY_SCREEN_ENABLED\s*=\s*true/.test(
  readFileSync(new URL("../src/lib/awayScreen.ts", import.meta.url), "utf8")
);

for (const [path, want] of [[MISSING, false], ["/", AWAY_ENABLED]]) {
  const label = path === "/" ? (AWAY_ENABLED ? "home (control)" : "home (paused)") : "404";
  const { ctx, page, errs } = await open(path);

  // Leaving: blur the window and wait out the debounce.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.waitForTimeout(LEAVE_DELAY_MS + 2500);
  const onLeave = await away(page);
  report(onLeave === want, `${label}: away screen on leaving`, `shown=${onLeave} (want ${want})`);

  // Idle: touch nothing at all until the threshold is well past.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.mouse.move(640, 430);
  await page.waitForTimeout(IDLE_MS + 6000);
  const onIdle = await away(page);
  report(
    onIdle === want && !errs.length,
    `${label}: away screen when idle ${(IDLE_MS / 1000) | 0}s+`,
    `shown=${onIdle} (want ${want})`
  );
  await ctx.close();
}

await browser.close();
console.log(
  fails ? `\n  ${fails} FAILED` : "\n  the 404 floats, throws, comes to rest, and hands back the way home"
);
process.exit(fails ? 1 : 0);
