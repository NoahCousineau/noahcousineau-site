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
 * EVERY SIZE AND EVERY POSITION IS IN globals.css, under `.nl-band` and the
 * three classes below. There are two layouts, not one: on a phone the band
 * is the page's own measure with the arrows pinned to its ends, and from
 * 768px up it runs the full width of the window with the arrows sitting
 * either side of the type. Both live together in the stylesheet, which is
 * the only place the two can be read against each other — and it is why
 * this file carries no numbers at all.
 */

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
        className={[
          "nl-band-row",
          arrows ? "" : "nl-band-row-bare",
          ruleBelow ? "" : "nl-band-row-open",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {arrows ? (
          <Image
            src="/assets/newsletter/arrow-blue-right.png"
            alt=""
            width={700}
            height={462}
            className="nl-band-arrow nl-band-arrow-l"
          />
        ) : null}
        <p className="nl-band-text">{children}</p>
        {arrows ? (
          <Image
            src="/assets/newsletter/arrow-red-left.png"
            alt=""
            width={700}
            height={713}
            className="nl-band-arrow nl-band-arrow-r"
          />
        ) : null}
      </div>
    </div>
  );
}
