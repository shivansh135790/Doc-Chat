"use client";

import { useEffect, useRef } from "react";

type FluidSimCanvasProps = {
  className?: string;
};

/**
 * Interactive pointer-reactive fluid ink simulation rendered on a lightweight
 * advection-diffusion grid (2D Canvas with smooth bilinear field advection).
 * Uses DocChat's warm oxide pigment tokens and respects prefers-reduced-motion.
 */
export default function FluidSimCanvas({ className = "" }: FluidSimCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const COLS = 64;
    const ROWS = 40;
    const SIZE = COLS * ROWS;

    let vx = new Float32Array(SIZE);
    let vy = new Float32Array(SIZE);
    let vxNext = new Float32Array(SIZE);
    let vyNext = new Float32Array(SIZE);
    let dye = new Float32Array(SIZE);
    let dyeNext = new Float32Array(SIZE);

    const idx = (x: number, y: number) => {
      const cx = Math.max(0, Math.min(COLS - 1, x));
      const cy = Math.max(0, Math.min(ROWS - 1, y));
      return cy * COLS + cx;
    };

    const sample = (field: Float32Array, x: number, y: number) => {
      const gx = Math.max(0.5, Math.min(COLS - 1.5, x));
      const gy = Math.max(0.5, Math.min(ROWS - 1.5, y));
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const sx = gx - x0;
      const sy = gy - y0;
      const a = field[y0 * COLS + x0] * (1 - sx) + field[y0 * COLS + x0 + 1] * sx;
      const b = field[(y0 + 1) * COLS + x0] * (1 - sx) + field[(y0 + 1) * COLS + x0 + 1] * sx;
      return a * (1 - sy) + b * sy;
    };

    const splat = (nx: number, ny: number, dx: number, dy: number, amount: number) => {
      const cx = nx * COLS;
      const cy = ny * ROWS;
      const radius = 4.2;
      const r2 = radius * radius;
      const minX = Math.max(1, Math.floor(cx - radius));
      const maxX = Math.min(COLS - 2, Math.ceil(cx + radius));
      const minY = Math.max(1, Math.floor(cy - radius));
      const maxY = Math.min(ROWS - 2, Math.ceil(cy + radius));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dist2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          if (dist2 < r2) {
            const falloff = Math.exp(-dist2 / (r2 * 0.45));
            const i = idx(x, y);
            vx[i] += dx * falloff * 0.45;
            vy[i] += dy * falloff * 0.45;
            dye[i] = Math.min(1.0, dye[i] + amount * falloff);
          }
        }
      }
    };

    let width = 0;
    let height = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = COLS * 4;
      canvas.height = ROWS * 4;
    };
    resize();

    let lastX = 0.65;
    let lastY = 0.5;
    let hasPointer = false;

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = (event.clientY - rect.top) / rect.height;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
      const dx = hasPointer ? (nx - lastX) * 65 : 0;
      const dy = hasPointer ? (ny - lastY) * 65 : 0;
      splat(nx, ny, dx, dy, 0.52);
      lastX = nx;
      lastY = ny;
      hasPointer = true;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", resize);

    let rafId = 0;
    let tick = 0;
    let isVisible = true;

    const step = () => {
      if (!isVisible || document.hidden) {
        rafId = 0;
        return;
      }
      tick += 0.014;
      // Gentle ambient ink drift so the canvas feels alive before pointer interaction.
      const ax = 0.68 + Math.cos(tick * 0.9) * 0.14;
      const ay = 0.48 + Math.sin(tick * 1.1) * 0.14;
      splat(ax, ay, Math.cos(tick) * 0.45, Math.sin(tick * 1.3) * 0.45, 0.07);

      // Advect velocity and dye with damping.
      for (let y = 1; y < ROWS - 1; y++) {
        for (let x = 1; x < COLS - 1; x++) {
          const i = y * COLS + x;
          const px = x - vx[i] * 0.7;
          const py = y - vy[i] * 0.7;
          vxNext[i] = sample(vx, px, py) * 0.95;
          vyNext[i] = sample(vy, px, py) * 0.95;
          dyeNext[i] = sample(dye, px, py) * 0.968;
        }
      }
      [vx, vxNext] = [vxNext, vx];
      [vy, vyNext] = [vyNext, vy];
      [dye, dyeNext] = [dyeNext, dye];

      const isDark = document.documentElement.classList.contains("dark");
      const r = isDark ? 217 : 155;
      const g = isDark ? 105 : 52;
      const b = isDark ? 74 : 24;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cellW = canvas.width / COLS;
      const cellH = canvas.height / ROWS;

      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const density = dye[y * COLS + x];
          if (density < 0.015) continue;
          const alpha = Math.min(isDark ? 0.24 : 0.18, density * 0.24);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
          ctx.fillRect(x * cellW, y * cellH, cellW + 1, cellH + 1);
        }
      }

      if (width > 0 && height > 0) {
        rafId = requestAnimationFrame(step);
      }
    };

    const resumeIfNeeded = () => {
      if (isVisible && !document.hidden && !rafId) {
        rafId = requestAnimationFrame(step);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        resumeIfNeeded();
      },
      { threshold: 0 },
    );
    observer.observe(canvas);
    document.addEventListener("visibilitychange", resumeIfNeeded);

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      document.removeEventListener("visibilitychange", resumeIfNeeded);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className={`fluid-sim-canvas ${className}`.trim()} aria-hidden="true" />;
}
