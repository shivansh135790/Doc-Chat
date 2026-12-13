"use client";

import { PointerEvent, ReactNode, useRef, useState } from "react";

type RippleWave = {
  id: number;
  x: number;
  y: number;
  size: number;
};

type RippleSurfaceProps = {
  children: ReactNode;
  className?: string;
};

/**
 * Pointer-origin tactile ripple container for primary CTAs and interactive surfaces.
 */
export default function RippleSurface({ children, className = "" }: RippleSurfaceProps) {
  const [waves, setWaves] = useState<RippleWave[]>([]);
  const nextId = useRef(0);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.2;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const id = ++nextId.current;
    setWaves((prev) => [...prev.slice(-3), { id, x, y, size }]);
    window.setTimeout(() => {
      setWaves((prev) => prev.filter((wave) => wave.id !== id));
    }, 620);
  }

  return (
    <div className={`ripple-surface ${className}`.trim()} onPointerDown={handlePointerDown}>
      {children}
      <span className="ripple-layer" aria-hidden="true">
        {waves.map((wave) => (
          <span
            key={wave.id}
            className="ripple-wave"
            style={{
              left: `${wave.x}px`,
              top: `${wave.y}px`,
              width: `${wave.size}px`,
              height: `${wave.size}px`,
            }}
          />
        ))}
      </span>
    </div>
  );
}
