import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const [W,H] = (process.env.SIZE||"844x390").split("x").map(Number);
for (const route of (process.env.ROUTES||"/socal-earth").split(",")) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto(`${process.env.QA_BASE}${route}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(5000);
  const r = await p.evaluate(() => {
    /* INK, not the box: the home mark is a glyph in a padded link and the
       title is a text node with side bearings, so comparing element boxes
       would invent an overlap or miss a real one. Paint each into a canvas
       and read the first and last opaque column. */
    const inkX = (el) => {
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter((q) => q.width > 0);
      if (rects.length) return [Math.min(...rects.map(q=>q.left)), Math.max(...rects.map(q=>q.right))];
      return [r.left, r.right];
    };
    const mark = document.querySelector("a[href='/'] , .js-home-mark");
    const title = document.querySelector("h1");
    return {
      markBox: mark ? [Math.round(mark.getBoundingClientRect().left), Math.round(mark.getBoundingClientRect().right), Math.round(mark.getBoundingClientRect().top), Math.round(mark.getBoundingClientRect().bottom)] : null,
      markInk: mark ? inkX(mark).map(Math.round) : null,
      titleInk: title ? inkX(title).map(Math.round) : null,
      titleTop: title ? Math.round(title.getBoundingClientRect().top) : null,
      gridMargin: getComputedStyle(document.documentElement).getPropertyValue("--grid-margin"),
      symLeft: getComputedStyle(document.documentElement).getPropertyValue("--header-symbol-left"),
    };
  });
  console.log(route.padEnd(22), JSON.stringify(r));
  await p.close();
}
await b.close();
