"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import FluidSimCanvas from "@/components/effects/FluidSimCanvas";
import ImageTrailLayer from "@/components/effects/ImageTrailLayer";
import RippleSurface from "@/components/effects/RippleSurface";
import TextScramble from "@/components/effects/TextScramble";

export default function Hero() {
  const heroRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    const stage = stageRef.current;
    const art = artRef.current;
    if (!hero || !stage || !art) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = hero.getBoundingClientRect();
        const distance = Math.max(1, hero.offsetHeight - stage.offsetHeight);
        const progress = Math.min(1, Math.max(0, -bounds.top / distance));
        hero.style.setProperty("--hero-progress", reducedMotion.matches ? "0" : String(progress));
      });
    };

    update();
    if (!reducedMotion.matches) {
      window.addEventListener("scroll", update, { passive: true });
      window.addEventListener("resize", update);
    }
    const onMotionChange = () => {
      if (reducedMotion.matches) {
        window.removeEventListener("scroll", update);
        window.removeEventListener("resize", update);
        hero.style.setProperty("--hero-progress", "0");
      } else {
        window.addEventListener("scroll", update, { passive: true });
        window.addEventListener("resize", update);
        update();
      }
    };
    reducedMotion.addEventListener("change", onMotionChange);

    // Reveal the hero artwork on the first animation frame; it is intentionally not observed.
    requestAnimationFrame(() => art.classList.add("hero-art-ready"));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      reducedMotion.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <section ref={heroRef} className="hero" aria-labelledby="hero-title">
      <div ref={stageRef} className="hero-stage">
        <FluidSimCanvas />
        <ImageTrailLayer />

        <div className="hero-copy">
          <TextScramble as="p" className="eyebrow" text="RAG / PDF Q&A / CITED ANSWERS" />
          <h1 id="hero-title">Ask your documents. Get answers with the <em>page number.</em></h1>
          <p className="hero-lede">Upload a PDF, ask in plain language. Answers stream in and cite the exact page.</p>
          <div className="hero-actions">
            <RippleSurface>
              <Link className="button button-primary" href="/signup">Start free</Link>
            </RippleSurface>
            <RippleSurface>
              <Link className="button button-secondary" href="/login">Log in</Link>
            </RippleSurface>
          </div>
        </div>

        <div className="hero-art" ref={artRef} aria-hidden="true">
          <div className="split-wordmark">
            <span className="wordmark-top">DOC</span>
            <span className="wordmark-bottom">CHAT</span>
          </div>
        </div>
      </div>
    </section>
  );
}
