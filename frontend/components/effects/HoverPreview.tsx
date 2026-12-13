"use client";

import { ReactNode, useEffect, useRef } from "react";

export type HoverPreviewData = {
  kicker: string;
  title: string;
  excerpt: string;
  meta: string;
};

type HoverPreviewProps = {
  active: HoverPreviewData | null;
  children?: ReactNode;
};

/**
 * Smoothly interpolated cursor-following editorial specimen preview card.
 */
export default function HoverPreview({ active }: HoverPreviewProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const posRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const onPointerMove = (event: PointerEvent) => {
      const offsetX = event.clientX + 26 + 270 > window.innerWidth ? -296 : 26;
      const offsetY = event.clientY + 24 + 170 > window.innerHeight ? -180 : 20;
      posRef.current.tx = event.clientX + offsetX;
      posRef.current.ty = event.clientY + offsetY;
      if (reducedMotion) {
        card.style.transform = `translate3d(${posRef.current.tx}px, ${posRef.current.ty}px, 0)`;
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    let rafId = 0;

    const tick = () => {
      posRef.current.x += (posRef.current.tx - posRef.current.x) * 0.16;
      posRef.current.y += (posRef.current.ty - posRef.current.y) * 0.16;
      card.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
      rafId = requestAnimationFrame(tick);
    };

    if (!reducedMotion) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return (
    <div
      ref={cardRef}
      className={`hover-preview-card${active ? " is-visible" : ""}`}
      aria-hidden="true"
    >
      {active && (
        <>
          <div className="hover-preview-head">
            <span>{active.kicker}</span>
            <b>{active.meta}</b>
          </div>
          <p className="hover-preview-title">{active.title}</p>
          <p className="hover-preview-excerpt">{active.excerpt}</p>
          <div className="hover-preview-bars">
            <i />
            <i className="is-accent" />
            <i />
          </div>
        </>
      )}
    </div>
  );
}
