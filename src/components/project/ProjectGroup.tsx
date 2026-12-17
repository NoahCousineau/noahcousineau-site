import Image from "next/image";
import { InViewVideo } from "./InViewVideo";
import { YouTubeFacade } from "./YouTubeFacade";
import { Stage } from "@/components/Stage";
import StackedSection from "./StackedSection";
import { videoSrc } from "@/lib/videoSrc";

/*
 * ProjectGroup — one repeating "chunk" of project content: an italic
 * descriptor at the top, then one or more rows of media divided by black
 * lines, repeating down the page. This is the piece that repeats for
 * every project ("Times Square Advertisement", "Southern California
 * Campaign", etc. on Sprouts) and is the reusable heart of the template.
 *
 * WIDTH: the grid matches the homepage's project grid width exactly —
 * both use the shared px-(--gutter) + mx-auto max-w-(--maxw) container
 * (see components/home/Projects.tsx), so the two grids line up.
 *
 * GAP TREATMENT (measured directly off the artboard, refined per Noah's
 * feedback): rows whose cells are meant to look like individual "posters"
 * sitting side-by-side (e.g. the 4-up Garden Grove/Newport/etc. row) get
 * a real gap between cells — ~48u white space with a thin ~9u black
 * hairline centered in it. The same 48u is also used as padding above,
 * below, and on both outer sides of the whole row (matting it like a
 * framed strip) — per Noah's ask for equal space above/below the row;
 * the posters shrink slightly as a natural consequence of that inset.
 * Rows that are meant to read as one continuous strip (e.g. the wide
 * "NOWHERE ELSE" banner, which is a single image) just pass one cell and
 * get no internal gap by construction. Opt in per-row via `gapped`.
 *
 * SECTION SPACING (round: fixed the "unexpected gap" bug): this used to
 * use `py-[8vh]` (viewport-height-relative) above/below each group's
 * <section>. That's a moving target — on tall monitors 8vh is a much
 * bigger gap in real pixels than what the grid-editor tool's fixed-height
 * preview showed, so what looked snug in the editor could show up as a
 * big empty-looking gap on the real site. Switched to a fixed `--u`-unit
 * value (SECTION_PADDING_UNITS) so the gap scales with the page's own
 * artboard unit system exactly like everything else, and the editor tool
 * was updated to render that same padding in its preview so what Noah
 * builds there matches production 1:1.
 *
 * TITLE CASE (round): descriptors now render exactly as typed — no more
 * forced lowercase via CSS. Write section titles in Title Case in the
 * content data going forward (e.g. "Times Square Advertisement").
 *
 * IMAGE QUALITY (round): bumped Next/Image `quality` from the default 75
 * to 90 for grid cells — a "happy medium" per Noah's request. Not full
 * source resolution (would bloat page weight for web delivery) but
 * noticeably crisper than the default, since some images were reading as
 * fuzzy/pixelated at default compression.
 *
 * SHRINK / SCALE (round): cells can now carry an optional `scale`
 * (10–100, percent) to shrink the media within its cell's bounding box
 * without changing the row's grid footprint — the image/video renders
 * smaller and centered, with the cell's own background color filling the
 * rest, instead of being forced to fill 100% of the box via object-cover.
 */
export type MediaCell =
  | {
      type: "image";
      file: string;
      alt?: string;
      w?: number;
      h?: number;
      scale?: number;
      /** Ignore `scale` on phones, rendering the media at the cell's full
       *  width. 2026-08-29, Noah, on the Cultural Olympiad poster section:
       *  "let's scale the first image to be as wide as the second image" —
       *  a 94% inset that frames the poster on a desktop just reads as a
       *  misaligned edge once the row is one column wide. */
      phoneUnscaled?: boolean;
      colWidth?: number;
      fit?: boolean;
      cropAspect?: string;
      objectFit?: "cover" | "contain";
      shadow?: boolean;
      /** Flip pure-black artwork to white in dark mode — see the
       *  `.invert-on-dark` note in globals.css. Only for flat black-on-
       *  transparent marks (a logo, a wordmark); real photography has its
       *  own background and would invert into something broken. */
      invertOnDark?: boolean;
      /** Per-cell background override, for a cell whose own transparency
       *  needs to stay one fixed colour rather than following the group's
       *  `bgColor` (which is usually --color-paper, and flips with theme).
       *  2026-08-23, Noah, on a cutout brain photo with real transparent
       *  margin: "In dark mode it has a black background and it makes it
       *  stand out too much... add a white background." A literal colour,
       *  not a token — it must NOT flip to black in dark mode, which is
       *  the entire problem being fixed. */
      bgColor?: string;
    }
  | { type: "video"; src: string; aspect?: string; scale?: number; colWidth?: number; fit?: boolean; objectFit?: "cover" | "contain"; phoneUnscaled?: boolean; silent?: boolean }
  | { type: "youtube"; id: string; poster?: string; aspect?: string; scale?: number; colWidth?: number; phoneUnscaled?: boolean };

