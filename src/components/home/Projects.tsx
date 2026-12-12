"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Stage, Place } from "./Stage";
import { useIsPhone } from "@/lib/useIsPhone";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { gridLoopFor } from "@/lib/gridLoops";

/**
 * PROJECTS — master slice y2587–4162. Editorial TABLE grid:
 *  - thick black rules full-width, EVEN row heights (the original sketch had
 *    alternating heights — Noah flagged that as his own sketch error and
 *    asked for even rows here)
 *  - vertical divider down the center (x≈956)
 *  - each cell: title (2 lines) + italic-serif discipline tags, CENTERED both
 *    axes, sitting inside a consistent white box on EVERY tile (not just the
 *    ones with video) — benchmarked against "Video hover on - Sprouts.png"
 *  - HOVER: video fills the whole cell with a slow zoom-in; white box appears
 * Six tiles from the sketch; "other / work" links to the full index.
 *
 * THE WORK IS ON THE HOME PAGE NOW (2026-11-27). Noah: "people aren't
 * seeing my work soon enough. I want to incorporate my work on the home
 * screen... keep the grids but change what's in them." Each tile plays its
 * project's own video — on hover on a desktop, continuously on a phone,
 * "as we can't hover on mobile".
 *
 * The clay and paper objects that used to sit in these tiles have moved to
 * the project pages, where they now animate in the header in place of the
 * still frame that stood there before. The tile keeps only the type:
 * "I want the grids to appear blank with only the project title and
 * information that we currently have showing."
 */
type Cell = {
  slug: string;
  line1: string;
  line2: string;
  disciplines: string;
  isIndex?: boolean;
  /** Explicit destination override. Needed for the "more work" tile, whose
   * `slug` ("other") is a display-only id that doesn't match its real
   * project route — see the href note on CELLS below. */
  href?: string;
};

const CELLS: Cell[] = [
  { slug: "sprouts-farmers-market", line1: "sprouts", line2: "farmers market", disciplines: "print design · motion design · art direction" },
  { slug: "corita-art-center", line1: "corita", line2: "art center", disciplines: "print design · social media · art direction" },
  { slug: "socal-earth", line1: "socal", line2: "earth", disciplines: "visual identity · brand strategy · web design" },
  { slug: "cultural-olympiad-poster", line1: "cultural", line2: "olympiad poster", disciplines: "poster · motion design · design contest" },
  { slug: "valley-strong-credit-union", line1: "valley strong", line2: "credit union", disciplines: "visual identity · style guide · marketing" },
  // BUGFIX (2026-08-20, per Noah: "make sure the 'more work' link on the
  // home page goes to the correct more work page"): this tile used to rely
  // on `isIndex` alone, which routed it to /work (the generic project
  // INDEX listing) rather than to the real "More Work" project page at
  // /work/more-work — a genuine page in projects.json with its own grid
  // content. `isIndex` is kept only for its non-routing behavior (it
  // suppresses the slug-based hover video lookup); the destination is now
  // stated explicitly here.
  { slug: "other", line1: "more", line2: "work", disciplines: "artwork · commentary · visual identity", isIndex: true, href: "/more-work" },
];

// artboard coords — the divider sits just off centre at 956..962
const DIVIDER_X = 956;
const CELL_WIDTH = 918;

/*
 * THE CELLS REACH THE WINDOW'S EDGES (2026-11-27).
 *
 * Noah, now that the tiles play video: "please make sure they extend to the
 * full width of the browser. You can crop off parts of the video, but don't
 * stretch to fit. For example, the Sprouts video currently has some space on
 * the left side."
 *
 * That space was the grid's own side margin. The cells used to be 918 units
 * wide inside a 1920 artboard, leaving 38 units of paper down the left and
 * 40 down the right — about 28px each at a 1440 window — while the
 * horizontal rules already ran edge to edge. With nothing but white in the
 * cells that read as a margin; with a photograph of Times Square in them it
 * reads as the video failing to reach the side of the screen.
 *
 * No viewport units needed: `.artboard` stopped capping its own width, so
 * the artboard IS the window and unit 0 is its left edge (measured: at a
 * 1440 window, 918u renders 689px, so --u is 0.7505 and 1920u is 1441px).
 * The two cells simply meet the divider instead of stopping short of it.
 *
 * Nothing stretches. The video is still `object-cover`, so a wider cell
 * shows MORE of the frame and crops a little less; it is never scaled
 * unevenly.
 */
