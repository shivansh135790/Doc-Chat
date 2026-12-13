"use client";

import { useState } from "react";
import HoverPreview, { HoverPreviewData } from "@/components/effects/HoverPreview";
import MaskReveal from "@/components/effects/MaskReveal";
import TextScramble from "@/components/effects/TextScramble";
import { evaluationResults } from "@/lib/eval-results";

export default function EvaluationTable() {
  const [hovered, setHovered] = useState<HoverPreviewData | null>(null);

  return (
    <section className="evaluation-section" id="evaluation" aria-labelledby="evaluation-title">
      <div className="evaluation-heading">
        <div>
          <TextScramble as="p" className="section-kicker" text="04 / RETRIEVAL EVALUATION" />
          <MaskReveal>
            <h2 id="evaluation-title">Measure what finds the page.</h2>
          </MaskReveal>
        </div>
        <p className="evaluation-pending">MEASURED — 50 QUESTIONS · EVAL/RUN_EVAL.PY</p>
      </div>
      <MaskReveal delayMs={90}>
        <div
          className="evaluation-table"
          role="table"
          aria-label="Retrieval evaluation results"
          onMouseLeave={() => setHovered(null)}
        >
          <div className="evaluation-row evaluation-header" role="row">
            <span role="columnheader">METHOD</span><span role="columnheader">HIT@5</span><span role="columnheader">MRR</span><span role="columnheader">AVG LATENCY</span><span role="columnheader">CHUNK / OVERLAP</span>
          </div>
          {evaluationResults.map((result) => (
            <div
              className="evaluation-row has-hover-preview"
              role="row"
              key={result.name}
              onMouseEnter={() =>
                setHovered({
                  kicker: "BENCHMARK SPECIMEN",
                  title: result.name,
                  excerpt: `Hit@1: ${result.hitAt1} · Hit@5: ${result.hitAt5} · MRR: ${result.mrr} on the 50-question DocChat corpus.`,
                  meta: result.chunkOverlap,
                })
              }
            >
              <span className="evaluation-method" role="rowheader">{result.name}</span>
              <span data-label="HIT@5" role="cell">{result.hitAt5}</span>
              <span data-label="MRR" role="cell">{result.mrr}</span>
              <span data-label="AVG LATENCY" role="cell">{result.averageLatency}</span>
              <span data-label="CHUNK / OVERLAP" role="cell">{result.chunkOverlap}</span>
            </div>
          ))}
        </div>
      </MaskReveal>
      <HoverPreview active={hovered} />
    </section>
  );
}