export type MediaRow = {
  cells: MediaCell[];
  /** Aspect ratio applied to every cell in the row, e.g. "3/4", "16/9". */
  aspect?: string;
  /** True for rows of separate "poster" cells that need a visible gap +
   * hairline between them, per the artboard (e.g. the 4-up campaign row). */
  gapped?: boolean;
  /** Draw the hairline divider between this row's cells. Default true.
   *
   *  2026-12-16, Noah, of the two pink inserts under the "best brunch"
   *  zine: "let's NOT have a vertical line in between the pink insert,
   *  it's a bit redundant." They are two sheets of flat magenta with a
   *  white gap down the middle — the gap already divides them, and a rule
   *  inside it is a line drawn on a line. Set `"seam": false` on the row.
   *
   *  A row flag and not a cell one: a divider belongs to the pair either
   *  side of it, so there is no sensible answer for "off on this cell and
   *  on for its neighbour". Honoured by gapped and plain rows alike. */
  seam?: boolean;
  /** Reclaim most of the phone grid margin for this row, so its media runs
   *  nearer the edges of the screen. 2026-08-29, Noah, on the Cultural
   *  Olympiad: "work to increase the poster size on the mobile version."
   *
   *  A row flag rather than a wider `--grid-margin`, because that margin is
   *  load-bearing: it is what keeps grid content out from under the fixed C
   *  and toggle in the top corners. Widening one row well down the page costs
   *  nothing there. */
  phoneWide?: boolean;
  /**
   * PHONE ONLY: how much of the SCREEN this row should span, as a
   * percentage, and what shape its cells should be while it does.
   *
   * 2026-11-28, Noah, on the Cultural Olympiad page: "let's increase the
   * size of the first poster image so it takes up 90% of the width of the
   * screen. Please do the same for the animation as well. This will only
   * be on mobile."
   *
   * The poster was already in a row 93% of the screen wide — and painting
   * at 38% of it. Its row is a landscape composition from the desktop
   * artboard (974/592.88) and the poster itself is portrait (281x415), so
   * once a phone collapsed the row to one column `object-contain` fitted
   * the poster by HEIGHT and left two thirds of the row empty either side.
   * `phoneAspect` gives the cell the media's own shape on a phone, which
   * is what lets it fill the width; `phoneWidthPct` sets how much of the
   * screen that width is.
   *
   * The margin is worked out from the grid's own 250-unit side margin
   * rather than written as a width, so the row stays part of the grid
   * instead of becoming a thing positioned against the viewport —
   * `phoneWide` does the same, at a fixed 93%.
   */
  phoneWidthPct?: number;
  phoneAspect?: string;
};

const GAP_UNITS = 48; // measured off the artboard's poster-row seam
// Divider-line thickness: fixed at 8 --u artboard units everywhere on
// project pages (2026-08-16l, per Noah's explicit ask: "Ensure that
// EVERY grid line that is used on the projects are all the same exact
// thickness. Let's assign a thickness of 8u for now.")
// BUGFIX (2026-08-16j, superseded 2026-08-16l): this hairline used to be
// sized via `calc(var(--u) * 9)`, a container-query-based unit, while
// every other divider line on the page (Rule(), borderLeft) used
// `var(--rule-weight)`, a viewport-width-based clamp. Those are two
// different reference frames (--u tracks this component's own container
// width; --rule-weight tracks the browser's viewport width) that only
// happen to match at one specific width and diverge everywhere else —
// causing "gapped" rows (e.g. Corita's 3-up Instagram card row) to
// render a visibly different line thickness than every other row on the
// same page, and the mismatch amount to shift as the window is resized.
// 2026-08-16l unifies this further: ALL grid lines (Rule(), the gapped-row
// hairline, and the non-gapped row's borderLeft) now use the exact same
// `calc(var(--u) * RULE_WEIGHT_UNITS)` formula — no separate CSS token at
// all, so there is no possibility of two different reference frames ever
// diverging again. Every line on every project page is driven by one
// single number in one single place.
export const RULE_WEIGHT_UNITS = 8;
export const RULE_WEIGHT_CSS = `calc(var(--u) * ${RULE_WEIGHT_UNITS})`;
// Grid width — the --u-unit left/right margin on the project-page grid
// section, which lives in globals.css as `--grid-margin` so a media query can
// widen it for phones. THE VALUE IS NOT DUPLICATED HERE: it was, as a
// `GRID_MARGIN_UNITS = 178` constant that this file passed to the section's
// padding while the full-bleed rule under each section title read the
// variable, and on 2026-08-25 those two silently disagreed on a phone (178
// against 250) and pushed 15px of horizontal overflow into the document. One
// name, one place.
//
// Where 178 came from: originally 40u, to match the homepage project grid's
// width exactly (see components/home/Projects.tsx). Per Noah (2026-08-20):
// "decrease the width of the grid by 15%, keeping all of the grid contents
// the same" — margin increased so the grid's content width (previously
// 1920 - 2*40 = 1840u) shrinks by exactly 15% to 1564u, still centered in
// the same 1920u page: new margin = (1920 - 1564) / 2 = 178u. This grid no
// longer matches the homepage grid's width 1:1.
/*
 * PHONE (2026-08-25). Noah: "For the project grid, stack any images/videos
 * that are side by side vertically. Decrease the margin around the sides of
 * the grid to a much smaller size."
 *
 * BOTH DONE IN CSS, in globals.css, rather than through the `useIsPhone`
 * hook every other part of this pass uses. This component is a SERVER
 * component — calling a hook here fails the build outright, which is how
 * that was found — and neither change actually needs one: a column count and
 * a margin are values, not structure. The margin is a custom property this
 * file reads as `var(--grid-margin)`, and the single column is a class the
 * media query can reach (`js-project-row`).
 *
 * For the record, since the numbers live over there now: 178 units is 9.3% of
 * the width a side, which is a generous editorial margin on a desktop and
 * 36px of a 390px screen — leaving the images barely over half the phone.
 */
// Fixed vertical padding above/below every group's section — replaces the
// old viewport-relative py-[8vh], which produced gap sizes that didn't
// match the grid-editor tool's preview. See SECTION SPACING note above.
// Was 75 (= 150u total between sections). Raised to 150 on 2026-08-20 per
// Noah: "add more vertical space between sections of copy and images...
// make this more of an experience that someone scrolls through" — so the
// gap between two adjacent sections is now 300u. Flagged by Noah as
// possibly-revertible ("I might want to revert this later"), which is why
// it stays a single named constant rather than being inlined.
const SECTION_PADDING_UNITS = 150;
/* The space above and below the bar's content moved into `.proj-bar` in
   globals.css on 2026-10-19, when the bar became a centred row rather than
   a stack of title-then-rule. The phone's floor went with it, and is still
   `--section-title-top-min`. */

