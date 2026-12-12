/*
 * THE SKETCH, FRAME BY FRAME AS IT PLAYS.
 *
 * Shoots the mark at a fixed cadence from the moment it starts drawing and
 * lays the shots out in a strip, so "does each line appear once, in order"
 * is answered by looking rather than by a statistic. ROUTE, EVERY, SHOTS.
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import sharp from "sharp";
const OUT = process.env.OUT || "/private/tmp/claude-501/-Users-noahcousineau-Desktop-Freelance-Portfolio-Site/84bd8995-ae70-47d5-9d1a-a54560bdddd3/scratchpad/vs";
mkdirSync(OUT, { recursive: true });
const ROUTE = process.env.ROUTE || "/valley-strong-credit-union";
const EVERY = Number(process.env.EVERY || 180);
const SHOTS = Number(process.env.SHOTS || 20);
const TAG = process.env.TAG || "sketch";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const p = await b.newPage({ viewport: { width: 1512, height: 950 }, deviceScaleFactor: 1 });
await p.goto(`${process.env.QA_BASE || "http://localhost:3200"}${ROUTE}`, { waitUntil: "domcontentloaded" });
// Wait for the mark to land and the opening hold to run out.
await p.waitForTimeout(Number(process.env.WAIT || 9000));
/* The mark is the only element on the page carrying a layer image, so
   find it by its src and climb to the box the physics moves. */
const box = await p.evaluate(() => {
  const img = [...document.querySelectorAll("img")].find((im) =>
    /project-animations/.test(decodeURIComponent(im.currentSrc || im.src)));
  if (!img) return null;
  const r = img.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
if (!box) { console.log("no mark found"); await b.close(); process.exit(1); }
const shots = [];
for (let i = 0; i < SHOTS; i++) {
  shots.push(await p.screenshot({ clip: { x: Math.max(0, box.x - 40), y: Math.max(0, box.y - 40),
    width: Math.min(1512, box.width + 80), height: Math.min(900, box.height + 80) } }));
  await p.waitForTimeout(EVERY);
}
await b.close();
const cols = Number(process.env.COLS || 5), rows = Math.ceil(shots.length / cols);
const meta = await sharp(shots[0]).metadata();
const SCALE = Number(process.env.SCALE || 2);
const w = Math.round(meta.width / SCALE), h = Math.round(meta.height / SCALE);
const tiles = [];
for (let i = 0; i < shots.length; i++) {
  tiles.push({ input: await sharp(shots[i]).resize(w, h).png().toBuffer(),
    left: (i % cols) * (w + 6), top: Math.floor(i / cols) * (h + 6) });
}
await sharp({ create: { width: cols * (w + 6), height: rows * (h + 6), channels: 4, background: "#e8e8e8" } })
  .composite(tiles).png().toFile(`${OUT}/${TAG}.png`);
console.log(`${OUT}/${TAG}.png  —  ${shots.length} shots, ${EVERY}ms apart`);
