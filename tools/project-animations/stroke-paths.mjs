#!/usr/bin/env node
/*
 * WHERE THE PEN GOES, for a drawn object.
 *
 * `strokes` in src/lib/projectObjects.ts gives each frame of a drawn set
 * the point its new line starts from. This works out the other two numbers
 * the reveal needs — the direction the pen travels and how far — so that
 * ObjectFrames can sweep a straight edge along the stroke instead of
 * growing a disc out of its start. Noah, on the disc: "it looks like
 * frames morphing into one another... we had the icon look like each
 * individual line around the house was being drawn."
 *
 * HOW. For each frame, the ink it ADDS is everything opaque here that was
 * transparent in the frame before. That set has to be cleaned first: a
 * hand-drawn line redrawn one frame later is never pixel-identical, so the
 * edges of every existing line come back as "new". Any new pixel with old
 * ink within three pixels is therefore dropped — it is anti-aliasing, not
 * a stroke. What survives is the line itself.
 *
 * The direction is then from the stroke's start to that ink's centroid,
 * which for a line drawn from one end is the line; the length is the
 * furthest the ink reaches along that direction.
 *
 *   node tools/project-animations/stroke-paths.mjs <set> [frames]
 *   node tools/project-animations/stroke-paths.mjs valley-strong 7
 *
 * It prints the `dir`/`len` pairs to paste into projectObjects.ts. It does
 * not write anything: the starts are hand-placed and the output wants
 * reading against them.
 */
import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const set = process.argv[2] ?? "valley-strong";
const count = Number(process.argv[3] ?? 7);
const dir = path.join(ROOT, "public", "assets", "home", "project-animations", set);

/* The starts, read out of projectObjects rather than copied, so this can
   never drift from what the site actually uses. */
const src = readFileSync(path.join(ROOT, "src", "lib", "projectObjects.ts"), "utf8");
const starts = [...src.matchAll(/\{\s*x:\s*(-?\d+),\s*y:\s*(-?\d+),\s*r:\s*(\d+)/g)].map((m) => ({
  x: Number(m[1]),
  y: Number(m[2]),
}));

async function alpha(n) {
  const { data, info } = await sharp(path.join(dir, `${n}.webp`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height, C: info.channels };
}

const F = [];
for (let n = 1; n <= count; n++) F.push(await alpha(n));
const { W, H, C } = F[0];
const A = (f, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : F[f].data[(y * W + x) * C + C - 1]);

console.log(`${set}: ${count} frames, ${W}x${H}\n`);
for (let i = 1; i < F.length; i++) {
  const pts = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (A(i, x, y) <= 60 || A(i - 1, x, y) > 60) continue;
      let thickening = false;
      for (let dy = -3; dy <= 3 && !thickening; dy++)
        for (let dx = -3; dx <= 3; dx++)
          if (A(i - 1, x + dx, y + dy) > 60) {
            thickening = true;
            break;
          }
      if (!thickening) pts.push([x, y]);
    }
  }
  const o = starts[i - 1];
  if (!pts.length || !o) {
    console.log(`  frame ${i + 1}: nothing new`);
    continue;
  }
  let cx = 0;
  let cy = 0;
  for (const [x, y] of pts) {
    cx += x;
    cy += y;
  }
  cx /= pts.length;
  cy /= pts.length;
  const m = Math.hypot(cx - o.x, cy - o.y);
  const d = { x: (cx - o.x) / m, y: (cy - o.y) / m };
  let len = 0;
  for (const [x, y] of pts) {
    const t = (x - o.x) * d.x + (y - o.y) * d.y;
    if (t > len) len = t;
  }
  console.log(
    `  frame ${i + 1}: dir: ${((Math.atan2(d.y, d.x) * 180) / Math.PI).toFixed(1)}, len: ${Math.round(len)},` +
      `   (start ${o.x},${o.y} — ${pts.length} new px)`
  );
}