/* SECTION TITLE (2026-08-20, per Noah: "change the section titles to the
 * Akzidenz-Grotesk type that we've been using. I also want it smaller. the
 * titles should be sized where a 16:9 video can fully and comfortably sit
 * inside the viewport of the browser.")
 *
 * Akzidenz = --font-sans, and the italic serif treatment is dropped.
 *
 * The size was originally derived from that 16:9 constraint: with the grid
 * inset at GRID_MARGIN_UNITS a side, its content spans 1564/1920 = 0.8146
 * of the viewport width, so a 16:9 row inside it stands 0.8146 * 9/16 =
 * 0.4582 viewport-widths tall — against a 16:9 display's own 0.5625,
 * leaving ~200 artboard units of headroom for the pinned header.
 *
 * SHRUNK A FURTHER THIRD (same day, second pass — Noah: "shrink the section
 * titles down by a third"). Every term of the size clamp scaled by 2/3
 * (40 -> 26.67, 0.95rem -> 0.63rem, 3rem -> 2rem) so the reduction holds at
 * every viewport width, not just where one clamp term happens to win — the
 * same technique used for the home page's --text-descriptor cut.
 *
 * WHITE BAR THINNED (same day, third pass — Noah, pointing at a screenshot:
 * "make the top gap white bar that hosts the project title name thinner.
 * This will allow more room for the images below.") STICKY_TOP_SPACE and
 * this gap roughly halved together (34->16, 24->10). The header now
 * measures
 *   STICKY_TOP_SPACE + title + gap + rule = 16 + 26.67 + 10 + 8 = 60.67u,
 * down from 92.67u — still comfortably under the ~200u 16:9-video budget
 * this size was originally built around.
 *
 * Clamped at both ends so the title stays legible on a phone and doesn't
 * run away on an ultra-wide monitor. */
const DESCRIPTOR_SIZE_UNITS = 26.67;
/* The multiplier is a custom property so the phone can double it with a
 * media query — this is a server component and cannot read the hook. See
 * globals.css. */
export const DESCRIPTOR_SIZE_CSS =
  `clamp(0.63rem, calc(var(--u) * ${DESCRIPTOR_SIZE_UNITS} * var(--descriptor-scale)), calc(2rem * var(--descriptor-scale)))`;
// Default cell quality: 100 (Next.js maximum) — no compression.
// Source images are 1500px wide max; at 1440px grid = ~1.04x no compression.
// All images rendered at full source resolution for maximum PPI.
/* 100 -> 85 (2026-08-30). Noah: "the site is terribly clunky when in mobile."
 *
 * It was not errors. Measured on a real phone viewport against the live site,
 * one project page pulled 201MB. Quality 100 tells the optimiser to spend
 * essentially unlimited bytes defending detail no phone screen can resolve;
 * 85 is the knee of that curve, where a photograph stops getting visibly
 * better and only gets bigger. Every image on the site is a photograph or a
 * scan of physical artwork, which is exactly the content that compresses
 * well and exactly the content 100 wastes the most on. */
export const IMAGE_QUALITY = 85;

/*
 * THE `fit` CELLS WERE SHIPPING THE ORIGINALS (2026-09-03).
 *
 * Noah, on bad wifi: "I saw that some content isn't loading."
 *
 * Measured on /work/socal-earth: 11.4MB of images, and 8.5MB of it served
 * straight from /assets — full-resolution PNGs, six of them over a megabyte,
 * going to a phone at their print size. Thirty-one of the page's forty-nine
 * images had still not arrived after scrolling the whole way down on a
 * throttled connection, with zero failed requests. Nothing was broken; there
 * was simply far more to fetch than the connection could carry.
 *
 * The cause is two branches below that use a plain <img> instead of
 * next/image, and for a good reason: they let the browser size the element
 * from the file's own dimensions, which is what makes a cell's rules hug its
 * picture instead of cropping it. That reason is about LAYOUT, and it does not
 * require the original bytes — so the same markup now points at Next's
 * optimiser, which returns the same aspect ratio at a sane size. The height
 * still follows the picture; there is just far less of it to send.
 *
 * They were also eager, having no `loading` attribute at all, so the loading
 * screen sat waiting for every one of them on every project page.
 */
const OPT_WIDTHS = [640, 750, 828, 1080, 1200, 1920];
function optimised(path: string, sizes: string) {
  const at = (w: number) =>
    `/_next/image?url=${encodeURIComponent(path)}&w=${w}&q=${IMAGE_QUALITY}`;
  return {
    src: at(1920),
    srcSet: OPT_WIDTHS.map((w) => `${at(w)} ${w}w`).join(", "),
    /* The cell's real share of the row — see cellSizes. Both paths hand the
       optimiser the same figure, so a picture in a three-up row stops
       asking for a full viewport of pixels. */
    sizes,
  };
}

/**
 * ScaledMedia — renders the cell's media at a percentage of its natural
 * cell-filling size, matching the grid editor's 20–200% range exactly.
 *
 * 20–100%: shrink-and-center via width/height percentage (unchanged
 *   behavior) — the media renders smaller within the cell, centered,
 *   with the cell's background color filling the remaining space.
 * 100–200%: zoom IN via CSS transform: scale() — the media renders
 *   larger than its cell and gets cropped by the cell's `overflow:
 *   hidden`, matching how the grid editor's `applyScaleStyle()` handles
 *   zoom (transform-based, not width/height-based, since width/height
 *   percentages > 100% don't crop/zoom the same way a transform does).
 *
 * BUGFIX (2026-08-16): previously this component had `if (!scale ||
 * scale >= 100) return children` — meaning ANY scale value >= 100 was
 * silently ignored and rendered as if no scale were set at all. This
 * caused the "zoom amount doesn't reflect the JSON" symptom Noah
 * reported: the grid editor's scale slider goes up to 200% and shows
 * the zoom correctly in its own preview (which always used transform:
 * scale()), but the live site had no code path for scale > 100 at all,
 * so exported JSON with e.g. `scale: 150` rendered identically to no
 * scale being set. Fixed by adding a transform-based zoom path for the
 * 100–200% range, mirroring the editor's `applyScaleStyle()` exactly.
 */