const LEFT_X = 0;
const RIGHT_X = DIVIDER_X + 6;  // divider is 6u wide, right cell starts after it
const LEFT_W = DIVIDER_X;       // 956u — window edge to the divider
const RIGHT_W = 1920 - RIGHT_X; // 958u — divider to the window edge

/* THE WHITE BOX KEEPS THE SIZE IT ALREADY HAD, and stays a fixed number of
   units rather than a fraction of the cell. The two cells now differ by 2
   units (the divider is 1u off centre), and a fraction of each would make
   the two boxes differ by that much too — Noah: "This white box should be
   the same size for each grid space." 0.8 of the OLD 918-unit cell is the
   box that is on the page today, so this changes nothing about it. */
const BOX_W_UNITS = CELL_WIDTH * 0.8;  // 734.4u

// EVEN row heights: 3 rows. All y-values below are LOCAL to this Stage
// (start at 0), NOT the master artboard's absolute y.
const GRID_LOCAL_HEIGHT = 1575; // same span the sketch's grid occupied (reduced to avoid the line above footer)
const ROW_H = GRID_LOCAL_HEIGHT / 3;
// The rule y-positions are derived per layout in the component — three
// rows on a desktop, one per cell on a phone.

/*
 * ONE CELL PER ROW ON A PHONE (2026-08-25).
 *
 * Noah: "Have the grid content stacked vertically, so only one cell each.
 * Scale the content in the grids accordingly."
 *
 * A phone gets six rows instead of three, no centre divider, and cells that
 * run nearly the full artboard width. The row height is the part that has to
 * be chosen rather than derived: `--u` is the viewport width over 1920, so on
 * a 390px screen the whole artboard is 390px wide and a cell at 1844 units is
 * 375px across. 1300 units of height makes each tile 264px tall — a landscape
 * card at roughly 1.42:1, which is what "scale the content accordingly" needs
 * to mean when the artboard and the screen are the same width. Halving the
 * row height to keep the desktop proportion would give 66px tall tiles.
 */
/*
 * ...ON A NARROWER ARTBOARD, which is what makes "scale the content
 * accordingly" a single change rather than a dozen. Every size inside a tile
 * — the 75-unit title, the 20-unit disciplines line, the clay object, the
 * white box's 80%/60% — is in artboard units, so declaring the phone
 * artboard to be 1000 units instead of 1920 enlarges all of them together
 * and in proportion. Stacking the cells on the 1920 artboard and leaving it
 * there was tried first: the tiles were the right shape and the titles came
 * out at 15px in a 264px-tall cell, mostly empty.
 *
 * Matches the hero, which reaches for the same 1000 for the same reason —
 * see heroLayout.ts.
 */
const PHONE_ARTBOARD = 1000;
/*
 * THE PHONE CELLS REACH THE SCREEN'S EDGES TOO (2026-11-27).
 *
 * Noah: "on the mobile make sure that we also don't have blank spaces to
 * the left and right of the videos on the homepage."
 *
 * The same mismatch the desktop had earlier the same day, and the same
 * fix. The rules are `.rule-bleed` and have always run the full width of
 * the window; the cells sat 20 units inside the phone artboard, so every
 * tile showed a strip of paper down each side — 7.5px at a 375 screen,
 * 2% of the width — while the line above it ran past. With white cells
 * that read as a margin; with video in them it reads as the video failing
 * to reach the side of the screen.
 *
 * Nothing stretches, exactly as on the desktop: the video is
 * `object-cover`, so a cell 40 units wider shows a little MORE of the
 * frame and crops a little less.
 *
 * The white caption box is unaffected. It is a fixed PHONE_BOX_W in
 * artboard units, not a fraction of the cell, so widening the cell leaves
 * it the size it was and simply centres it in 1000 units instead of 960.
 */
