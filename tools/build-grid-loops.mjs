#!/usr/bin/env node
/**
 * Build the home grid's hover/ambient loops.
 *
 * WHY THESE EXIST (2026-11-27). The home grid now plays each project's own
 * video — on hover on a desktop, continuously on a phone. The source files
 * are the full-quality cuts that the project pages play, and they are far
 * too heavy for a grid of six: 155MB between them, every one 1080p or 4K at
 * 4-10 Mbps. A phone asked to play five of those at once would pull the
 * whole lot. These are small, muted, silent loops cut from the same
 * sources — a couple of MB each — and they live in the REPO under
 * public/assets rather than in the Vercel Blob store, because at this size
 * they cost less than one of the project pages' images and `videoSrc()`
 * only rewrites paths under /videos/, so an /assets/ path is served from
 * the site itself with no CDN upload and no token.
 *
 * The full-quality originals are untouched; the project pages still play
 * those.
 *
 * CHOOSING THE SEGMENT. Each `in`/`out` below was chosen by looking at the
 * footage, not by eye-balling a timestamp:
 *
 *  - A contact sheet of every source was rendered and read, so the window
 *    shows the part of the piece worth showing (the Nasdaq tower cycling
 *    its campaign frames; Corita's colour collage rather than the black
 *    leader; the thesis artwork rather than the fifteen static seconds of
 *    a man on a chair that close the film).
 *  - `more-work` is a montage with hard cuts, so its window runs from one
 *    detected cut to another (ffmpeg scene detection put them at 10.4,
 *    15.2, 18.6, 21.9, 24.6, 27.2, 29.6, 32.6, 36.4, 38.1, 39.4, 42.4) and
 *    its loop seam is therefore just another cut. It takes no crossfade:
 *    dissolving between hard cuts would be the one soft edit in the piece.
 *  - Everything else is a continuous shot, so it gets a crossfade at the
 *    seam. The tail is dissolved over the head, which is what makes a clip
 *    that was never built to loop do so without a jump.
 *
 * CROPPING. Only Corita is cropped. It is the one portrait source
 * (1080x1920) and the grid cell is landscape, so shipping the full 9:16
 * frame would mean paying for pixels the cell crops away. It is cut to
 * 1.42:1 here — the PHONE cell's ratio, which is the tallest window any
 * viewport asks for — and CSS `object-cover` takes it the rest of the way
 * to the desktop cell's 1.75:1. Centred, per Noah on 2026-11-27.
 *
 * Usage:  node tools/build-grid-loops.mjs [slug ...]
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/* The untouched exports, beside the repo rather than in it. */
const SRC_DIR = path.resolve(ROOT, "..", "noahcousineau-video-originals");
const OUT_DIR = path.join(ROOT, "public", "assets", "home", "grid-loops");

/** Widest the grid cell ever renders: 918 of 1920 artboard units, so 48% of
 *  the viewport. At 2560 that is 1224px, and the hover zoom adds a little.
 *  1536 covers it without upscaling anything; no source is narrower except
 *  the two noted below, which are kept at their own width. */
const MAX_W = 1536;
/** Constant quality rather than a target bitrate: a still tile and a busy
 *  one should not be given the same number of bits. */
const CRF = 26;
const FPS_CAP = 30;
/** Poster width. A grid tile is 689px across on a 1440 desktop. */
const POSTER_W = 900;

const CLIPS = [
  {
    slug: "sprouts-farmers-market",
    src: "Sprouts_013026_Video (1).mp4",
    // The Nasdaq tower in Times Square, cycling BIG ON FRESH / HEALTHY /
    // ORGANIC. Starts just past the first frame and stops before the "NOW
    // IN NY" endcard, so the loop is the campaign and not the sign-off.
    // Both ends sit on a green frame, which is what the crossfade wants.
    in: 0.6,
    out: 9.0,
    xfade: 0.6,
  },
  {
    slug: "corita-art-center",
    src: "Corita Kent Evergreen Gif.mp4",
    // The source opens on black and holds a title card until ~8s; the
    // magenta/orange/yellow collage runs from there.
    in: 8.0,
    out: 16.0,
    xfade: 0.6,
    crop: { w: 1080, h: 760 }, // centred; see CROPPING above
    maxW: 1080, // native width — never upscale a 9:16 source
  },
  {
    slug: "cultural-olympiad-poster",
    src: "Image_FB_Cousineau_Noah_ArtCenter College of Design.mp4",
    // An 8s build, not a loop: 1.5s of black leader, then the Eiffel
    // Tower / torch / Statue of Liberty composition assembles and the
    // sponsor logos arrive. The window starts as the first panel slides in
    // and the crossfade dissolves the finished poster back to that, so it
    // reads as the poster assembling itself again.
    in: 1.6,
    out: 7.2,
    xfade: 0.6,
    maxW: 1200, // native width
  },
  {
    slug: "socal-earth",
    src: "SoCal Earth Looping Animation - Long - With Sound.mp4",
    // One continuous vertical scroll down through the illustrated state:
    // sky, highway, forest, beach, ocean, seabed, and back to the mark.
    // This window is the busiest stretch of the journey — the car-filled
    // highway into the forest and down to the shore.
    //
    // It is NOT the opening. Starting on the brand mark reads well as an
    // argument and badly on screen: the scroll has barely moved six
    // seconds in, so the tile looks like a still of the logo. Checked by
    // rendering the cut, not by reasoning about it.
    //
    // The near-black seabed around 39s scores a "perfect" seam for the
    // wrong reason — consecutive frames of almost nothing differ by almost
    // nothing — which is why the seam score alone does not choose these.
    in: 11.5,
    out: 20.0,
    xfade: 0.6,
  },
  {
    slug: "more-work",
    src: "Final Thesis Video.mp4",
    // Cut to cut (24.6 -> 32.6): the hand-lettered "Forced Perspective"
    // title, the Dunkin' gallery, the red lip print. No crossfade; see
    // CHOOSING THE SEGMENT.
    //
    // IT MUST NOT OPEN ON THE AMAZON SHOT. The window used to start at
    // 21.9, on the swoosh painted across a black tapestry — a fine frame in
    // the middle of a montage and a bad one to be the tile's poster, which
    // is what the first frame becomes. Noah: "When the video first loads
    // all we see is black. Let's have this start at a different and more
    // graphic point, maybe where the Forced Perspective poster is being
    // shown." So it opens on the rope lettering instead and takes in the
    // next cut to keep its length.
    in: 24.6,
    out: 32.6,
    xfade: 0,
  },
  {
    slug: "valley-strong-credit-union",
    src: "Valley Strong Home Animation.mp4",
    // Noah animated this for the grid (2026-11-27), after the earlier search
    // turned up no Valley Strong footage anywhere on the machine. It is the
    // Home Loans identity: one house facade whose roof cycles through the
    // shingle treatments from the style guide — asphalt, barrel tile,
    // S-tile, scallop — the roofline morphing between each.
    //
    // THE WHOLE PIECE, AND NO CROSSFADE. Unlike every other source here,
    // this one was built as a loop, so there is no window to choose: 0 to
    // 8.01 is all 240 frames. The seam was measured rather than trusted —
    // last frame against first, in mean grey levels off a 160x90
    // reduction: the step is 5.8, where the piece's own morph frames step
    // up to 7.1 and its holds step 0.0. So the wrap lands inside the
    // animation's own vocabulary and reads as one more morph, which is why
    // it takes no crossfade. A crossfade would be actively wrong here: it
    // would dissolve the scallop roof over the asphalt one and turn the
    // sharpest morph in the piece into a ghost.
    in: 0,
    out: 8.01,
    xfade: 0,
  },
];