function ScaledMedia({ scale, bgColor, phoneUnscaled, children }: { scale?: number; bgColor?: string; phoneUnscaled?: boolean; children: React.ReactNode }) {
  if (!scale || scale === 100) return <>{children}</>;
  // BUGFIX (2026-08-16k): previously this branched into two entirely
  // different layout strategies exactly at the 100% boundary — a
  // width/height-percentage shrink-and-center wrapper below 100%, and a
  // CSS transform: scale() zoom above 100%. Whenever a cell's image
  // aspect didn't exactly match its box, that discontinuity produced a
  // jarring visible "jump" in size right at 100% (99% -> small centered
  // image; 100%/101% -> ballooned to fill/crop the whole box) — reported
  // by Noah as "when you reach 100% on the zoom-in, it jumps to a massive
  // amount." Fixed to use ONE continuous mechanism (CSS transform: scale)
  // across the full 20-200% range, matching the grid editor's identical
  // fix in applyScaleStyle(). The cell's own `overflow: hidden` clips any
  // overflow above 100%, so nothing extra is needed here for the zoom-in
  // case; the `children` (an <Image>/<video> with object-fit already set
  // by the caller) is the same element being scaled the whole time.
  const clamped = Math.max(20, Math.min(200, scale));
  return (
    <div
      /* `js-scaled` lets a phone drop the transform for cells that only need
         it on a desktop — see .js-phone-unscaled in globals.css, and the
         `phoneUnscaled` cell flag that opts in. */
      className={`absolute inset-0 js-scaled${phoneUnscaled ? " js-phone-unscaled" : ""}`}
      style={{
        transform: `scale(${clamped / 100})`,
        transformOrigin: "center",
        background: bgColor || "var(--color-paper)",
      }}
    >
      {children}
    </div>
  );
}

/* WHAT THIS CELL ACTUALLY OCCUPIES, so the browser fetches a file that
 * size and not the widest one on offer (2026-11-09).
 *
 * Every cell declared `100vw` regardless of the row it was in, so each
 * image in a three-up row asked for three times the pixels it could show —
 * nine of them came down at w=3840 on a 1512 desktop. The grid's content is
 * the viewport less its two margins, and a row divides that between its
 * cells by their `colWidth` weights; below 767 every row collapses to one
 * column (globals.css), so the phone always gets the full content width.
 *
 * Rounded up, and widened by a `scale` over 100 since a scaled cell draws
 * larger than its column: under-asking shows as a soft image, over-asking
 * only costs bytes.
 *
 * TWO THINGS IT WAS NOT COUNTING (2026-12-16), both found by weighing the
 * page rather than reading it. Noah: "make sure that images are still high
 * quality but aren't making the site slower with their image size."
 *
 * 1. A GAPPED ROW IS NARROWER THAN ITS CONTENT BOX. It spends GAP_UNITS on
 *    each side and another between every pair of cells, so a two-up gapped
 *    cell is 710 units wide, not 782 — 37vw, not 41. An 11% over-ask sounds
 *    harmless and is not, because `sizes` does not buy pixels, it picks a
 *    RUNG: 41vw on a retina 1512 window asks for 1240 CSS px, which is 2480
 *    device px, which clears the 1200 rung and takes the 1920. Measured on
 *    the live page, the four spreads and the two inserts all came down at
 *    w=1920 to be painted 526 CSS px wide.
 *
 * 2. AN `objectFit: "contain"` CELL PAINTS LESS THAN ITS BOX. The zine's
 *    9-10 spread sits in a box the full width of its row and fills about
 *    half of it; the element's width is not what a reader sees. Where the
 *    cell declares its own `w`/`h` (which the renderer otherwise only uses
 *    when a row has no aspect of its own) the shortfall is exactly
 *    media-aspect / row-aspect, so it is computed rather than guessed. That
 *    one was asking w=2560 — the whole 2000px source — for 559 CSS px of
 *    picture.
 *
 * Both only ever make the number SMALLER, and both leave the rung above the
 * cell's real need: 38vw on a retina 1512 is 1148 device px against the
 * 1200 that gets fetched. Nothing is softer than it was. */
const CONTENT_VW = 82; // the grid's content box, 1564 of 1920 units
const GAP_VW = (GAP_UNITS / 1920) * 100;
function ratio(aspect: string): number {
  const [w, h] = aspect.split("/").map(Number);
  return h ? w / h : 0;
}
function cellSizes(row: MediaRow, cell: MediaCell): string {
  const weight = (c: MediaCell) => ("colWidth" in c && c.colWidth != null ? c.colWidth : 1);
  const total = row.cells.reduce((a, c) => a + weight(c), 0) || 1;
  const zoom = "scale" in cell && cell.scale ? Math.max(1, cell.scale / 100) : 1;
  const rowVw = row.gapped
    ? CONTENT_VW - GAP_VW * (2 + row.cells.length - 1)
    : CONTENT_VW;
  let cellVw = (rowVw * weight(cell)) / total;
  if (
    "objectFit" in cell &&
    cell.objectFit === "contain" &&
    "w" in cell &&
    cell.w &&
    cell.h &&
    row.aspect
  ) {
    const box = ratio(row.aspect);
    const media = cell.w / cell.h;
    if (box > media && media > 0) cellVw *= media / box;
  }
  const desktop = Math.min(100, Math.ceil(cellVw * zoom));
  /* The phone keeps the full content width: a collapsed row is one column,
     and the one cell here that paints narrower than its box on a desktop
     carries `phoneAspect`, which gives it the media's own shape and so the
     whole column. */
  const phone = Math.min(100, Math.ceil(75 * zoom));
  return `(max-width: 767px) ${phone}vw, ${desktop}vw`;
}

