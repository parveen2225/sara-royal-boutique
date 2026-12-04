"use client";

// Shared pieces of the three home-hero CONCEPTS (review only; none is wired into the home page yet).
import React from "react";
import Link from "next/link";
import { Cormorant_Garamond } from "next/font/google";
import { motion, MotionConfig, type Transition } from "framer-motion";
import "./HeroConcepts.scss";

// A refined, high-contrast display serif for the couture headline. Loaded only where a concept is rendered.
export const couture = Cormorant_Garamond({
  variable: "--font-couture",
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const EASE: Transition["ease"] = [0.22, 1, 0.36, 1];

/**
 * Entrance helpers. The props are identical on server and client; each concept is wrapped in <MotionConfig reducedMotion="user">
 * (see Stage), which makes Framer Motion skip all transform movement for visitors who ask for reduced motion.
 */
export function useReveal() {
  return {
    /** a headline line sliding up out of a clipped mask */
    line: (delay: number) => ({ initial: { y: "112%" }, animate: { y: "0%" }, transition: { duration: 1, ease: EASE, delay } }),
    /** a short fade + rise */
    rise: (delay: number) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.85, ease: EASE, delay } }),
    /** a slow settle on the photograph (transform only, so the picture itself is never hidden and LCP is unaffected) */
    settle: { initial: { scale: 1.07 }, animate: { scale: 1 }, transition: { duration: 2.2, ease: EASE } },
    /** a hairline drawing itself */
    draw: (delay: number) => ({ initial: { scaleX: 0 }, animate: { scaleX: 1 }, transition: { duration: 1.1, ease: EASE, delay } }),
  };
}

export function Stage({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export const CONCEPT_COPY = {
  line1: "Elegance in",
  line2: "Every ",
  accent: "Stitch.",
  subtitle: "Discover exquisite unstitched suits and personalized stitching, thoughtfully crafted around your style.",
  primary: "Explore Collection",
  secondary: "Discover Stitching",
};

export function Ctas({ rise, className = "" }: { rise: (d: number) => object; className?: string }) {
  return (
    <motion.div className={`hc_actions ${className}`} {...rise(1.05)}>
      <Link href="/collections" className="hc_btn hc_btn_primary">
        <span>{CONCEPT_COPY.primary}</span>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </Link>
      <Link href="/stitching" className="hc_btn hc_btn_ghost">
        <span>{CONCEPT_COPY.secondary}</span>
      </Link>
    </motion.div>
  );
}

/** Minimal, decorative scroll cue (a hairline with a travelling gold bead). Hidden from assistive tech; reduced-motion users get a still line. */
export function ScrollCue() {
  return (
    <div className="hc_scroll" aria-hidden="true">
      <span className="hc_scroll_line"><i /></span>
      <span className="hc_scroll_text">Scroll</span>
    </div>
  );
}
