/* The clay cursor, rendered from Noah's artwork at the two sizes a browser
 * can ask for. Rerun this if the source art changes:
 *
 *     node tools/cursor/build-cursor.mjs
 *
 * A cursor image is PNG, not WebP: Safari will not take a WebP cursor, and
 * a cursor that silently falls back to the system arrow on one browser is
 * worse than no custom cursor at all. Chrome also ignores any cursor image
 * over 128px, which is why 40 and 80 are the only two sizes here.
 *
 * It prints the HOTSPOT — the pixel the click actually lands on — measured
 * from the art rather than guessed: the topmost row of ink, and the middle
 * of that row's stroke. That is the point of the arrow. Put the numbers it
 * prints into `--nc-cursor` in globals.css.
 */
import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, "arrow-red-source.webp");
const OUT = path.join(here, "..", "..", "public", "assets", "cursor");
const HEIGHTS = [40, 80]; // 1x and 2x; the CSS size is the first

/* Trim the transparent margin so the art's own ink box IS the cursor's box
 * — the hotspot is then a small number near the corner rather than an
 * offset into empty space that changes whenever the art is re-exported. */
const trimmed = await sharp(SRC)
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 10 })
  .toBuffer({ resolveWithObject: true });

const { width: tw, height: th } = trimmed.info;
console.log(`source trimmed to ${tw}x${th}`);

for (const h of HEIGHTS) {
  const w = Math.round((tw / th) * h);
  const file = path.join(OUT, `arrow-red-${h}.png`);
  await sharp(trimmed.data).resize(w, h, { fit: "fill" }).png({ compressionLevel: 9 }).toFile(file);
  console.log(`  ${path.basename(file)}  ${w}x${h}`);
}

/* The tip, read off the 1x render's own alpha. */
const small = await sharp(path.join(OUT, `arrow-red-${HEIGHTS[0]}.png`))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const { width: sw, height: sh } = small.info;
const at = (x, y) => small.data[(y * sw + x) * 4 + 3];
let hot = null;
for (let y = 0; y < sh && !hot; y++) {
  const xs = [];
  for (let x = 0; x < sw; x++) if (at(x, y) > 60) xs.push(x);
  if (xs.length) hot = [Math.round((xs[0] + xs[xs.length - 1]) / 2), y];
}
console.log(`hotspot ${hot[0]} ${hot[1]}  (cursor: url(...) ${hot[0]} ${hot[1]})`);
