/* WHICH POSES DOES THE TOPPLE RULE CALL STABLE?
 *
 * The hand can come to rest standing on its wrist near -87deg, both with
 * and without contact damping, so the question is whether the rule in
 * useThrowable's contactOverhang() considers that pose balanced (a tuning
 * problem) or merely weakly unbalanced (a torque problem). This recomputes
 * the rule offline from the artwork's own alpha channel, with the same
 * silhouette maths as lib/silhouette.ts and the same constants, and prints
 * the overhang at every angle.
 */
import sharp from "sharp";

const SRC = "public/assets/shared/pointing-hand-static-rotated.webp";
const W = 200, ALPHA = 40;
const TOPPLE_STABILITY = 0.04, TOPPLE_TIP = 0.45, TOPPLE_SETTLE_SLACK = 1.6;
const TOPPLE_ACCEL = 1600;

const meta = await sharp(SRC).metadata();
const H = Math.max(1, Math.round((meta.height / meta.width) * W));
const { data } = await sharp(SRC).resize(W, H, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const opaque = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > ALPHA;

let sumX = 0, sumY = 0, count = 0; const bx = [], by = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (!opaque(x, y)) continue;
  sumX += x; sumY += y; count++;
  if (!opaque(x-1,y) || !opaque(x+1,y) || !opaque(x,y-1) || !opaque(x,y+1)) { bx.push(x); by.push(y); }
}
const px = sumX / count, py = sumY / count;
const pts = bx.map((x, i) => [x - px, by[i] - py]);
// Andrew's monotone chain, as in lib/silhouette.ts
pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const cross = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
const lower = [], upper = [];
for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= 0) lower.pop(); lower.push(p); }
for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= 0) upper.pop(); upper.push(p); }
const hull = lower.slice(0, -1).concat(upper.slice(0, -1)).map(([x, y]) => [x / W, y / W]);

