"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

/*
 * A CARD THAT TURNS, AND CAN BE SPUN BY HAND.
 *
 * Lifted out of app/about/page.tsx on 2026-12-07, unchanged. It was written
 * there for the résumé and then used a second time, on the same page, for
 * the newsletter envelope; Noah has now asked for the envelope on the
 * newsletter page too — "I would like the spinning envelope to return to
 * this page" — and a third copy of two hundred lines to make one picture
 * turn is not a third copy worth having.
 *
 * The name is the only thing that changed: it spins a résumé on one page and
 * an envelope on two others, so it is no longer the résumé's card. The about
 * page imports it under its old name so its own markup reads as it did.
 */

/* Measured for the about page's two cards: 55vw of a phone, 28vw of a
   desktop. Both callers draw the card at about that measure. */
const CARD_SIZES = "(max-width: 767px) 55vw, 28vw";

export default function DraggableSpinCard({
  frontSrc,
  backSrc,
  rotationSpeedDegPerSec = 75, // Noah: dial back from 100 to 75
  widthUnits = 420,
  alt = "Noah Cousineau résumé",
  invertOnDark = false,
  edge = true,
}: {
  frontSrc: string;
  backSrc: string;
  /** NEGATIVE spins the other way. The loop below eases toward this value
   *  continuously rather than adding a fixed step, so a negative target needs
   *  nothing else — 2026-08-29, for the newsletter envelope: "it will have the
   *  same 3D effect, but will rotate in the opposite way." */
  rotationSpeedDegPerSec?: number;
  /** Doubled on phones — see the call site. */
  widthUnits?: number;
  alt?: string;
  /** For line artwork, which reads as ink on paper and has to become ink on
   *  black. The envelope is a pencil drawing: measured, its ink is 0.079 mean
   *  saturation on the front and 0.121 on the back, against 0.56-0.99 for the
   *  photographic objects elsewhere — the same test the header icons use to
   *  decide what may safely take a plain CSS invert. */
  invertOnDark?: boolean;
  /** The paper thickness slabs. A sheet of card has them; a line drawing of
   *  an envelope on a transparent ground does not, and showing them would
   *  frame the drawing in two grey bars it has no edges to justify. */
  edge?: boolean;
}) {
  const [angle, setAngle] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragSensitivity = 3; // degrees per px dragged — tuned so a normal drag swings the card naturally

  // Single continuous rAF loop drives BOTH the always-on auto-spin and
  // the post-drag momentum decay, all as smooth deltaTime-based degrees-
  // per-second math — no setInterval, no fixed per-tick stepping.
  //
  // NEVER-STOPS DECAY (2026-08-18, round 8) — Noah: after a drag release
  // the card would decay ALL THE WAY to a dead stop before the separate
  // auto-spin effect kicked back in, producing a visible full pause.
  // Fixed by making velocityRef the single source of truth for the
  // card's speed at all times (removing the old isDragging-branch
  // between "decay toward 0" and "reset and use the constant prop"), and
  // having it continuously ease toward rotationSpeedDegPerSec (the
  // resting cruise speed) instead of toward 0. Right after a fast flick
  // it eases DOWN from the flick speed to cruise speed; with no flick at
  // all it's already at/near cruise speed so there's nothing to visibly
  // settle — either way the card is always turning, never fully still.
  const velocityRef = useRef(rotationSpeedDegPerSec); // deg/sec, current speed
  const lastTsRef = useRef<number | null>(null);

  useEffect(() => {
    let rafId: number;
    const tick = (ts: number) => {
      if (lastTsRef.current == null) lastTsRef.current = ts;
      const deltaSec = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;

      if (!isDragging) {
        // Ease velocity toward the resting cruise speed exponentially
        // (frame-rate independent) rather than snapping to it — this is
        // what makes a post-flick spin smoothly SLOW DOWN into the
        // steady cruise instead of stopping and restarting.
        const EASE_HALF_LIFE_SEC = 0.6;
        const t = 1 - Math.pow(0.5, deltaSec / EASE_HALF_LIFE_SEC);
        velocityRef.current += (rotationSpeedDegPerSec - velocityRef.current) * t;
        setAngle((a) => (a + velocityRef.current * deltaSec) % 360);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isDragging, rotationSpeedDegPerSec]);

  const handlePointerDown = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    setIsDragging(true);
    velocityRef.current = 0;

    const getX = (ev: MouseEvent | TouchEvent) => ("touches" in ev ? ev.touches[0].clientX : ev.clientX);
    const startX = "touches" in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const startAngle = angle;
    let lastX = startX;
    let lastTime = Date.now();

    const handleMove = (ev: MouseEvent | TouchEvent) => {
      const currentX = getX(ev);
      const currentTime = Date.now();
      const deltaX = currentX - startX;
      setAngle(startAngle + deltaX * dragSensitivity * 0.1);

      const deltaPixels = currentX - lastX;
      const deltaTimeMs = Math.max(currentTime - lastTime, 16);
      // Convert to deg/sec (velocityRef is now a rate, not a per-tick delta).
      velocityRef.current = ((deltaPixels / deltaTimeMs) * 1000 * dragSensitivity * 0.1);

      lastX = currentX;
      lastTime = currentTime;
    };
    const handleUp = () => {
      setIsDragging(false);
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseup", handleUp);
      document.removeEventListener("touchmove", handleMove);
      document.removeEventListener("touchend", handleUp);
    };

    document.addEventListener("mousemove", handleMove);
    document.addEventListener("mouseup", handleUp);
    document.addEventListener("touchmove", handleMove);
    document.addEventListener("touchend", handleUp);
  };

  // Thin "edge" strips give the card a hint of paper thickness — 4 thin
  // divs (top/bottom/left/right) rotated 90deg out of the card plane,
  // shaded slightly darker than the page faces so the spinning card
  // reads as a real (if very thin) object rather than a flat plane.
  const THICKNESS_PX = 3;

  // Shared light-facing factor: 1 = card flat-on to the viewer (full
  // surface catching the light, full shadow), 0 = card edge-on (minimal
  // surface, minimal shadow). Drives width, opacity, and blur together
  // below so all three read as one coherent physical shadow instead of
  // three independently-tweaked numbers.
  const facingFactor = Math.abs(Math.cos((angle * Math.PI) / 180));

  return (
    <div
      className="relative cursor-grab active:cursor-grabbing select-none"
      style={{
        width: `calc(var(--u) * ${widthUnits})`,
        aspectRatio: "1700/2200",
        perspective: "1400px",
        marginTop: "calc(var(--u) * -130)",
      }}
      onMouseDown={handlePointerDown}
      onTouchStart={handlePointerDown}
    >
      {/* Static drop shadow, BEHIND the card, representing a shadow cast
          on the wall/backdrop by a light at the viewer's position rather
          than the card dropping a shadow downward onto the page below
          it. All three of its physical properties now track the same
          facingFactor: WIDTH (scaleX, unchanged from round 6 — a thin
          edge-on card blocks a narrow sliver of light), OPACITY (a
          nearly-edge-on card blocks almost no light, so its shadow
          should nearly vanish, not just narrow), and BLUR (more surface
          area flat-on to a light source casts a softer, more diffuse
          shadow; edge-on casts a tighter, crisper sliver) — together
          this reads as one real shadow reacting to the card's orientation
          rather than a single axis being animated in isolation. */}
      {/* CAST SHADOW — the other thing that only makes sense for a sheet
          of card. It is a blurred black slab behind the object, sized to
          the object's own box; behind a line drawing on a transparent
          ground it reads as a grey smear floating in mid-air rather than
          as a shadow of anything. Tied to `edge` because it answers the
          same question: is this a physical sheet or a drawing of one? */}
      {edge && (
        <div
          className="absolute rounded-2xl"
          style={{
            inset: "6%",
            background: "rgba(0,0,0,1)",
            opacity: 0.12 + 0.28 * facingFactor,
            filter: `blur(${14 + 20 * facingFactor}px)`,
            transform: `translateZ(-40px) scale(0.94) scaleX(${Math.max(0.06, facingFactor)})`,
            zIndex: -1,
          }}
        />
      )}
      <div
        className="w-full h-full relative"
        style={{ transformStyle: "preserve-3d", transform: `rotateY(${angle}deg) rotateZ(-9deg)` }}
      >
        {/* Front face */}
        <div className="absolute inset-0" style={{ backfaceVisibility: "hidden" }}>
          <Image src={frontSrc} alt={`${alt} — front`} fill sizes={CARD_SIZES} className={`object-contain pointer-events-none${invertOnDark ? " invert-on-dark" : ""}`} />
        </div>
        {/* Back face — rotated 180deg so it faces outward on the opposite side */}
        <div className="absolute inset-0" style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
          <Image src={backSrc} alt={`${alt} — back`} fill sizes={CARD_SIZES} className={`object-contain pointer-events-none${invertOnDark ? " invert-on-dark" : ""}`} />
        </div>
        {/* Edge strips — approximate paper thickness along all 4 sides */}
        {/* Paper thickness. Skipped for line artwork — see the `edge`
            prop: a drawing of an envelope on a transparent ground has no
            edges these two grey bars could be. */}
        {edge && (
          <>
          <div
            className="absolute bg-[#dcdcdc]"
            style={{ left: 0, right: 0, top: 0, height: `${THICKNESS_PX}px`, transform: `translateY(-${THICKNESS_PX / 2}px) rotateX(90deg)`, transformOrigin: "top" }}
          />
          <div
            className="absolute bg-[#dcdcdc]"
            style={{ left: 0, right: 0, bottom: 0, height: `${THICKNESS_PX}px`, transform: `translateY(${THICKNESS_PX / 2}px) rotateX(90deg)`, transformOrigin: "bottom" }}
          />
          <div
            className="absolute bg-[#dcdcdc]"
            style={{ top: 0, bottom: 0, left: 0, width: `${THICKNESS_PX}px`, transform: `translateX(-${THICKNESS_PX / 2}px) rotateY(90deg)`, transformOrigin: "left" }}
          />
          <div
            className="absolute bg-[#dcdcdc]"
            style={{ top: 0, bottom: 0, right: 0, width: `${THICKNESS_PX}px`, transform: `translateX(${THICKNESS_PX / 2}px) rotateY(90deg)`, transformOrigin: "right" }}
          />
          </>
        )}
      </div>
    </div>
  );
}
