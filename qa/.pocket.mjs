/* HOW MUCH EMPTY SPACE IS AROUND THE HERO MARK, FRAME BY FRAME.
   Diagnostic for 2026-11-28: "There is still empty floating space around
   icons like the soCal Earth sun when it's at it's smallest." */
import { chromium } from "playwright-core";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.OUT || "/tmp";

/* Canvas ink boxes [x0,y0,x1,y1] per frame, from the webp alpha. */
const INK = {
  "socal-earth": { W:700, H:724, boxes:[[276,297,423,426],[221,230,479,494],[127,135,573,588],[38,38,662,685]] },
  olympics: { W:700, H:931, boxes:[[308,737,390,881],[233,656,467,881],[105,420,594,881],[77,206,622,881],[49,50,650,881]] },
  cac: { W:700, H:714, boxes:[[192,193,507,519],[135,162,564,552],[121,138,579,575],[38,38,661,675]] },
  sprouts: { W:700, H:689, boxes:[[37,37,662,652],[42,37,629,652],[132,37,640,652],[130,37,616,652],[123,37,606,652]] },
  "valley-strong": { W:700, H:496, boxes:[[276,161,399,428],[140,159,534,455],[125,145,536,456],[120,142,539,458],[43,45,535,456],[37,37,661,455],[40,38,662,456]] },
  ampersand: { W:700, H:760, boxes:[[521,577,659,720],[360,381,658,720],[134,193,658,719],[128,40,657,719],[104,58,658,720],[40,57,658,720],[56,72,658,719]] },
};

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage();
await page.setViewportSize({ width: Number(process.env.VW || 1440), height: 900 });

const slug = process.env.SLUG || "socal-earth";
const dir = process.env.DIR || slug;
await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded", timeout: 60000 });

/* WAIT FOR THE LOADING SHEET TO LIFT. The drop is anchored to the reveal,
   not to mount (see lib/pageReady), and a project page carries sixty-odd
   images, so the sheet sits there for most of its 8s cap. The first version
   of this waited for transforms to stop CHANGING — true before the physics
   has written one — and measured an empty header with the whole pile at
   (0,0). */
await page.waitForFunction(() => {
  const o = [...document.querySelectorAll("div")].filter((d) => {
    const c = getComputedStyle(d);
    return c.position === "fixed" && +c.zIndex >= 9999;
  });
  return o.length === 0 || o.every((d) => getComputedStyle(d).opacity === "0");
}, null, { timeout: 60000 }).catch(() => {});

/* Then wait for the pile to stop moving. */
await page.waitForFunction(() => {
  const arena = document.querySelector("section > div.absolute.inset-x-0.top-0");
  if (!arena) return false;
  const sig = [...arena.children].map((k) => getComputedStyle(k).transform).join("|");
  const prev = window.__sig; window.__sig = sig;
  return prev === sig && sig.includes("matrix");
}, null, { timeout: 45000, polling: 400 });
await page.waitForTimeout(400);

/* Hold still on the frame we want to look at, so the shot and the numbers
   are of the same thing. */
const WANT = Number(process.env.FRAME || 1);
await page.waitForFunction(({ dir, want }) => {
  const imgs = [...document.querySelectorAll("img")].filter((i) =>
    decodeURIComponent(i.src).includes(`project-animations/${dir}/`));
  const n = (e) => Number(decodeURIComponent(e.src).match(/\/(\d+)\.webp/)?.[1] ?? 0);
  const hit = imgs.filter((i) => n(i) === want).sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width)[0];
  return hit && getComputedStyle(hit).opacity === "1";
}, { dir, want: WANT }, { timeout: 30000, polling: 50 });

const out = await page.evaluate(({ dir, ink }) => {
  /* The sticky bar renders the same frames at 33px, so keep the WIDEST img
     per frame number — the one in the header pile. */
  const n = (e) => Number(decodeURIComponent(e.src).match(/\/(\d+)\.webp/)?.[1] ?? 0);
  const best = new Map();
  for (const i of document.querySelectorAll("img")) {
    if (!decodeURIComponent(i.src).includes(`project-animations/${dir}/`)) continue;
    const k = n(i);
    const w = i.getBoundingClientRect().width;
    if (!best.has(k) || w > best.get(k).getBoundingClientRect().width) best.set(k, i);
  }
  const imgs = [...best.keys()].sort((a, b) => a - b).map((k) => best.get(k));
  if (!imgs.length) return { error: "no hero frames found" };
  /* The rule: the header's full-width hairline. */
  const rule = [...document.querySelectorAll("div,hr")]
    .map((e) => ({ e, b: e.getBoundingClientRect() }))
    .filter((o) => o.b.height <= 3 && o.b.width > 800 && o.b.top > 200)
    .sort((a, b) => a.b.top - b.b.top)[0];
  const ruleY = rule ? rule.b.top : null;
  const rot = getComputedStyle(imgs[0]).getPropertyValue("--nc-body-rot");

  /* Everything else on the page big enough to be a pile object. */
  const others = [...document.querySelectorAll("img,svg")]
    .filter((e) => !imgs.includes(e))
    .map((e) => { const b = e.getBoundingClientRect(); return { name: decodeURIComponent(e.getAttribute("src")||e.tagName).split("/").pop(), b }; })
    .filter((o) => o.b.width > 8 && o.b.height > 8 && o.b.bottom > 100);

  if (imgs.length !== ink.boxes.length)
    return { error: `found ${imgs.length} frames, have ${ink.boxes.length} ink boxes`,
             srcs: imgs.map((i) => decodeURIComponent(i.src).split("?")[0].slice(-40)) };
  const frames = imgs.map((img, i) => {
    const r = img.getBoundingClientRect();
    const sx = r.width / ink.W, sy = r.height / ink.H;
    const [x0,y0,x1,y1] = ink.boxes[i];
    const L = r.left + x0*sx, T = r.top + y0*sy, R = r.left + (x1+1)*sx, B = r.top + (y1+1)*sy;
    const overlapY = others.filter((o) => o.b.bottom > T + 4 && o.b.top < B - 4);
    const lefts = overlapY.filter((o) => o.b.right <= L + 2).map((o) => L - o.b.right);
    const rights = overlapY.filter((o) => o.b.left >= R - 2).map((o) => o.b.left - R);
    return {
      frame: i + 1,
      visible: getComputedStyle(img).opacity === "1",
      ownBox: { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
      ink: { left: Math.round(L), top: Math.round(T), w: Math.round(R-L), h: Math.round(B-T) },
      slackInOwnBox: { left: Math.round(L-r.left), right: Math.round(r.right-R), top: Math.round(T-r.top), bottom: Math.round(r.bottom-B) },
      inkBottomToRule: ruleY == null ? null : Math.round(ruleY - B),
      gapLeft: lefts.length ? Math.round(Math.min(...lefts)) : null,
      gapRight: rights.length ? Math.round(Math.min(...rights)) : null,
    };
  });
  return { rot: rot.trim(), ruleY: ruleY && Math.round(ruleY), frames,
           neighbours: others.map((o)=>({name:o.name,left:Math.round(o.b.left),right:Math.round(o.b.right),top:Math.round(o.b.top),bottom:Math.round(o.b.bottom)})) };
}, { dir, ink: INK[dir] });

console.log(JSON.stringify(out, null, 2));
await page.screenshot({ path: `${OUT}/${slug}-f${WANT}.png`, clip: { x: 0, y: 380, width: 1440, height: 480 } });
await browser.close();
