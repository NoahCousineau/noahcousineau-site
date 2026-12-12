/*
 * TEXT THAT IS WIDER THAN THE BOX IT WAS MEASURED INTO.
 *
 * The home grid's discipline line is `whitespace-nowrap` inside a width
 * measured off the longest string at the artboard size — so raising its
 * floor can push it out of its own column without the page overflowing.
 * Compares each element's scrollWidth against its clientWidth.
 */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE;
const [W, H] = (process.env.SIZE || "844x390").split("x").map(Number);
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const route of (process.env.ROUTES || "/").split(",")) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  const rows = await p.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("*")) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
      if (!own) continue;
      const over = el.scrollWidth - el.clientWidth;
      if (over <= 1) continue;
      const cs = getComputedStyle(el);
      if (cs.overflowX === "auto" || cs.overflowX === "scroll") continue;
      out.push(`${String(over).padStart(4)}px over  ${parseFloat(cs.fontSize).toFixed(1)}px  ${cs.whiteSpace.padEnd(8)} "${own.slice(0, 40)}"`);
    }
    return out;
  });
  console.log(`\n=== ${route} @ ${W}x${H} ===`);
  console.log(rows.length ? rows.join("\n") : "  every line fits its box");
  await p.close();
}
await b.close();
