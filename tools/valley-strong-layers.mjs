/*
 * EACH LINE ONCE: turn Valley Strong's seven photographs into seven LAYERS.
 *
 * 2026-12-12, Noah: "Remember that the stick figure is the origin and the
 * house needs to be quickly sketched around him. Do not retrace lines.
 * Make each line only appear once."
 *
 * The seven frames are seven separate photographs of one drawing as it was
 * made, and the drawing was not clamped down between shots. Measured, the
 * ink present in frame N-1 and absent in frame N: 495, 864, 2061, 4720,
 * 3670, 3176 pixels — by frame 5 the box that ink sits in spans the whole
 * picture. Every line wobbles a few pixels per shot.
 *
 * ObjectFrames stacks a drawn object's frames and uncovers the newest
 * through a sweep, so when frame N finishes it covers frame N-1 whole —
 * including N's own, shifted copy of every line already on screen. That is
 * the retrace: a line is laid down, then laid down again a few pixels over,
 * five more times. No amount of tuning the sweep can fix it, because the
 * sweep is a clip and the lines underneath are being repainted.
 *
 * So each frame is cut down to ONLY the ink it adds, and the layers stack:
 * a line keeps the pixels it was first drawn with and nothing repaints it.
 *
 * THE DILATION IS THE WHOLE TRICK. A plain difference calls a wobbled line
 * new ink, which is the retrace again. Frame N-1's mask is grown by
 * `JITTER_PX` first, so a line that only moved is still "already there".
 * The radius was chosen by measurement, not by eye: it is the smallest at
 * which every frame's new ink is ONE stroke, matching the drawing —
 *
 *     r=0   f4 [121,142-539,458]   the whole picture: jitter everywhere
 *     r=3   f4 [121,167-539,443]   still a stray at the left wall
 *     r=6   f4 [516,167-539,429]   the right wall, and nothing else
 *
 * `EDGE_PX` then grows the result back and intersects it with the frame's
 * own ink, which returns the anti-aliased rim of the new stroke and the few
 * pixels where it meets a line already drawn. Growing back cannot
 * reintroduce the wobble: it is bounded by the new stroke's own outline.
 *
 * Run: node tools/valley-strong-layers.mjs
 * Writes public/assets/home/project-animations/valley-strong/layers/*.webp
 * and prints the `strokes` table for src/lib/projectObjects.ts.
 */
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const DIR = "public/assets/home/project-animations/valley-strong";
const OUT = `${DIR}/layers`;
const W = 700, H = 496, N = 7;
const JITTER_PX = 6;
const EDGE_PX = 3;
/** Ink: opaque enough to see, dark enough to be a pencil line. */
const INK_ALPHA = 90, INK_LUM = 150;

mkdirSync(OUT, { recursive: true });

const raws = [], masks = [];
for (let n = 1; n <= N; n++) {
  const { data } = await sharp(`${DIR}/${n}.webp`)
    .resize(W, H).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  raws.push(data);
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = data[i * 4 + 3];
    const lum = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
    m[i] = a > INK_ALPHA && lum < INK_LUM ? 1 : 0;
  }
  masks.push(m);
}

/** Chebyshev dilation, separable: a horizontal max then a vertical one. */
function dilate(m, r) {
  if (!r) return m;
  const tmp = new Uint8Array(W * H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (let k = -r; k <= r && !v; k++) { const xx = x + k; if (xx >= 0 && xx < W && m[y * W + xx]) v = 1; }
    tmp[y * W + x] = v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (let k = -r; k <= r && !v; k++) { const yy = y + k; if (yy >= 0 && yy < H && tmp[yy * W + x]) v = 1; }
    out[y * W + x] = v;
  }
  return out;
}

/** Drop anything smaller than `min` pixels — dust, not a stroke. */
function despeckle(m, min = 60) {
  const seen = new Uint8Array(W * H), keep = new Uint8Array(W * H);
  const stack = [];
  for (let s = 0; s < W * H; s++) {
    if (!m[s] || seen[s]) continue;
    const blob = []; stack.length = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(); blob.push(i);
      const x = i % W, y = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (m[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (blob.length >= min) for (const i of blob) keep[i] = 1;
  }
  return keep;
}

const box = (m) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1, y1];
};

const layerMasks = [masks[0]];
for (let n = 1; n < N; n++) {
  const prev = dilate(masks[n - 1], JITTER_PX);
  const fresh = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (masks[n][i] && !prev[i]) fresh[i] = 1;
  const core = despeckle(fresh);
  const grown = dilate(core, EDGE_PX);
  const out = new Uint8Array(W * H);
  // Grow back onto the frame's own ink, generously on alpha so the stroke
  // keeps its soft rim rather than ending in a hard cut.
  for (let i = 0; i < W * H; i++) if (grown[i] && raws[n][i * 4 + 3] > 24) out[i] = 1;
  layerMasks.push(out);
}

// Write each layer: the frame's own pixels inside its mask, clear outside.
for (let n = 0; n < N; n++) {
  const src = raws[n], m = layerMasks[n];
  const px = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (!m[i]) continue;
    px[i * 4] = src[i * 4]; px[i * 4 + 1] = src[i * 4 + 1];
    px[i * 4 + 2] = src[i * 4 + 2]; px[i * 4 + 3] = src[i * 4 + 3];
  }
  await sharp(px, { raw: { width: W, height: H, channels: 4 } })
    .webp({ quality: 92, alphaQuality: 100 }).toFile(`${OUT}/${n + 1}.webp`);
}

/* THE SWEEP, RE-MEASURED. The `dir`/`len` in projectObjects were taken from
   the raw difference, so the jitter is inside them — which is why the left
   roof claims to travel 445px when its own ink spans 325. Direction is from
   the stroke's recorded start to the far end of its ink; length is how far
   that ink actually reaches along it. */
const starts = [null, [141, 436], [128, 437], [518, 428], [44, 167], [344, 40], [330, 233]];
const names = ["figure", "floor", "left wall", "right wall", "left roof", "right roof", "smile"];
console.log("\n  layer            ink   box                      dir      len");
const rows = [];
for (let n = 0; n < N; n++) {
  let ink = 0; for (let i = 0; i < W * H; i++) ink += layerMasks[n][i];
  const b = box(layerMasks[n]);
  let line = `  ${names[n].padEnd(12)} ${String(ink).padStart(6)}   ${b ? b.join(",").padEnd(22) : "-".padEnd(22)}`;
  if (starts[n]) {
    const [sx, sy] = starts[n];
    let far = 0, fx = sx, fy = sy;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (layerMasks[n][y * W + x]) {
      const d = Math.hypot(x - sx, y - sy);
      if (d > far) { far = d; fx = x; fy = y; }
    }
    const dir = (Math.atan2(fy - sy, fx - sx) * 180) / Math.PI;
    line += ` ${dir.toFixed(1).padStart(7)}  ${Math.round(far).toString().padStart(5)}`;
    rows.push(`      { x: ${sx}, y: ${sy}, r: ${Math.round(far)}, dir: ${dir.toFixed(1)}, len: ${Math.round(far)} },`);
  }
  console.log(line);
}
console.log("\n    strokes: [\n      null,\n" + rows.join("\n") + "\n    ],\n");
