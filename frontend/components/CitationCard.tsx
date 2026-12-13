"use client";

import { useState } from "react";
import { CitationRecord } from "@/lib/api";

type CitationCardProps = { citation: CitationRecord };

export default function CitationCard({ citation }: CitationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const documentName = citation.document_name ?? citation.filename ?? "Document";
  const page = citation.page_number ?? citation.page;
  const snippet = citation.snippet ?? citation.content ?? "Source passage unavailable.";

  return (
    <button className={`citation-card${expanded ? " is-expanded" : ""}`} type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      <span className="citation-meta"><span className="citation-page">p.{page ?? "—"}</span><span className="citation-document">{documentName}</span></span>
      <span className="citation-snippet">{snippet}</span>
      <span className="citation-hint">{expanded ? "COLLAPSE" : "OPEN SOURCE"}</span>
    </button>
  );
}
