"use client";

import { useEffect, useRef, useState } from "react";

type TrailItem = {
  id: number;
  x: number;
  y: number;
  rotation: number;
  page: string;
  doc: string;
  highlightRow: number;
};

const SPECIMENS = [
  { page: "p.04", doc: "INGESTION.PDF", highlightRow: 1 },
  { page: "p.14", doc: "REPORT_Q4.PDF", highlightRow: 2 },
  { page: "p.27", doc: "HANDBOOK.PDF", highlightRow: 3 },
  { page: "p.41", doc: "ARCHITECTURE.PDF", highlightRow: 1 },
  { page: "p.58", doc: "APPENDIX.PDF", highlightRow: 2 },
];

/**
 * Interactive pointer image-trail spawning crisp mini PDF page specimens along
 * the cursor path inside the hero stage.
 */
export default function ImageTrailLayer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<TrailItem[]>([]);
  const lastPosRef = useRef<{ x: number; y: number; time: number }>({ x: -999, y: -999, time: 0 });
  const counterRef = useRef(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const timeouts = new Set<number>();

    const onPointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;

      const dx = x - lastPosRef.current.x;
      const dy = y - lastPosRef.current.y;
      const distance = Math.hypot(dx, dy);
      const now = performance.now();
      if (distance < 78 || now - lastPosRef.current.time < 65) return;

      lastPosRef.current = { x, y, time: now };
      const id = ++counterRef.current;
      const spec = SPECIMENS[id % SPECIMENS.length];
      const rotation = Math.max(-12, Math.min(12, dx * 0.12));

      setItems((prev) => [...prev.slice(-7), { id, x, y, rotation, ...spec }]);

      const timeoutId = window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
        timeouts.delete(timeoutId);
      }, 900);
      timeouts.add(timeoutId);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      timeouts.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  return (
    <div ref={containerRef} className="image-trail-layer" aria-hidden="true">
      {items.map((item) => (
        <div
          key={item.id}
          className="trail-specimen"
          style={{
            left: `${item.x}px`,
            top: `${item.y}px`,
            transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
          }}
        >
          <span className="trail-specimen-doc">{item.doc}</span>
          <div className="trail-specimen-lines">
            <i className={item.highlightRow === 1 ? "is-cited" : ""} />
            <i className={item.highlightRow === 2 ? "is-cited" : ""} />
            <i className={item.highlightRow === 3 ? "is-cited" : ""} />
            <i />
          </div>
          <b className="trail-specimen-page">{item.page}</b>
        </div>
      ))}
    </div>
  );
}
