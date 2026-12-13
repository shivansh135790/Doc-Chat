"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·—";

type TextScrambleProps = {
  text: string;
  className?: string;
  as?: "span" | "p";
  triggerOnHover?: boolean;
};

/**
 * Monospaced text-scramble decode effect that resolves on viewport entry
 * and optionally re-triggers on pointer hover.
 */
export default function TextScramble({
  text,
  className = "",
  as = "span",
  triggerOnHover = true,
}: TextScrambleProps) {
  const [display, setDisplay] = useState(text);
  const frameRef = useRef<number | null>(null);
  const elRef = useRef<HTMLElement | null>(null);

  const runScramble = useCallback(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(text);
      return;
    }
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);

    let iteration = 0;
    const totalLength = text.length;
    const step = () => {
      const next = text
        .split("")
        .map((char, idx) => {
          if (char === " " || char === "/" || char === "·" || char === "—") return char;
          if (idx < iteration) return text[idx];
          return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        })
        .join("");

      setDisplay(next);
      iteration += Math.max(0.45, totalLength / 22);
      if (iteration <= totalLength) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        setDisplay(text);
        frameRef.current = null;
      }
    };

    frameRef.current = requestAnimationFrame(step);
  }, [text]);

  useEffect(() => {
    const node = elRef.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          runScramble();
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [runScramble]);

  const props = {
    className: `text-scramble ${className}`.trim(),
    onMouseEnter: triggerOnHover ? runScramble : undefined,
  };

  if (as === "p") {
    return (
      <p ref={(node) => { elRef.current = node; }} {...props}>
        {display}
      </p>
    );
  }
  return (
    <span ref={(node) => { elRef.current = node; }} {...props}>
      {display}
    </span>
  );
}