function run(args) {
  execFileSync(ffmpegPath, ["-nostdin", "-v", "error", ...args], { stdio: ["ignore", "inherit", "inherit"] });
}

const only = process.argv.slice(2);
mkdirSync(OUT_DIR, { recursive: true });

for (const clip of CLIPS) {
  if (only.length && !only.includes(clip.slug)) continue;
  const src = path.join(SRC_DIR, clip.src);
  if (!existsSync(src)) {
    console.error(`!! missing source for ${clip.slug}: ${src}`);
    continue;
  }
  const dur = clip.out - clip.in;
  const maxW = clip.maxW ?? MAX_W;

  /* Scale down only — `min(iw,W)` leaves a narrower source alone — and keep
     both dimensions even, which yuv420p requires. */
  const chain = [];
  if (clip.crop) chain.push(`crop=${clip.crop.w}:${clip.crop.h}`);
  chain.push(`scale='min(${maxW},iw)':-2:flags=lanczos`);
  chain.push(`fps=${FPS_CAP}`);
  chain.push("setsar=1");
  const pre = chain.join(",");

  let filter;
  if (clip.xfade > 0) {
    /* Dissolve the tail over the head. xfade plays its first input, then
       crossfades into the second starting at `offset`, so feeding it
       [tail][head+rest] with offset 0 yields a clip whose first `xfade`
       seconds are the old ending becoming the new beginning — and whose
       own end therefore runs straight back into its own start. Output is
       `dur - xfade` long. */
    const bodyEnd = dur - clip.xfade;
    filter =
      `[0:v]${pre},split=2[a][b];` +
      `[a]trim=0:${bodyEnd.toFixed(3)},setpts=PTS-STARTPTS[body];` +
      `[b]trim=${bodyEnd.toFixed(3)}:${dur.toFixed(3)},setpts=PTS-STARTPTS[tail];` +
      `[tail][body]xfade=transition=fade:duration=${clip.xfade}:offset=0,format=yuv420p[v]`;
  } else {
    filter = `[0:v]${pre},format=yuv420p[v]`;
  }

  const outMp4 = path.join(OUT_DIR, `${clip.slug}.mp4`);
  run([
    "-ss", String(clip.in),
    "-t", String(dur),
    "-i", src,
    "-filter_complex", filter,
    "-map", "[v]",
    "-an", // muted at the file level, not just in the markup
    "-c:v", "libx264",
    "-profile:v", "high",
    "-preset", "slow",
    "-crf", String(CRF),
    "-movflags", "+faststart",
    "-y", outMp4,
  ]);

  /* A poster for the tile to show before the video has loaded, and for the
     readers who never trigger it: `preload="none"` means the first frame is
     not there until something asks for it, and reduced-motion readers are
     never going to ask.

     Deliberately smaller than the video. Unlike the loops, EVERY poster is
     fetched on every visit to the home page, and a tile is 689px wide on a
     1440 desktop and 360 on a phone — so this is sized for the tile, not for
     the video. At the video's own 1536 the photographic Sprouts frame came
     to 220KB by itself, more than the entire Corita loop. */
  const outJpg = path.join(OUT_DIR, `${clip.slug}.jpg`);
  run([
    "-i", outMp4,
    "-frames:v", "1",
    "-vf", `scale='min(${POSTER_W},iw)':-2:flags=lanczos`,
    "-q:v", "6",
    "-y", outJpg,
  ]);

  const mb = (p) => (statSync(p).size / 1048576).toFixed(2);
  console.log(
    `${clip.slug.padEnd(26)} ${(dur - clip.xfade).toFixed(1)}s  ${mb(outMp4).padStart(5)} MB mp4  ${mb(outJpg)} MB poster`
  );
}
