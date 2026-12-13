"use client";

import { ReactNode, useEffect, useRef, useState } from "react";

type MaskRevealProps = {
  children: ReactNode;
  className?: string;
  direction?: "up" | "left";
  delayMs?: number;
};

/**
 * Architectural clip-path mask reveal.
 * Observes an unclipped outer wrapper + scroll fallback so content can never
 * remain hidden due to 0-height clipped bounds.
 */
export default function MaskReveal({
  children,
  className = "",
  direction = "up",
  delayMs = 0,
}: MaskRevealProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = outerRef.current;
    if (!node) return;

    const reveal = () => setVisible(true);

    const checkInView = () => {
      const rect = node.getBoundingClientRect();
      return rect.top < window.innerHeight * 0.96 && rect.bottom > 0;
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || checkInView()) {
      reveal();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          reveal();
          observer.disconnect();
          window.removeEventListener("scroll", onScroll);
        }
      },
      { threshold: 0 },
    );

    const onScroll = () => {
      if (checkInView()) {
        reveal();
        observer.disconnect();
        window.removeEventListener("scroll", onScroll);
      }
    };

    observer.observe(node);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div ref={outerRef} className={`mask-reveal-outer ${className}`.trim()}>
      <div
        className={`mask-reveal mask-reveal-${direction}${visible ? " is-revealed" : ""}`}
        style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      >
        {children}
      </div>
    </div>
  );
}