const PHONE_CELL_X = 0;
const PHONE_CELL_W = PHONE_ARTBOARD;
const PHONE_ROW_H = 680;
/* 2026-08-25, Noah: "on the home page project grid for mobile, let's increase
 * the size of the project titles and subtext by 1.5x. Scoot the project title
 * and subcopy up closer to the top left of the grid space as well."
 *
 * THE BOX HAS TO GROW WITH THE TYPE, and that is not cosmetic — it is what
 * stops the change breaking the titles. The white box is 80% of the cell with
 * 30 units of padding a side, so the text column is 708 units. Measured with
 * canvas at the new size, the widest title line ("farmers market") wants 709.
 * One unit short: every other title would have been fine and that one would
 * have silently wrapped to three lines. On a phone the box is invisible
 * anyway — white on white, and there is no hover video for it to sit over —
 * so it runs the full width of the cell here and the text column becomes 900.
 *
 * Widest at 1.5x, for whoever changes this next: title 709u, disciplines
 * 550u. */
const PHONE_TITLE_SCALE = 1.5;
/* The disciplines line gets a bit more than the title does (2026-08-29):
 * "on the mobile home screen in the project grid, let's increase the size of
 * the descriptive text by just a bit." Only the subtext, so the title is
 * untouched at 1.5x. 30 -> 37.5 units, 11.7px -> 14.6px at 390. Measured
 * against the column it has to fit: the widest disciplines line wants 550
 * units at 1.5x, so 687 at 1.875x, against the 900-unit text column -- it
 * stays on one line, which `whitespace-nowrap` would otherwise have forced
 * out of the box. */
const PHONE_SUB_SCALE = 1.5 * 1.25;

/*
 * A CARD IN THE MIDDLE OF THE TILE, NOT A LID ON IT (2026-11-27).
 *
 * Noah: "for the homepage on mobile, let's make sure that the white boxes
 * that contain the project title are smaller and centered within the
 * corresponding grid space." This supersedes the earlier "scoot the project
 * title and subcopy up closer to the top left of the grid space", which was
 * written when the tile behind the box was empty white; now a video plays
 * there and a full-width box at the top covers most of it.
 *
 * THE WIDTH IS MEASURED, NOT CHOSEN. The disciplines line is
 * `whitespace-nowrap` and the title must not wrap to three lines, so the
 * text column has a hard minimum. Measured off the real rendered DOM at the
 * phone artboard, in phone units:
 *
 *     olympiad poster     749.6   <- widest title line
 *     farmers market      709.2
 *     valley strong       583.0
 *     visual identity · brand strategy · web design   687.3  <- widest sub
 *
 * Note which one is widest. The note that used to sit here named "farmers
 * market" at 709 as the widest title and sized the column to 900, so the
 * error never showed; sizing a tighter box to 709 would have silently
 * wrapped Cultural Olympiad.
 *
 * The air on top of the measurement is not decoration. At 18 units the
 * built page left "olympiad poster" 7.5px clear of its column — true, but
 * one Typekit failure or font update from wrapping to three lines, which
 * is the exact bug this note exists to prevent. 34 units doubles the
 * margin and costs 6px of box width on a 375 phone.
 */
const PHONE_TEXT_MAX_U = 750;
const PHONE_BOX_PAD = 26;
const PHONE_BOX_PAD_TOP = 26;
const PHONE_BOX_W = PHONE_TEXT_MAX_U + PHONE_BOX_PAD * 2 + 34;  // 836u of the 1000u cell

/**
 * The tile's video.
 *
 * DESKTOP plays it on hover and rewinds on the way out, so every visit to a
 * tile starts the piece at its beginning. PHONE has no hover, so it plays
 * whenever the tile is on screen — Noah: "the videos will be constantly
 * playing as we can't hover on mobile." That is the same thing to a reader
 * holding a phone, and it is the difference between a tile loading when it
 * is looked at and six tiles loading at once.
 *
 * `preload="none"` is doing real work here and is why every loop has a
 * poster: nothing is fetched until something asks to play, so a reader who
 * scrolls past the grid without hovering pays for six small JPEGs rather
 * than six videos.
 */
