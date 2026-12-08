import Image from "next/image";

/*
 * A LINE BETWEEN TWO RULES, WITH AN ARROW AT EACH END.
 *
 * The masthead's "irregular updates from an irregular designer" is set this
 * way, and Noah asked for the subscribe line to match it: "I want the
 * 'subscribe to my newsletter' type to be formatted the same way as
 * 'irregular updates from an irregular designer'." So it is one component
 * used twice rather than the same arrangement typed out again — "formatted
 * the same way" is an instruction about them reading as siblings, and the
 * cheapest guarantee of that is the same code.
 *
 * The arrows are photographs of clay and nothing moves them: "I DO NOT want
 * the arrows animated."
 *
 * Sizes are percentages of the band's own container width (`cqw`), so the
 * band shrinks with the column on a phone instead of needing a second set of
 * numbers. The caller owns the container query.
 */

const BAND = { height: 9.1, fontSize: 3.3, inset: 14 };
/* Measured off the Figma frame by brightness profile rather than guessed:
   one solid row plus two partial ones at 50% zoom, so about 3.4 design
   pixels on a 1322-wide frame — 0.26% of the width. It was a flat 1.5px,
   which is less than half of that, and Noah spotted it. Floored so it
   cannot thin away to nothing on a phone. */
const RULE = "max(1.5px, 0.26cqw)";
const ARROW_L = { left: 2.6, width: 7.8 };
const ARROW_R = { right: 5.3, width: 5.9 };

export default function TaglineBand({
  children,
  marginTop,
  arrows = true,
  ruleBelow = true,
}: {
  children: React.ReactNode;
  /** Gap above, in the same percentage-of-width units. */
  marginTop?: number;
  /** The subscribe line is rules and type only — 2026-12-07, Noah: "I just
   *  want the rules and type, I don't want the arrows." */
  arrows?: boolean;
  /** ...and one rule, not two: "remove the rule below 'subscribe to my
   *  newsletter'". */
  ruleBelow?: boolean;
}) {
  return (
    <div
      className="relative w-full"
      style={{
        marginTop: marginTop ? `${marginTop}cqw` : undefined,
        height: `${BAND.height}cqw`,
        borderTop: `${RULE} solid currentColor`,
        borderBottom: ruleBelow ? `${RULE} solid currentColor` : undefined,
      }}
    >
      {arrows ? (
      <Image
        src="/assets/newsletter/arrow-blue-right.png"
        alt=""
        width={700}
        height={462}
        className="absolute top-1/2 h-auto -translate-y-1/2"
        style={{ left: `${ARROW_L.left}cqw`, width: `${ARROW_L.width}cqw` }}
      />
      ) : null}
      <p
        className="absolute inset-0 m-0 flex items-center justify-center text-center"
        style={{
          fontFamily: "var(--font-serif)",
          fontSize: `${BAND.fontSize}cqw`,
          /* Keeps the line clear of the arrows whatever the face measures —
             without it the text ran under both of them. */
          paddingLeft: arrows ? `${BAND.inset}cqw` : 0,
          paddingRight: arrows ? `${BAND.inset}cqw` : 0,
        }}
      >
        {children}
      </p>
      {arrows ? (
      <Image
        src="/assets/newsletter/arrow-red-left.png"
        alt=""
        width={700}
        height={713}
        className="absolute top-1/2 h-auto -translate-y-1/2"
        style={{ right: `${ARROW_R.right}cqw`, width: `${ARROW_R.width}cqw` }}
      />
      ) : null}
    </div>
  );
}
