"use client";

import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";

export type IndexItem = {
  slug: string;
  issue: number;
  dateLabel: string;
  title: string;
  blurb: string;
  illustration: string | null;
  /** Everything in the issue, lowercased — see `haystack` in lib/newsletters. */
  find: string;
};

/*
 * THE INDEX. Illustrations in boxes, newest first, and a field that filters
 * them. Noah, 2026-11-29: "make it like a typical project page with a
 * clickable box for the newsletter", and before that: "Newsletter
 * illustrations will be sequenced chronologically and users can also search
 * for certain newsletters or topics using a search bar."
 *
 * Deliberately plain. He has said twice that the design is still to come —
 * this is the page's STRUCTURE and its behaviour, in the site's own type and
 * spacing, so there is something to click before there is something to look
 * at. Everything here expects to be redrawn.
 */
export default function NewsletterIndex({ items }: { items: IndexItem[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? items.filter((i) => i.find.includes(needle)) : items),
    [items, needle]
  );

  return (
    <main className="px-(--gutter) py-[16vh] max-w-(--maxw) mx-auto">
      <h1
        className="uppercase leading-[0.85] tracking-tight"
        style={{ fontSize: "var(--text-display)" }}
      >
        Newsletter
      </h1>
      <p
        className="mt-6 max-w-[48ch]"
        style={{ fontSize: "var(--text-body)" }}
      >
        <span className="italic" style={{ fontFamily: "var(--font-serif)" }}>
          Cousineau&rsquo;s Irregular
        </span>{" "}
        — an irregular design career is all I can promise.
      </p>

      <div className="mt-[8vh] border-b border-current/20 pb-2 flex items-baseline gap-4">
        <label
          htmlFor="nl-search"
          className="uppercase tracking-widest shrink-0"
          style={{ fontSize: "var(--text-caption)", color: "var(--color-muted)" }}
        >
          Search
        </label>
        <input
          id="nl-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="a topic, a word, an issue number"
          /* `bg-transparent` and no ring: the rule under the row is the
             field. A box inside a box would be two frames around nothing. */
          className="w-full bg-transparent outline-none placeholder:opacity-40"
          style={{ fontSize: "var(--text-body)" }}
        />
      </div>

      {shown.length === 0 ? (
        <p className="mt-[8vh]" style={{ fontSize: "var(--text-body)" }}>
          Nothing in the archive matches{" "}
          <span className="italic" style={{ fontFamily: "var(--font-serif)" }}>
            {q}
          </span>
          .
        </p>
      ) : (
        <ul className="mt-[8vh] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-(--gutter) list-none p-0 m-0">
          {shown.map((n) => (
            <li key={n.slug}>
              <Link href={`/newsletter/${n.slug}`} className="group block">
                {/* THE BOX. The illustration goes in it; until there is one,
                    the issue number stands in, which is why the number is
                    data rather than part of a picture. */}
                <div className="relative aspect-[4/5] overflow-hidden border border-current/25 transition-colors duration-(--dur-fast) group-hover:border-current">
                  {n.illustration ? (
                    <Image
                      src={n.illustration}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover transition-transform duration-700 ease-(--ease-out-expo) group-hover:scale-105"
                    />
                  ) : (
                    <span
                      className="absolute inset-0 grid place-items-center leading-none opacity-15 transition-opacity duration-(--dur-fast) group-hover:opacity-30"
                      style={{ fontSize: "var(--text-display)" }}
                      aria-hidden
                    >
                      {String(n.issue).padStart(2, "0")}
                    </span>
                  )}
                </div>
                <p
                  className="mt-4 uppercase tracking-widest"
                  style={{ fontSize: "var(--text-caption)", color: "var(--color-muted)" }}
                >
                  Issue {String(n.issue).padStart(2, "0")} · {n.dateLabel}
                </p>
                <h2 className="mt-1 tracking-tight" style={{ fontSize: "var(--text-heading)" }}>
                  {n.title}
                </h2>
                <p className="mt-2 max-w-[42ch]" style={{ fontSize: "var(--text-body)" }}>
                  {n.blurb}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
