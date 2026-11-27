#!/usr/bin/env node
/**
 * Where each animation frame's artwork actually ENDS, down the canvas.
 *
 * WHY (2026-11-27). Noah, seeing the marks animate on the project pages:
 * "now there's a lot of empty space around the icon when it's at a smaller
 * size... What I would rather have is for the icon to operate as its actual
 * size for every frame... the small flame should be on the bottom like the
 * rest of the icons. As it animates and grows, there shouldn't be any blank
 * empty space around it."
 *
 * The frames of a set all share one canvas, and the sets are registered two
 * different ways inside it. Measured here, as the gap from the ink's lowest
 * pixel to the bottom of the canvas:
 *
 *     olympics   49  49  49  49  49          base-aligned
 *     sprouts    36  36  36  36  36          base-aligned
 *     ampersand  40  39  40  40  40  39  41  base-aligned
 *     socal      297 230 135  38             CENTRE-aligned
 *     cac        194 162 138  38             CENTRE-aligned
 *
 * The flame and the apple were always going to sit on the floor. The sun and
 * the heart are the two the original build grew from their middle — "Have
 * the heart grow from the center", the sun "starting as a dot" — so at their
 * first frame they hang a third of a canvas above where the object rests,
 * which is the empty space in Noah's screenshot.
 *
 * `inkBottom` lets the renderer put every frame's ink bottom where the
 * finished frame's is, so a growing object grows up off the floor instead of
 * out from the middle of nothing.
 *
 * NOT FOR A DRAWN OBJECT. Valley Strong's frames stack — each one is the
 * drawing so far plus a new stroke — so their registration is load-bearing
 * and its own differences are real marks appearing lower down, not drift.
 * Re-seating them would pull the house apart. It is measured here for the
 * record and deliberately not used.
 *
 * Usage: node tools/project-animations/frame_baselines.mjs
 *        (prints the arrays to paste into src/lib/projectObjects.ts)
 */

import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = path.join(ROOT, "public", "assets", "home", "project-animations");

/** dir -> [frame count, drawn?], as registered in src/lib/projectObjects.ts */
const SETS = {
  sprouts: [5, false],
  cac: [4, false],
  "socal-earth": [4, false],
  olympics: [5, false],
  ampersand: [7, false],
  "valley-strong": [7, true], // measured for the record; drawn, so not applied
};

/** Alpha at or below this is treated as nothing. Anti-aliased edges of the
 *  cut-outs run a long tail, and counting them moves a bottom edge by
 *  several pixels for artwork that is not there. */
const ALPHA_FLOOR = 24;

for (const [dir, [count, drawn]] of Object.entries(SETS)) {
  const bottoms = [];
  let canvas = "";
  for (let n = 1; n <= count; n++) {
    const file = path.join(DIR, dir, `${n}.webp`);
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    canvas = `${info.width}x${info.height}`;
    let maxY = -1;
    for (let y = info.height - 1; y >= 0; y--) {
      let hit = false;
      for (let x = 0; x < info.width; x++) {
        if (data[(y * info.width + x) * info.channels + 3] > ALPHA_FLOOR) {
          hit = true;
          break;
        }
      }
      if (hit) {
        maxY = y;
        break;
      }
    }
    bottoms.push(maxY);
  }
  const spread = Math.max(...bottoms) - Math.min(...bottoms);
  const verdict = drawn
    ? "  <- DRAWN: frames stack, leave them where they are"
    : spread > 8
      ? "  <- needs re-seating"
      : "";
  console.log(
    `${dir.padEnd(14)} canvas ${canvas.padEnd(9)} inkBottom: [${bottoms.join(", ")}]` +
      `   spread ${spread}px${verdict}`
  );
}
