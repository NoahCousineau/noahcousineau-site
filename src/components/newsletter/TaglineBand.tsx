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
 * EVERY SIZE NOW COMES FROM A CUSTOM PROPERTY (2026-12-08), because there
 * are two sets of them: on a phone the band is the page's own measure and
 * keeps the numbers it has always had, and from 768px up it runs the full
 * width of the window with a smaller set. Both live together in globals.css
 * under `.nl-band`, which is the only place the two layouts can be read
 * against each other. They are still percentages of the band's own
 * container, so each still scales with its own measure.
 *
 * The caller owns the container query, by putting `nl-band` on the element
 * it hands this; `--nl-band-*` are undefined without it, so the fallbacks
 * below are the phone's numbers rather than nothing.
 */

const H = "var(--nl-band-h, 9.1cqw)";
const FS = "var(--nl-band-fs, 3.3cqw)";
const RULE = "var(--nl-band-rule, max(1.5px, 0.26cqw))";
const INSET = "var(--nl-band-inset, 14cqw)";
const AL_W = "var(--nl-arrow-l-w, 7.8cqw)";
const AL_X = "var(--nl-arrow-l-x, 2.6cqw)";
const AR_W = "var(--nl-arrow-r-w, 5.9cqw)";
const AR_X = "var(--nl-arrow-r-x, 5.3cqw)";

export default function TaglineBand({
  children,
  marginTop,
  arrows = true,
  ruleBelow = true,
}: {
  children: React.ReactNode;
  /** Gap above, as a PERCENTAGE OF THE PARENT'S WIDTH — not cqw. The band
   *  is its own query container, so a cqw margin on it would be measuring
   *  itself; a percentage margin resolves against the parent, which is the
   *  measure this gap was always meant to track. */
  marginTop?: number;
  /** The subscribe line is rules and type only — 2026-12-07, Noah: "I just
   *  want the rules and type, I don't want the arrows." */
  arrows?: boolean;
  /** ...and one rule, not two: "remove the rule below 'subscribe to my
   *  newsletter'". */
  ruleBelow?: boolean;
}) {
  return (
    /* TWO ELEMENTS, NOT ONE, AND THE REASON IS SUBTLE. `container-type` on
       an element means its OWN container-query lengths no longer have a
       container to resolve against — a container cannot query itself, so
       they fall back to the viewport. When the band carried both the
       container and its own `height: 9.1cqw`, that height silently became
       9.1% of the WINDOW: on a 375px phone it measured 34px where the page
       measure asks for 30. (It happened to look right on desktop only
       because there the band really is the full width of the window.)
       So the outer div is the container and the inner one is the band. */
    <div
      className="nl-band"
      style={{ marginTop: marginTop ? `${marginTop}%` : undefined }}
    >
      <div
        className="relative w-full"
        style={{
          height: H,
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
            style={{ left: AL_X, width: AL_W }}
          />
        ) : null}
        <p
          className="absolute inset-0 m-0 flex items-center justify-center text-center"
          style={{
            fontFamily: "var(--font-serif)",
            fontSize: FS,
            /* Keeps the line clear of the arrows whatever the face measures
               — without it the text ran under both of them. */
            paddingLeft: arrows ? INSET : 0,
            paddingRight: arrows ? INSET : 0,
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
            style={{ right: AR_X, width: AR_W }}
          />
        ) : null}
      </div>
    </div>
  );
}