/** The two phone-only row variables — see `phoneWidthPct` on Row. */
function phoneRowVars(row: { phoneWidthPct?: number; phoneAspect?: string }) {
  if (!row.phoneWidthPct && !row.phoneAspect) return undefined;
  const vars: Record<string, string> = {};
  if (row.phoneWidthPct) {
    /* (1920 - 1920*pct/100) / 2 is the margin the row wants from the
       screen edge; the grid has already given it `--grid-margin`, so this
       pulls back the difference.

       THE DIFFERENCE IS TAKEN IN CSS, NOT HERE (2026-12-11). This read
       `(want - 250)`, with 250 written out as the phone's grid margin —
       the same duplicated constant that put 15px of overflow into the
       document on 2026-08-25, lying in wait for the next person to change
       the margin. `--grid-margin` is a plain number, so calc can subtract
       it, and the row now asks for its percentage of the SCREEN whatever
       the grid is doing. */
    const want = (1920 * (1 - row.phoneWidthPct / 100)) / 2;
    vars["--phone-row-margin"] = `calc(var(--u) * (${want.toFixed(2)} - var(--grid-margin)))`;
  }
  if (row.phoneAspect) vars["--phone-aspect"] = row.phoneAspect;
  return vars as React.CSSProperties;
}
function Cell({ cell, aspect, slug, bgColor, groupAlt, sizes }: { cell: MediaCell; aspect?: string; slug: string; bgColor?: string; groupAlt?: string; sizes: string }) {
  /* A cell's own `alt` wins; otherwise the section's description, which is
     true of every image in it. Empty only when neither is given, which now
     means the picture really is decorative. */
  // `in` rather than `cell.alt`: MediaCell is a union and the video member
  // has no such field, so reading it before the branch narrows is a type
  // error — one tsc catches and `next build` does not.
  const alt = ("alt" in cell && cell.alt) || groupAlt || "";
  if (cell.type === "video") {
    return (
      <div data-cell-box className="relative w-full h-full overflow-hidden bg-black" style={{ aspectRatio: cell.aspect ?? aspect ?? "16/9" }}>
        {cell.fit ? (
          <InViewVideo src={videoSrc(cell.src)} objectFit={cell.objectFit} silent={cell.silent} />
        ) : (
          <ScaledMedia scale={cell.scale} bgColor={bgColor} phoneUnscaled={cell.phoneUnscaled}>
            <InViewVideo src={videoSrc(cell.src)} objectFit={cell.objectFit} silent={cell.silent} />
          </ScaledMedia>
        )}
      </div>
    );
  }
  if (cell.type === "youtube") {
    return (
      <div data-cell-box className="relative w-full h-full overflow-hidden bg-black" style={{ aspectRatio: cell.aspect ?? aspect ?? "16/9" }}>
        <ScaledMedia scale={cell.scale} bgColor={bgColor} phoneUnscaled={cell.phoneUnscaled}>
          <YouTubeFacade
            id={cell.id}
            poster={cell.poster ?? `https://i.ytimg.com/vi/${cell.id}/maxresdefault.jpg`}
            alt={alt || "Project video"}
            sizes={sizes}
          />
        </ScaledMedia>
      </div>
    );
  }
  // Per-cell override wins over the group's own bgColor — see the note on
  // MediaCell.bgColor above.
  const effectiveBg = cell.bgColor ?? bgColor;
  return (
    <div
      className="relative w-full overflow-hidden"
      style={
        cell.fit
          ? cell.cropAspect
            ? // "Fit" mode WITH a manual crop override (`cropAspect`):
              // Noah drags a horizontal handle in the editor to trim
              // excess height off a `fit` image that renders taller than
              // its row-mates (e.g. a 3-across row where one image's
              // natural aspect is taller than the other two, leaving a
              // gap below the shorter ones). This locks the cell to the
              // chosen aspect and top-aligns an object-cover image inside
              // it, cropping only from the BOTTOM — never stretching or
              // zooming the image, and never touching cells that don't
              // have this override set (plain `fit` cells above are
              // unaffected and keep hugging their image's full natural
              // height exactly as before).
              { aspectRatio: cell.cropAspect, backgroundColor: effectiveBg || undefined }
            : // Plain "Fit" mode: the GRID adapts to the image, not the
              // other way around. We deliberately do NOT force
              // `aspectRatio` here — doing so was the bug: it locked the
              // cell to the row's declared ratio and then cropped/zoomed
              // the image to cover that box (exactly what Noah said he
              // doesn't want). Instead this wrapper has no fixed aspect
              // ratio at all; the <img> below is rendered at its OWN
              // natural aspect ratio (full width, auto height) so the
              // cell's height — and therefore the horizontal rule/divider
              // above and below it — hugs the image exactly. No
              // cropping, no zooming, no letterboxing.
              { backgroundColor: effectiveBg || undefined }
          : { aspectRatio: aspect ?? `${cell.w ?? 4}/${cell.h ?? 3}`, backgroundColor: effectiveBg || undefined, height: "100%" }
      }
      data-cell-box
    >
      {cell.fit ? (
        cell.cropAspect ? (
          // Manual crop override active: object-cover + top alignment so
          // any excess height is trimmed off the BOTTOM of the image,
          // matching the drag-down gesture in the editor (dragging the
          // handle up shortens the box, revealing less of the image's
          // bottom — never stretching the image or cropping from the top).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            {...optimised(`/assets/${slug}/${cell.file}`, sizes)}
            alt={alt}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-cover object-top${cell.invertOnDark ? " invert-on-dark" : ""}`}
            style={{ display: "block", lineHeight: 0 }}
          />
        ) : (
          // Plain <img> (not next/image `fill`) so the browser sizes the
          // element from the file's own intrinsic dimensions — width:100%
          // + height:auto means the rendered height is however tall THIS
          // image naturally is at the column's width. This is what makes
          // "the top and bottom bars fit to the image" instead of the
          // image being force-cropped into a fixed-height box.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            {...optimised(`/assets/${slug}/${cell.file}`, sizes)}
            alt={alt}
            loading="lazy"
            decoding="async"
            className={`w-full h-auto${cell.invertOnDark ? " invert-on-dark" : ""}`}
            style={{ display: "block", lineHeight: 0, boxShadow: cell.shadow ? "0 6px 18px rgba(0,0,0,0.25)" : undefined }}
          />
        )
      ) : (
        <ScaledMedia scale={cell.scale} bgColor={effectiveBg} phoneUnscaled={cell.phoneUnscaled}>
          <Image
            src={`/assets/${slug}/${cell.file}`}
            alt={alt}
            fill
            quality={IMAGE_QUALITY}
            sizes={sizes}
            // BUGFIX (2026-08-16k): object-fit must stay "contain" for ANY
            // scaled cell (scale != 100, in either direction) — see
            // ScaledMedia's comment above. Previously this flipped to
            // "cover" once scale reached 100, which combined with
            // ScaledMedia's old wrapper-swap to cause the "jump at 100%"
            // bug. Only truly unscaled cells (scale === 100 or unset) use
            // "cover" edge-to-edge fill with no transform at all — UNLESS
            // the cell explicitly requests objectFit:"contain" (used for
            // portrait/odd-aspect media in a landscape cell that must
            // show the whole frame rather than crop it).
            className={
              (cell.objectFit === "contain" || (cell.scale && cell.scale !== 100)
                ? "w-full h-full object-contain"
                : "w-full h-full object-cover") + (cell.invertOnDark ? " invert-on-dark" : "")
            }
            style={{ display: "block", lineHeight: 0 }}
          />
        </ScaledMedia>
      )}
    </div>
  );
}

function Rule() {
  return <div className="w-full" style={{ height: RULE_WEIGHT_CSS, background: "var(--color-ink)" }} />;
}

/* The anchor an in-page link uses to reach a section, from the part of its
 * name before the dash — "Forced Perspective — Graduate Thesis and Artwork"
 * becomes `forced-perspective`. The short form so the links in the copy read
 * as names rather than as slugs; unique per page, which is all an id has to
 * be, and the More Work page is checked for collisions where the links are
 * written.
 *
 * EITHER DASH (2026-11-11). The More Work section names were typed with a
 * hyphen while every page title on the site uses an em dash, so they now use
 * one too — and this split, which was looking for " - " exactly, would
 * otherwise have swallowed the whole descriptor and silently broken all six
 * in-page links in that page's own intro. Both spellings are accepted rather
 * than only the new one, so a section typed either way still resolves. */
export function sectionAnchor(descriptor: string): string {
  return descriptor
    .split(/\s[\u2014\u2013-]\s/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function ProjectGroup({
  slug,
  descriptor,
  imageAlt,
  rows,
  topGapUnits,
  bgColor,
  stackIndex = 0,
}: {
  slug: string;
  /** Italic serif label at the top of the grouping, e.g. "Times Square Advertisement". Rendered exactly as typed — write it in Title Case. */
  descriptor: string;
  /** What a screen reader hears for this section's images — see
   *  ProjectGroupData.imageAlt. */
  imageAlt?: string;
  rows: MediaRow[];
  /** Optional artboard-unit gap to render above this group (e.g. the 300u
   * gap after the statement block, only needed on the first group). */
  topGapUnits?: number;
  /** Optional background color for this group (hex color code). */
  bgColor?: string;
  /** This group's position among its page's groups. Drives the stacking
   * z-index so each section paints OVER the one before it — see the
   * STACKING SCROLL note below. */
  stackIndex?: number;
}) {

  /* STACKING SCROLL (2026-08-20, per Noah): "when the user scrolls down to
   * the section title, I want a small space above the title, the title
   * itself, and the bar immediately below it to be sticky... the content of
   * the section will vanish behind the title and bar... After that, a new
   * section will scroll up and over the old section and the process will
   * repeat. This effect will make it feel less like we're scrolling down
   * one long page, but rather that we are staying stationary and the
   * sections are the things that are scrolling."
   *
   * Refined twice more the same day: first "make sure... the old images we
   * already saw don't reappear at the top", then, after that fix
   * overcorrected, "I don't like how the section title disappears towards
   * the bottom. Make it so it's visible until the next section covers it."
   * Both are now handled by WHERE this header is placed in the tree, not by
   * any scroll math here — see the HEADER PLACEMENT note in
   * StackedSection.tsx, which is passed the header as its own `header` prop
   * specifically so it can render outside the recede-scale's transform.
   *
   * Built from two cooperating pieces:
   *
   * 1. The header (top space + descriptor + its rule) is `position: sticky;
   *    top: 0`, painted on an opaque surface. Because it's opaque, the
   *    section's own rows slide underneath and disappear behind it — "this
   *    will continue until we reach the end of the section".
   *
   * 2. Each section is opaque and carries an increasing z-index, so the
   *    NEXT section paints over the previous one — header included — as it
   *    scrolls up, rather than the two blending or the old one showing
   *    through. That's the "scroll up and over the old section" half, and
   *    it's also what makes the header disappear at exactly the right
   *    moment: the instant the next section's box actually arrives, no
   *    earlier and no later.
   *
   * Deliberately NOT done by making the whole <section> sticky: these
   * sections are far taller than the viewport, and a sticky element taller
   * than its scrollport pins its top edge and strands everything below the
   * fold — the content would become unreachable. Sticking only the header
   * is what makes the effect work at arbitrary section height.
   *
   * Scope is content groups only, per Noah — the hero and the
   * statement/hand block above still scroll normally.
   */
  // Opaque surface for both the section and its sticky header. Must not be
  // transparent: the whole effect depends on outgoing rows being hidden
  // behind the header, and on a section being able to cover its
  // predecessor.
  const surface = bgColor || "var(--color-paper)";
  const header = (
    <div
      className="sticky top-0 z-20"
      style={{
        background: surface,
        marginTop: `calc(var(--u) * ${SECTION_PADDING_UNITS})`,
        /* ONE SURFACE ACROSS THE BAR (2026-10-18). Noah: "in the very top
           bar, there's a very small sliver on the right... the graphic from
           behind peeking through." The bar used to be painted by TWO
           elements — this header's background covered only the section's
           content box, and the outer margins were left to the section's
           background behind it. Two surfaces meeting at the exact x where
           rows slide past is where a seam can open. Out to the section's
           border box, and the bar's own padding puts the content back where
           it belongs. */
        marginLeft: "calc(var(--u) * var(--grid-margin) * -1)",
        marginRight: "calc(var(--u) * var(--grid-margin) * -1)",
      }}
    >
      {/* The section name is the ONLY thing in here that changes from one
          section to the next. The symbol and the page title are rendered
          once for the whole page — see ProjectBarHead. */}
      <div className="proj-bar">
        <h2
          className={`proj-bar-section leading-none${stackIndex === 0 ? " proj-bar-fade" : ""}`}
          style={{ fontSize: DESCRIPTOR_SIZE_CSS, fontFamily: "var(--font-sans)" }}
        >
          {descriptor}
        </h2>
      </div>
      {/* NO RULE HERE ANY MORE (2026-10-20). It moved to the one persistent
          header — see .proj-bar-rule — because a rule per section meant a
          new black bar riding up the screen behind the pinned one at every
          section change. */}
    </div>
  );
  return (
    <>
      {topGapUnits != null && <Stage heightUnits={topGapUnits} />}
      <StackedSection
        stackIndex={stackIndex}
        surface={surface}
        /* THE VARIABLE, NOT THE CONSTANT (2026-08-25). These two have to be
           the same number, because the full-bleed rule under the section
           title cancels this padding with a negative margin of
           `var(--grid-margin)` — and on a phone the media query moves that
           variable to 250 while this stayed on the 178 constant. The rule
           then reached 72 units PAST the section's edge on each side, which
           is the 15px of horizontal document overflow measured at a 390px
           viewport (scrollWidth 405 against innerWidth 390).

           It also meant last round's "shrink the grid enough where the 'c'
           logo and the toggle switch can cleanly fit" never actually moved
           the grid: content stayed at 178u (36.2px on a 390px screen) while
           the C's ring ends at 39.8px, so they still overlapped. Reading the
           variable here is what applies that change to the content it was
           written for. GRID_MARGIN_UNITS remains the desktop value the
           variable is initialised to. */
        paddingXUnits="var(--grid-margin)"
        paddingBottomUnits="var(--section-pad-bottom)"
        anchorId={sectionAnchor(descriptor)}
        header={header}
      >
        <div className="w-full">
          {rows.map((row, i) => {
            // Support asymmetric column widths: if any cell in the row
            // specifies a `colWidth` (relative width weight, e.g. 60/40
            // split), use those as the grid's fr values. Cells without
            // `colWidth` default to 1fr each. Falls back to perfectly
            // equal columns when no cell specifies `colWidth` (the
            // common case). NOTE: deliberately NOT named `w` — `w`/`h`
            // are already used as pixel-dimension fallbacks for aspect
            // ratio (see MediaCell type + the Cell renderer above).
            const hasCustomWidths = row.cells.some((c) => "colWidth" in c && c.colWidth != null);
            // ONE COLUMN ON A PHONE — see PHONE_GRID_MARGIN_UNITS. Any
            // declared column widths are ignored there for the same reason:
            // they describe how to divide a row that no longer exists.
            const gridTemplateColumns = hasCustomWidths
              ? row.cells.map((c) => `${"colWidth" in c && c.colWidth != null ? c.colWidth : 1}fr`).join(" ")
              : `repeat(${row.cells.length}, minmax(0, 1fr))`;
            // If EVERY cell in this row uses "Fit" (grid-adapts-to-image, see
            // Cell renderer above), the row's grid must NOT stretch cells
            // to a common height. CSS Grid defaults to `align-items:
            // stretch`, which would force every cell's wrapper div to the
            // height of the row's TALLEST cell — but a "fit" cell's content
            // only grows to its own image's natural height, so a shorter
            // fit cell sitting next to a taller one would be stretched
            // into an empty box with visible gap below the image (exactly
            // the "gap when fit is on" bug Noah reported: two different-
            // aspect fit images side by side, the shorter one gets padded
            // out to match the taller one). `alignItems: "start"` makes
            // every grid item size to its own content instead.
            // BUGFIX (2026-08-16l): this used to fire whenever ANY cell in
            // the row had `fit` set (row.cells.some(...)) — but that broke
            // the OPPOSITE, much more common case: a row mixing ONE fit
            // cell with a regular aspect-locked cell (e.g. More Work's
            // "front-cover" (scale, non-fit) + "back-cover" (fit) row, or
            // Trade Show's "posters-copy" (non-fit) + "trade-show-banner"
            // (fit) row). In THAT case the non-fit cell is SUPPOSED to
            // stretch to match the fit cell's natural height (this is
            // exactly what the grid editor's own preview does — it never
            // sets align-items at all, so it always defaults to stretch).
            // Forcing align-items:start there left a visible gap below the
            // shorter (non-fit) cell — Noah: "There's a gap that is
            // appearing below the two images on the right that I do not
            // see in the grid editor." Fixed to only special-case the
            // ALL-cells-are-fit scenario (row.cells.every(...)), matching
            // the original 2026-08-16f bug report exactly ("row has 2+
            // cells all set to fit: true"). Any row with a MIX of fit and
            // non-fit cells now falls through to default stretch, matching
            // the editor's behavior 1:1.
            const rowHasFitCell = row.cells.length > 1 && row.cells.every((c) => "fit" in c && c.fit);
            const gridAlignItems = rowHasFitCell ? "start" : undefined;

            return (
            <div
              key={i}
              className={
                "js-grid-row" +
                (row.phoneWide ? " js-phone-wide" : "") +
                (row.phoneWidthPct ? " js-phone-width" : "") +
                (row.phoneAspect ? " js-phone-aspect" : "")
              }
              style={phoneRowVars(row)}
            >
              {row.gapped ? (
                <div
                  style={{
                    paddingTop: `calc(var(--u) * ${GAP_UNITS})`,
                    paddingBottom: `calc(var(--u) * ${GAP_UNITS})`,
                    paddingLeft: `calc(var(--u) * ${GAP_UNITS})`,
                    paddingRight: `calc(var(--u) * ${GAP_UNITS})`,
                  }}
                >
                  <div
                    className="grid js-project-row"
                    style={{
                      gridTemplateColumns,
                      columnGap: `calc(var(--u) * ${GAP_UNITS})`,
                      alignItems: gridAlignItems,
                    }}
                  >
                    {row.cells.map((cell, j) => (
                      /* NO `overflow-hidden` HERE, and that is the whole
                         reason the seam below is visible (2026-12-16).

                         Noah, of the "best brunch" spreads: "let's make sure
                         that the spreads have a vertical grid line dividing
                         them, just like we see in the 'break bread'
                         project." They had one in the DOM the entire time.
                         A gapped row's seam is positioned INTO the gutter —
                         `right: -24u - rule/2`, i.e. 15.8px past this box's
                         own right edge on a 1512 window — so a wrapper that
                         clipped its overflow clipped the one thing it was
                         holding that was meant to stick out. Measured on the
                         live page before the fix: the cell ended at 737.1,
                         the seam started at 752.8, and the gutter was 38px
                         of unbroken white.

                         The media is clipped either way: Cell's own root div
                         carries `overflow-hidden` in all three of its
                         branches, which is what crops a `scale` over 100. So
                         this class was doing nothing but hiding the divider.
                         The plain row below keeps its `overflow-hidden`,
                         since its seam sits at `left: 0` INSIDE the cell and
                         has nothing to escape. */
                      <div key={j} className="relative">
                        <Cell cell={cell} aspect={row.aspect} slug={slug} bgColor={bgColor} groupAlt={imageAlt} sizes={cellSizes(row, cell)} />
                        {/* Hairline seam centered in the gap to the right of
                            every cell but the last — matches the artboard's
                            thin black divider sitting inside the white gap.

                            IT RUNS THE WHOLE HEIGHT OF THE ROW, PADDING AND
                            ALL (2026-12-16). Noah: "Make sure that these
                            extend to the horizontal lines. Right now they
                            stop where the zine spreads stop." They did: this
                            box is the picture, and a gapped row holds the
                            picture GAP_UNITS clear of the rule above and the
                            rule below, so a `top-0 h-full` seam finished 38px
                            short at each end on a 1512 window and read as a
                            floating tick rather than a grid line.

                            So it reaches back out by exactly the padding it
                            is sitting inside — the row's own `paddingTop` and
                            `paddingBottom` a few lines up, which is what puts
                            its ends ON the two rules rather than near them.
                            One number, GAP_UNITS, spends itself three ways
                            here (the padding, the gutter, this overhang), and
                            that is deliberate: they are the same measure off
                            the artboard and must move together. */}
                        {j < row.cells.length - 1 && row.seam !== false && (
                          <div
                            className="js-cell-seam absolute"
                            style={{
                              top: `calc(var(--u) * -${GAP_UNITS})`,
                              height: `calc(100% + var(--u) * ${GAP_UNITS * 2})`,
                              right: `calc(calc(var(--u) * -${GAP_UNITS / 2}) - calc(${RULE_WEIGHT_CSS} / 2))`,
                              width: RULE_WEIGHT_CSS,
                              background: "var(--color-ink)",
                              zIndex: 2,
                            }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  className="grid js-project-row"
                  style={{ gridTemplateColumns, alignItems: gridAlignItems }}
                >
                  {row.cells.map((cell, j) => (
                    <div key={j} className="relative overflow-hidden">
                      <Cell cell={cell} aspect={row.aspect} slug={slug} bgColor={bgColor} groupAlt={imageAlt} sizes={cellSizes(row, cell)} />
                      {j > 0 && row.seam !== false && (
                        <div
                          /* ABOVE THE MEDIA, EXPLICITLY (2026-11-27). Noah,
                             on the Sprouts row: "The video is still showing
                             on the left side just a bit on desktop."

                             Paint order said the seam already won — it is a
                             later sibling, and hit-testing the built page
                             put the seam on top at every point along it. But
                             a <video> gets its own compositing layer, and a
                             layer promoted out of the paint order can come
                             back over a plain sibling div; the symptom is a
                             sliver of the video showing through the strip
                             the seam is supposed to cover. An explicit
                             z-index settles it in the stacking context
                             rather than leaving it to the compositor. */
                          className="js-cell-seam absolute top-0 left-0 h-full"
                          style={{ width: RULE_WEIGHT_CSS, background: "var(--color-ink)", zIndex: 2 }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
              {/* THE RULE BETWEEN ROWS, off on a phone (2026-08-29). Noah:
                  "let's make sure that there are no horizontal grid lines
                  within one section. This makes the content look separate
                  when it's not."

                  On a desktop each row is a band of side-by-side images and
                  the rule is the grid line under it. A phone stacks every
                  cell into its own row, so the same rule lands between two
                  images that are part of one row of the artwork and reads as
                  a section break. The section's own full-bleed rule under its
                  title still separates sections; the white row-gap still
                  separates stacked images. */}
              <div className="js-row-rule">
                <Rule />
              </div>
            </div>
            );
          })}
        </div>
      </StackedSection>
    </>
  );
}