function TileVideo({
  loop,
  phone,
  reduced,
  hovered,
}: {
  loop: { src: string; poster: string; desktopPosition?: string };
  phone: boolean;
  reduced: boolean;
  hovered: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [onScreen, setOnScreen] = useState(false);

  /* Only the phone needs to know; on a desktop the hover decides and an
     observer would just be another listener per tile. */
  useEffect(() => {
    if (!phone || reduced) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setOnScreen(entry.isIntersecting),
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [phone, reduced]);

  /* WHO IS ASKING FOR PLAYBACK. One effect for both tiers rather than a
     play() sprinkled through the handlers: the element must also stop when
     the reason to play goes away, and a tile can lose its hover while the
     promise from the last play() is still unresolved. */
  const wanted = reduced ? false : phone ? onScreen : hovered;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (wanted) {
      /* Autoplay can be refused even muted — Safari in Low Power Mode, a
         phone that has not been touched yet. The tile keeps its poster
         rather than throwing; see InViewVideo for the same no-op. */
      el.play().catch(() => {});
    } else {
      el.pause();
      /* Back to the first frame, so the next hover opens the piece rather
         than resuming wherever the last one left off. */
      el.currentTime = 0;
    }
  }, [wanted]);

  return (
    <video
      ref={ref}
      src={loop.src}
      poster={loop.poster}
      /* Centred unless the clip asks otherwise, and only on a desktop —
         see `desktopPosition` in lib/gridLoops.ts. */
      style={phone || !loop.desktopPosition ? undefined : { objectPosition: loop.desktopPosition }}
      muted
      loop
      playsInline
      preload="none"
      /* Decorative: the tile is a link whose accessible name is its title
         and disciplines, and the video repeats what the page already says
         in words. */
      aria-hidden
      tabIndex={-1}
      className={`absolute inset-0 w-full h-full object-cover ${
        phone
          ? "opacity-100"
          : "opacity-0 group-hover:opacity-100 scale-100 group-hover:scale-[1.04] transition-[opacity,transform] duration-700 ease-out motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      }`}
    />
  );
}

