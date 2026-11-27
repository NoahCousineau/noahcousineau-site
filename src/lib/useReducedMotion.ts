"use client";

import { useSyncExternalStore } from "react";

/**
 * Has the reader asked their system for less motion?
 *
 * Pulled out of ProjectFrameAnimation (2026-11-27) when the home grid's
 * video tiles needed the same answer. Everywhere else on the site reads the
 * query inside an effect and keeps the result to itself, which is fine for
 * a one-shot decision; this is the version for a value that has to be
 * available during render and has to survive the reader changing the
 * setting with the page open.
 *
 * `getServerSnapshot` returns false so the server and the client's first
 * render agree and hydration has nothing to diff — the same reason
 * useIsPhone is built this way.
 */
const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

const getSnapshot = () => window.matchMedia(QUERY).matches;
const getServerSnapshot = () => false;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
