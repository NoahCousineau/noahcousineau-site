/**
 * The short video that stands for each project in the home grid.
 *
 * 2026-11-27, Noah: "people aren't seeing my work soon enough. I want to
 * incorporate my work on the home screen... When the user scrolls over a
 * project grid space, I want the corresponding video to play without
 * sound." On a phone, where there is no hover, "the videos will be
 * constantly playing."
 *
 * These are NOT the files the project pages play. Those are the full
 * exports — 155MB between the five, every one 1080p or 4K at 4-10 Mbps —
 * and a grid that plays all of them would be unusable on a phone and would
 * leave a desktop hover staring at nothing for several seconds while the
 * first frame arrived. These are muted loops cut from the same sources by
 * `tools/build-grid-loops.mjs`, about 1MB each, and that tool's header
 * explains how each in/out point was chosen.
 *
 * SERVED FROM THE REPO, not the Vercel Blob store. `videoSrc()` only
 * rewrites paths under `/videos/`, so an `/assets/` path is served by the
 * site itself — which at this size is cheaper than the round trip and means
 * a new loop ships with a deploy instead of needing an upload and a token.
 * The heavy originals stay where they are.
 *
 * KEYED BY REAL PROJECT SLUG, like PROJECT_OBJECTS. The grid calls the
 * more-work tile "other", which is a display id and not a route; that
 * translation happens at the grid.
 */

export type GridLoop = {
  /** The muted loop. Served from /public, not the video CDN. */
  src: string;
  /**
   * First frame, as a still.
   *
   * The videos are `preload="none"` so that a desktop visitor who never
   * hovers a tile, and a phone showing one tile at a time, pay for nothing
   * they do not watch. That means there is no frame to show until playback
   * is asked for, and a reader who has asked for reduced motion never asks
   * for it at all — so the tile needs a picture of its own.
   */
  poster: string;
  /**
   * `object-position` for the DESKTOP cell, where the type is big enough to
   * read. Centred when unset, which is right for five of the five.
   *
   * Not applied on a phone. The phone cell is 1.41:1 against the desktop's
   * 1.75:1, so it crops far more off the sides, and biasing it as well would
   * throw away a third of the frame to protect lettering that is a few
   * pixels tall at 360px wide. The composition is what survives at that
   * size, so a phone always centres.
   */
  desktopPosition?: string;
};

const DIR = "/assets/home/grid-loops";

const loop = (slug: string, desktopPosition?: string): GridLoop => ({
  src: `${DIR}/${slug}.mp4`,
  poster: `${DIR}/${slug}.jpg`,
  ...(desktopPosition ? { desktopPosition } : {}),
});

export const GRID_LOOPS: Record<string, GridLoop | undefined> = {
  "sprouts-farmers-market": loop("sprouts-farmers-market"),
  "corita-art-center": loop("corita-art-center"),
  "socal-earth": loop("socal-earth"),
  /* FLUSH RIGHT, not centred. This is the one source wider than the cell
     (1200x630, 1.91:1, against the cell's 1.82:1), so `object-cover` takes
     2.20% off each side — and the right 2.20% is the sponsor lockup. Checked
     by rendering the crop rather than reasoning about it: centred, the frame
     reads "CaLART", and OTIS loses the O from all three of its lines, so it
     says "TIS C LLEGE F ART AND DESIGN". Anchoring right spends the whole
     overflow on the left instead, where it trims the outer edge of the
     yellow panel and nothing else.

     The figure was 4.15% a side when the cells stopped at the grid's
     margin; they reach the window now, so the cell is wider, closer to
     this clip's own shape, and less is lost either way. The anchor still
     earns its place — 2.20% is still the lockup. */
  "cultural-olympiad-poster": loop("cultural-olympiad-poster", "100% 50%"),
  "more-work": loop("more-work"),
  /* Animated for this grid on 2026-11-27, after a search of the machine
     found no Valley Strong footage of any kind. It is the Home Loans
     identity: one house facade whose roof cycles through the style
     guide's shingle treatments, the roofline morphing between each.

     The one source here that was authored as a loop, so it ships whole
     and takes no crossfade — see its entry in tools/build-grid-loops.mjs
     for the seam measurement that settled that. Centred: the facade is
     symmetrical and the frame is already the cell's shape. */
  "valley-strong-credit-union": loop("valley-strong-credit-union"),
};

/** The loop for a grid tile, taking the grid's display id for more-work. */
export function gridLoopFor(slug: string): GridLoop | undefined {
  return GRID_LOOPS[slug === "other" ? "more-work" : slug];
}