function Cell({ cell, widthUnits, heightUnits, phone }: { cell: Cell; widthUnits: number; heightUnits: number; phone: boolean }) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  /* "other" is the more-work tile's display id, not its route. */
  const loop = gridLoopFor(cell.slug);

  const href = cell.href ?? (cell.isIndex ? "/work" : `/${cell.slug}`);

  /* Fixed white box: 80% of the cell's width, 60% of its height. Every
     desktop cell is the same 918x525, so this is already the same box on
     every tile — Noah: "This white box should be the same size for each
     grid space."

     ON A PHONE IT HUGS ITS TYPE (2026-11-27). The box used to run the full
     width of the cell at 60% of its height, which was free when it was
     white on white and nothing sat behind it. With a video playing behind
     it that rectangle would cover most of the tile, which is the opposite
     of what putting the work on the home page is for. Height follows the
     type instead, so the box is a caption over the video rather than a
     lid on it. */
  const BOX_WIDTH = phone ? PHONE_BOX_W : BOX_W_UNITS;
  const BOX_HEIGHT = heightUnits * 0.6;
  const BOX_PAD = phone ? PHONE_BOX_PAD : 30;
  const BOX_PAD_TOP = phone ? PHONE_BOX_PAD_TOP : 30;
  const TITLE_UNITS = 75 * (phone ? PHONE_TITLE_SCALE : 1);
  const SUB_UNITS = 20 * (phone ? PHONE_SUB_SCALE : 1);
  const TEXT_W = BOX_WIDTH - BOX_PAD * 2;

  return (
    <Link
      /* Not prefetched — see the note in Footer.tsx: a project's RSC payload
         drags its priority images along, and the gate makes it useless. */
      prefetch={false}
      href={href}
      className="group absolute inset-0 block w-full h-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      /* Keyboard readers get the same reveal as a mouse: the tile is a
         link, so it takes focus on the way down the page. */
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      {loop && (
        <TileVideo loop={loop} phone={phone} reduced={reduced} hovered={hovered} />
      )}
      {/* Title + disciplines, in a white box centred in the cell at every
          size, the type left-aligned inside it. See PHONE_BOX_W for why the
          phone stopped being the exception. */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="bg-[color:var(--color-paper)] flex flex-col items-start justify-center text-left"
          style={{
            width: `calc(var(--u) * ${BOX_WIDTH})`,
            /* See the note above: a fixed 60% on a desktop, and on a phone
               as tall as the type it holds. */
            height: phone ? undefined : `calc(var(--u) * ${BOX_HEIGHT})`,
            padding: `calc(var(--u) * ${BOX_PAD_TOP}) calc(var(--u) * ${BOX_PAD}) calc(var(--u) * ${BOX_PAD})`,
          }}
        >
          {/* Title: 75u, x1.5 on a phone */}
          <div className="lowercase leading-[1.1] text-left" style={{ fontFamily: "var(--font-sans)", fontSize: `calc(var(--u) * ${TITLE_UNITS})`, width: `calc(var(--u) * ${TEXT_W})` }}>
            {cell.line1}
            <br />
            {cell.line2}
          </div>
          {/* Subtitle: 20u italic serif, single line, x1.5 on a phone */}
          <div className="italic lowercase mt-[calc(var(--u)*12)] text-left whitespace-nowrap" style={{ fontFamily: "var(--font-serif)", fontSize: `max(var(--home-sub-min, 10px), calc(var(--u) * ${SUB_UNITS}))`, width: `calc(var(--u) * ${TEXT_W})` }}>
            {cell.disciplines}
          </div>
        </div>
      </div>
    </Link>
  );
}
export default function Projects() {
  const phone = useIsPhone();
  const rowH = phone ? PHONE_ROW_H : ROW_H;
  const rowCount = phone ? CELLS.length : 3;
  const gridHeight = phone ? rowH * rowCount : GRID_LOCAL_HEIGHT;
  // A rule at the top of every row, as on desktop — six of them now, not
  // three — plus one at the very bottom so the last cell is closed off
  // rather than running into the footer.
  const rules = Array.from({ length: rowCount }, (_, i) => i * rowH);

  const stage = (
    <Stage heightUnits={gridHeight} className="overflow-hidden">
      {/* red-note annotation is a NOTE and intentionally NOT rendered */}

      {/* Horizontal rules, FULL BLEED. Noah: "extend the horizontal grid
          lines to the edges of the browser window. This will make it feel as
          if the items are fully encased within each grid cell." They used to
          stop at the columns (38u..1880u), leaving the page's side gutters
          open and the rows reading as floating bands rather than as a table.
          The cells themselves are unchanged — only the rules run out to the
          edge.

          TO THE WINDOW'S EDGE, NOT THE ARTBOARD'S (2026-09-01). Noah, on a
          monitor wider than 1920: "there were large gaps on the sides of the
          main content... this should go all the way across." Those are the
          same thing below the 1920 cap and differ by 320px each side at 2560,
          which is exactly the gap he saw. Placed directly rather than through
          <Place>, because Place writes an inline left/width that a class
          cannot override — see .rule-bleed in globals.css. */}
      {rules.map((y) => (
        <div
          key={y}
          className="absolute rule-bleed z-20"
          style={{
            top: `calc(var(--u) * ${y})`,
            height: "calc(var(--u) * 6)",
            background: "var(--color-ink)",
          }}
        />
      ))}
      {/* Vertical center divider spanning the full grid height — the grid's
          content (cells) fills the Stage exactly (GRID_LOCAL_HEIGHT), so
          this reaches the footer bar's top edge with zero gap. */}
      {/* No centre divider on a phone — there is only one column to divide. */}
      {!phone && (
        <Place x={DIVIDER_X} y={0} w={6} h={GRID_LOCAL_HEIGHT} className="z-20">
          <div className="w-full h-full" style={{ background: "var(--color-ink)" }} />
        </Place>
      )}

      {/* Cells */}
      {CELLS.map((cell, i) => {
        const col = phone ? 0 : i % 2;
        const row = phone ? i : Math.floor(i / 2);
        const x = phone ? PHONE_CELL_X : col === 0 ? LEFT_X : RIGHT_X;
        const w = phone ? PHONE_CELL_W : col === 0 ? LEFT_W : RIGHT_W;
        const y = rules[row];  // Start at the rule line, no offset
        const h = phone ? PHONE_ROW_H : ROW_H;  // Full row height, no reduction
        return (
          <Place key={cell.slug} x={x} y={y} w={w} h={h} className="z-10">
            <div className="relative w-full h-full overflow-hidden">
              <Cell cell={cell} widthUnits={w} heightUnits={h} phone={phone} />
            </div>
          </Place>
        );
      })}
    </Stage>
  );

  if (!phone) return stage;
  // Redeclaring `--u` on a wrapper keeps it local: the Description section
  // above and the footer below still inherit main's own 1920-based unit,
  // which is what their coordinates expect.
  return (
    <div style={{ ["--u" as string]: `calc(100cqw / ${PHONE_ARTBOARD})` }}>
      {stage}
    </div>
  );
}
