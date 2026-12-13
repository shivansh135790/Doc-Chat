"use client";

import { KeyboardEvent, PointerEvent, useRef, useState } from "react";
import RippleSurface from "@/components/effects/RippleSurface";
import TextScramble from "@/components/effects/TextScramble";

const steps = [
  {
    label: "INGEST",
    title: "A document becomes searchable pages.",
    description: "Text is extracted page by page, divided into overlapping chunks, and stored with its page number.",
    detail: "≈ 500 TOKENS / CHUNK",
    marker: "01",
    lines: ["Extract text", "Keep page number", "Create overlapping chunks"],
  },
  {
    label: "RETRIEVE",
    title: "A question finds its closest passages.",
    description: "The question is compared with document chunks. Relevant passages are ranked to ground the response.",
    detail: "TOP 20 → TOP 5",
    marker: "02",
    lines: ["Embed the question", "Search document chunks", "Rank relevant passages"],
  },
  {
    label: "CITE",
    title: "The answer points back to its source.",
    description: "Answers stream with source details, including the document, page number, and supporting snippet.",
    detail: "ANSWER + PAGE + SOURCE",
    marker: "03",
    lines: ["Stream the answer", "Attach source document", "Show the cited page"],
  },
];

export default function HowItWorksSlider() {
  const [rotationIndex, setRotationIndex] = useState(0);
  const dragStartX = useRef<number | null>(null);
  const activeStep = ((rotationIndex % steps.length) + steps.length) % steps.length;
  const step = steps[activeStep];
  const stepAngle = 360 / steps.length;

  function move(direction: number) {
    setRotationIndex((current) => current + direction);
  }

  function selectStep(targetIndex: number) {
    const diff = ((targetIndex - activeStep + steps.length + 1) % steps.length) - 1;
    setRotationIndex((current) => current + diff);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    dragStartX.current = event.clientX;
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (dragStartX.current === null) return;
    const delta = event.clientX - dragStartX.current;
    dragStartX.current = null;
    if (Math.abs(delta) > 42) {
      move(delta < 0 ? 1 : -1);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowRight") move(1);
    if (event.key === "ArrowLeft") move(-1);
  }

  return (
    <section
      className="how-slider"
      aria-label="How DocChat works"
      onKeyDown={handleKeyDown}
    >
      <div className="how-slider-heading">
        <TextScramble as="p" className="section-kicker" text="THREE STEPS / 3D PIPELINE CAROUSEL" />
        <p className="how-slider-count">{step.marker} / 0{steps.length}</p>
      </div>

      <div
        className="carousel-3d-viewport"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => { dragStartX.current = null; }}
      >
        <div
          className="carousel-3d-ring"
          style={{
            transform: `translateZ(calc(var(--carousel-radius) * -1)) rotateY(${-rotationIndex * stepAngle}deg)`,
          }}
        >
          {steps.map((item, index) => {
            const isCurrent = index === activeStep;
            return (
              <article
                key={item.label}
                className={`how-slider-panel carousel-3d-face${isCurrent ? " is-active" : ""}`}
                style={{ transform: `rotateY(${index * stepAngle}deg) translateZ(var(--carousel-radius))` }}
                aria-hidden={!isCurrent}
                onClick={() => { if (!isCurrent) selectStep(index); }}
              >
                <div className="how-slide-copy">
                  <p className="how-slide-label">{item.marker} / {item.label}</p>
                  <h2>{item.title}</h2>
                  <p className="how-slide-description">{item.description}</p>
                  <span className="how-slide-detail">{item.detail}</span>
                </div>
                <ol className="how-slide-list">
                  {item.lines.map((line, lineIndex) => (
                    <li key={line}><span>0{lineIndex + 1}</span>{line}</li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </div>

      <div className="how-slider-controls">
        <div className="how-slider-dots" role="group" aria-label="Choose a step">
          {steps.map((item, index) => (
            <button
              key={item.label}
              type="button"
              aria-label={`Show step ${index + 1}: ${item.label.toLowerCase()}`}
              aria-pressed={activeStep === index}
              onClick={() => selectStep(index)}
            >
              <span />
            </button>
          ))}
        </div>
        <div className="how-slider-arrows">
          <RippleSurface>
            <button type="button" onClick={() => move(-1)} aria-label="Previous step">←</button>
          </RippleSurface>
          <RippleSurface>
            <button type="button" onClick={() => move(1)} aria-label="Next step">→</button>
          </RippleSurface>
        </div>
      </div>
    </section>
  );
}
