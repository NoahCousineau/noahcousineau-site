/* The ID card's box at first paint and after settling — they must match,
   which is the whole point of .proj-idbox being a media query. */
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const [W, H] of [[390, 844], [1512, 900]]) {
  for (const slug of ["socal-earth", "sprouts-farmers-market"]) {
    const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    await p.goto(`${process.env.QA_BASE}/${slug}`, { waitUntil: "commit" });
    const read = () =>
      p.evaluate(() => {
        const el = document.querySelector(".proj-idbox");
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const t = document.querySelector(".proj-idbox-title");
        const g = document.querySelector(".proj-idbox-credits");
        return {
          card: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
          dir: cs.flexDirection,
          title: t ? getComputedStyle(t).fontSize : "-",
          cols: g ? getComputedStyle(g).gridTemplateColumns : "-",
        };
      });
    await p.waitForTimeout(400);
    const first = await read();
    await p.waitForTimeout(7000);
    const after = await read();
    const same = JSON.stringify(first) === JSON.stringify(after);
    console.log(`${String(W).padEnd(5)} ${slug.padEnd(24)} ${same ? "UNCHANGED" : "MOVED"}  ${JSON.stringify(after)}`);
    if (!same) console.log(`      first paint was ${JSON.stringify(first)}`);
    await p.close();
  }
}
await b.close();
