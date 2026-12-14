"use client";

import { useEffect, useRef } from "react";

type HalftoneShaderCanvasProps = {
  className?: string;
};

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_time;
uniform vec3 u_color;
uniform float u_opacity;

void main() {
  vec2 st = gl_FragCoord.xy;
  float grid = 14.0;
  vec2 cell = floor(st / grid);
  vec2 local = fract(st / grid) - 0.5;

  vec2 cellUv = (cell * grid) / max(u_resolution, vec2(1.0));
  float distToMouse = distance(cellUv, u_mouse);

  float wave = 0.5 + 0.5 * sin(cellUv.x * 7.0 + u_time * 0.65 + cos(cellUv.y * 5.0 - u_time * 0.45));
  float focus = exp(-distToMouse * 4.2) * 0.55;
  float radius = clamp(0.08 + wave * 0.19 + focus * 0.26, 0.05, 0.44);

  float d = length(local);
  float dotMask = 1.0 - smoothstep(radius - 0.05, radius + 0.05, d);
  float alpha = dotMask * u_opacity;

  gl_FragColor = vec4(u_color * alpha, alpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * WebGL GLSL halftone dot-matrix shader evoking editorial lithography.
 * Reacts smoothly to pointer coordinates and time; gracefully no-ops under reduced motion.
 */
export default function HalftoneShaderCanvas({ className = "" }: HalftoneShaderCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, "a_position");
    const resLoc = gl.getUniformLocation(program, "u_resolution");
    const mouseLoc = gl.getUniformLocation(program, "u_mouse");
    const timeLoc = gl.getUniformLocation(program, "u_time");
    const colorLoc = gl.getUniformLocation(program, "u_color");
    const opacityLoc = gl.getUniformLocation(program, "u_opacity");

    const mouse = { x: 0.72, y: 0.45, tx: 0.72, ty: 0.45 };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = 1 - (event.clientY - rect.top) / rect.height;
      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        mouse.tx = nx;
        mouse.ty = ny;
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", resize);

    let rafId = 0;
    let isVisible = true;
    const startTime = performance.now();

    const render = (now: number) => {
      if (!isVisible || document.hidden) {
        rafId = 0;
        return;
      }
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;

      const isDark = document.documentElement.classList.contains("dark");
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.enableVertexAttribArray(posLoc);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform2f(mouseLoc, mouse.x, mouse.y);
      gl.uniform1f(timeLoc, reducedMotion.matches ? 0 : (now - startTime) * 0.001);
      if (isDark) {
        gl.uniform3f(colorLoc, 217 / 255, 105 / 255, 74 / 255);
        gl.uniform1f(opacityLoc, 0.22);
      } else {
        gl.uniform3f(colorLoc, 155 / 255, 52 / 255, 24 / 255);
        gl.uniform1f(opacityLoc, 0.16);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!reducedMotion.matches) {
        rafId = requestAnimationFrame(render);
      }
    };

    const resumeIfNeeded = () => {
      if (isVisible && !document.hidden && !rafId) {
        rafId = requestAnimationFrame(render);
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

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      document.removeEventListener("visibilitychange", resumeIfNeeded);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className={`halftone-shader-canvas ${className}`.trim()} aria-hidden="true" />;
}
