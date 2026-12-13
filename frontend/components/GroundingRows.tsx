"use client";

import { useState } from "react";
import HoverPreview, { HoverPreviewData } from "@/components/effects/HoverPreview";
import MaskReveal from "@/components/effects/MaskReveal";
import TextScramble from "@/components/effects/TextScramble";

type GuaranteeItem = {
  label: string;
  description: string;
  classification: string;
  preview: HoverPreviewData;
};

const guarantees: GuaranteeItem[] = [
  {
    label: "GROUNDED",
    description: "Answers are instructed to use retrieved document context.",
    classification: "CONTEXT ONLY",
    preview: {
      kicker: "PROMPT GUARD",
      title: "Strict context-only synthesis",
      excerpt: "System prompt constrains generation strictly to the top-5 reranked excerpts with inline page citations.",
      meta: "TEMP 0.1",
    },
  },
  {
    label: "FALLBACK",
    description: "A low similarity match returns “I couldn't find this in your documents.”",
    classification: "LOW MATCH",
    preview: {
      kicker: "THRESHOLD GATE",
      title: "Zero-hallucination refusal",
      excerpt: "When cosine similarity < 0.25 and keyword coverage is weak, the LLM is bypassed completely.",
      meta: "SIM < 0.25",
    },
  },
  {
    label: "CITED",
    description: "Answers include the source document, page number, and snippet.",
    classification: "PAGE LEVEL",
    preview: {
      kicker: "SOURCE TRACE",
      title: "report.pdf — p. 14",
      excerpt: "Every chunk carries its 1-indexed page_number from PyMuPDF ingestion through retrieval to the UI card.",
      meta: "1-INDEXED",
    },
  },
  {
    label: "ISOLATED",
    description: "Protected routes use JWT auth; document queries are filtered by user_id.",
    classification: "PER USER",
    preview: {
      kicker: "TENANT SCOPE",
      title: "WHERE chunks.user_id = :uid",
      excerpt: "Every vector search, FTS query, conversation load, and delete enforces authenticated ownership.",
      meta: "HS256 JWT",
    },
  },
  {
    label: "STREAMED",
    description: "The answer is delivered token by token using Server-Sent Events.",
    classification: "SSE",
    preview: {
      kicker: "LIVE STREAM",
      title: "text/event-stream",
      excerpt: "Tokens stream via ReadableStream, followed by citations, conversation_id, and latency/cost metrics.",
      meta: "[DONE]",
    },
  },
];

export default function GroundingRows() {
  const [hovered, setHovered] = useState<HoverPreviewData | null>(null);

  return (
    <section className="grounding-section" aria-labelledby="grounding-title">
      <div className="grounding-intro">
        <TextScramble as="p" className="section-kicker" text="03 / TRUST BOUNDARIES" />
        <MaskReveal>
          <h2 id="grounding-title">Answers with their evidence attached.</h2>
        </MaskReveal>
        <MaskReveal delayMs={80}>
          <p>Retrieval narrows each response to document passages, and each cited page keeps the answer traceable to its source.</p>
        </MaskReveal>
      </div>
      <dl className="grounding-rows" onMouseLeave={() => setHovered(null)}>
        {guarantees.map((item) => (
          <div
            className="grounding-row has-hover-preview"
            key={item.label}
            onMouseEnter={() => setHovered(item.preview)}
          >
            <dt>{item.label}</dt>
            <dd>{item.description}</dd>
            <span>{item.classification}</span>
          </div>
        ))}
      </dl>
      <HoverPreview active={hovered} />
    </section>
  );
}
