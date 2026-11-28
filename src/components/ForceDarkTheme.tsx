"use client";

import { useEffect } from "react";

/**
 * Hold the site in dark mode, and take the switch away, for as long as this
 * is mounted.
 *
 * 2026-11-27, Noah, on the rebuilt 404: "Remove the option to change
 * between lightmode and darkmode on the 404 page. this should always be in
 * darkmode."
 *
 * The page's own ground is written out as #0d0d0d rather than taken from
 * `--color-ink`, because those two tokens trade places in dark mode and a
 * white chalk 4 on a white page is not there at all. That settles the
 * numerals but not everything around them: the footer below still followed
 * the reader's choice, and the switch itself still sat in the corner
 * offering to turn a page that cannot turn.
 *
 * So this does the other half. `data-theme` on <html> is the single source
 * of truth for the whole site (see ThemeProvider), so setting it here puts
 * the footer and the chrome in the same key as the 404, and
 * `data-force-dark` is what globals.css hides the switch by.
 *
 * IT PUTS BACK WHAT IT FOUND. A 404 is a page someone arrives at by
 * accident and leaves by the next click, usually to the home page — and
 * arriving there in a dark mode they never chose, because they mistyped a
 * URL on the way, would be the page leaving a mark on the site. The theme
 * is restored on unmount, which for a client-side navigation is the moment
 * they leave.
 */
export default function ForceDarkTheme() {
  useEffect(() => {
    const root = document.documentElement;
    const had = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "dark");
    root.setAttribute("data-force-dark", "");
    return () => {
      root.removeAttribute("data-force-dark");
      if (had === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", had);
    };
  }, []);

  return null;
}