/* contactOverhang, transcribed. Gravity straight down, slack 1. */
const overhang = (deg, TOL = 0.02, TIP = TOPPLE_TIP, SLACK = TOPPLE_SETTLE_SLACK) => {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  let lowest = -Infinity;
  for (const [hx, hy] of hull) { const y = hx * sin + hy * cos; if (y > lowest) lowest = y; }
  const tol = TOL;
  let lo = Infinity, hi = -Infinity;
  for (const [hx, hy] of hull) {
    const x = hx * cos - hy * sin, y = hx * sin + hy * cos;
    if (y < lowest - tol) continue;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  const margin = Math.max(TOPPLE_STABILITY, lowest * TIP) * SLACK;
  const beyondLow = lo + margin, beyondHigh = hi - margin;
  let over = 0;
  if (beyondLow > 0 && beyondLow >= -beyondHigh) over = beyondLow;
  else if (beyondHigh < 0) over = beyondHigh;
  return { over, base: hi - lo, comHeight: lowest, margin };
};


/* SWEEP: how many poses does the rule call stable, and how violently does
   the torque flip sign between neighbouring degrees? A sign flip with a
   large torque on both sides is a trap — the pose the hand gets stuck in. */
console.log("  tol    tip   slack |  stable poses  widest stable run  worst sign-flip (deg/s^2 either side)");
for (const tol of [0.02, 0.04, 0.06, 0.10]) {
  for (const [tip, slack] of [[0.45, 1.6], [0.30, 1.6], [0.21, 1.0], [0.13, 1.6]]) {
    const over = [];
    for (let d = -180; d < 180; d++) over.push(overhang(d, tol, tip, slack).over);
    const stable = over.filter((o) => o === 0).length;
    let run = 0, best = 0;
    for (const o of over) { if (o === 0) { run++; best = Math.max(best, run); } else run = 0; }
    let worst = 0, at = 0;
    for (let i = 0; i < over.length; i++) {
      const j = (i + 1) % over.length;
      if (Math.sign(over[i]) * Math.sign(over[j]) < 0) {
        const m = Math.min(Math.abs(over[i]), Math.abs(over[j])) * 1600;
        if (m > worst) { worst = m; at = i - 180; }
      }
    }
    console.log(`  ${tol.toFixed(2)}   ${tip.toFixed(2)}   ${slack.toFixed(1)} |  ${String(stable).padStart(6)}/360   ${String(best).padStart(8)}deg   ${worst.toFixed(0).padStart(8)} at ${at}deg`);
  }
}
console.log();
console.log(`hand ${meta.width}x${meta.height}, centroid ${(px/W).toFixed(3)},${(py/H).toFixed(3)}, ${hull.length} hull points\n`);
console.log("  the poses the rule calls STABLE (overhang exactly 0):");
const stable = [];
for (let d = -180; d < 180; d++) if (overhang(d).over === 0) stable.push(d);
// collapse to runs
const runs = [];
for (const d of stable) { const last = runs[runs.length-1]; if (last && d === last[1] + 1) last[1] = d; else runs.push([d, d]); }
runs.forEach(([a, b]) => console.log(`    ${String(a).padStart(5)}..${String(b).padStart(4)}deg   (${b - a + 1} deg wide)`));
console.log(`\n  and what the torque is near the poses the hand actually rested in:`);
for (const d of [31, 33, 168, -168, -87, -85, -90, -80, -95, 2]) {
  const r = overhang(d);
  console.log(`    ${String(d).padStart(5)}deg  overhang ${r.over.toFixed(4)}W  base ${r.base.toFixed(3)}W  CoM height ${r.comHeight.toFixed(3)}W  margin ${r.margin.toFixed(3)}W` +
    `  ->  torque ${(Math.abs(r.over) * TOPPLE_ACCEL).toFixed(1)} deg/s^2`);
}

/* CANDIDATE TUNING: a sane tip angle, and a contact band that does not
   collapse to a single hull vertex. Which poses become stable, and is the
   wrist-upright pose one of them? */
for (const [tol, tip, slack, label] of [[0.02, 0.13, 1.6, "band as shipped"], [0.04, 0.13, 1.6, "band doubled"]]) {
  console.log(`\n  ${label}: tol ${tol}, tip ${tip}, slack ${slack}  (effective margin = CoM height x ${(tip*slack).toFixed(3)}, tip angle ${(Math.atan(tip*slack)*180/Math.PI).toFixed(1)}deg)`);
  const st = [];
  for (let d = -180; d < 180; d++) if (overhang(d, tol, tip, slack).over === 0) st.push(d);
  const rr = [];
  for (const d of st) { const l = rr[rr.length-1]; if (l && d === l[1]+1) l[1] = d; else rr.push([d, d]); }
  console.log(`    stable runs: ${rr.map(([a,b]) => a===b ? `${a}` : `${a}..${b}`).join("  ")}`);
  const upright = [-95,-90,-87,-85,-80].map(d => `${d}: ${overhang(d, tol, tip, slack).over.toFixed(3)}`).join("   ");
  console.log(`    wrist-upright overhang -> ${upright}`);
  const lying = [28,31,33,36,165,168,172].map(d => `${d}: ${overhang(d, tol, tip, slack).over.toFixed(3)}`).join("   ");
  console.log(`    lying-on-its-side  -> ${lying}`);
}

/* TWO REGIMES. The sweep above shows the real conflict: the wrist-stand is
 * GENUINELY balanced — a 0.35W base under a CoM 0.39W up is a 24deg tip
 * angle, steadier than the pose the hand is designed to rest in (18deg) —
 * so no single tip-angle threshold can reject it and still leave anything
 * stable. The margin has to care about whether the thing is UP ON END, not
 * only about its tip angle: lying on its side the hand's CoM sits 0.26-0.28W
 * up, on its wrist 0.39-0.40W. Ramped, not switched, so the change of
 * regime is not itself a new trap.
 */
const tallTip = (com, lo = 0.30, hi = 0.36, low = 0.13, high = 0.45) => {
  const t = Math.min(1, Math.max(0, (com - lo) / (hi - lo)));
  return low + (high - low) * t;
};
const overhang2 = (deg, TOL, SLACK = 1.6) => {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  let lowest = -Infinity;
  for (const [hx, hy] of hull) { const y = hx * sin + hy * cos; if (y > lowest) lowest = y; }
  let lo = Infinity, hi = -Infinity;
  for (const [hx, hy] of hull) {
    const x = hx * cos - hy * sin, y = hx * sin + hy * cos;
    if (y < lowest - TOL) continue;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  const margin = Math.max(TOPPLE_STABILITY, lowest * tallTip(lowest)) * SLACK;
  const bl = lo + margin, bh = hi - margin;
  let over = 0;
  if (bl > 0 && bl >= -bh) over = bl; else if (bh < 0) over = bh;
  return { over, base: hi - lo, com: lowest, margin };
};
for (const tol of [0.02, 0.04, 0.06]) {
  const over = [];
  for (let d = -180; d < 180; d++) over.push(overhang2(d, tol).over);
  const st = []; for (let d = -180; d < 180; d++) if (over[d + 180] === 0) st.push(d);
  const rr = []; for (const d of st) { const l = rr[rr.length-1]; if (l && d === l[1]+1) l[1] = d; else rr.push([d, d]); }
  let worst = 0, at = 0;
  for (let i = 0; i < over.length; i++) { const j = (i+1) % over.length;
    if (Math.sign(over[i]) * Math.sign(over[j]) < 0) { const m = Math.min(Math.abs(over[i]), Math.abs(over[j])) * 1600; if (m > worst) { worst = m; at = i - 180; } } }
  console.log(`\n  ramped margin, contact band ${tol}:  ${st.length}/360 stable, worst sign-flip ${worst.toFixed(0)} deg/s^2 at ${at}deg`);
  console.log(`    stable runs: ${rr.map(([a,b]) => a===b ? `${a}` : `${a}..${b}`).join("  ")}`);
  console.log(`    wrist-upright: ${[-95,-90,-87,-85].map(d => `${d}: ${overhang2(d,tol).over.toFixed(3)}`).join("  ")}`);
  console.log(`    on its side:   ${[31,33,36,166,168].map(d => `${d}: ${overhang2(d,tol).over.toFixed(3)}`).join("  ")}`);
}
