import Link from "next/link";
import EvaluationTable from "@/components/EvaluationTable";
import Navbar from "@/components/Navbar";
import TextScramble from "@/components/effects/TextScramble";
import { evaluationResults } from "@/lib/eval-results";

const methodologyRows = [
  {
    label: "CORPUS",
    detail: "50 question-and-answer pairs mapped to exact 1-indexed source pages in backend/eval/questions.json.",
    tag: "50 QUESTIONS",
  },
  {
    label: "CHUNKING",
    detail: "500-token target windows with 75-token overlap so facts near page boundaries stay intact.",
    tag: "500 / 75 TOK",
  },
  {
    label: "HYBRID RRF",
    detail: "Combines pgvector cosine similarity with PostgreSQL full-text search using Reciprocal Rank Fusion (k=60).",
    tag: "TOP 20 FUSED",
  },
  {
    label: "RERANKING",
    detail: "Rescores the top 20 fused candidates down to the top 5 passages passed into the grounded prompt.",
    tag: "20 → 5",
  },
];

export default function EvaluationPage() {
  const best = evaluationResults[evaluationResults.length - 1];

  return (
    <>
      <Navbar />
      <main className="eval-page">
        <div className="eval-page-intro">
          <TextScramble as="p" className="section-kicker" text="DOCCHAT / RETRIEVAL BENCHMARK" />
          <h1>Measured retrieval, <em>page by page.</em></h1>
          <p>
            Every retrieval stage is evaluated against a 50-question benchmark with known source pages
            using <code>backend/eval/run_eval.py</code>.
          </p>
        </div>

        <section className="eval-summary-grid" aria-label="Headline benchmark metrics">
          <div className="eval-stat">
            <span>BEST HIT@1</span>
            <strong>{best.hitAt1}</strong>
            <small>UP FROM 66.00% VECTOR-ONLY</small>
          </div>
          <div className="eval-stat">
            <span>BEST HIT@5</span>
            <strong>{best.hitAt5}</strong>
            <small>50 / 50 QUESTIONS GROUNDED</small>
          </div>
          <div className="eval-stat">
            <span>BEST MRR</span>
            <strong>{best.mrr}</strong>
            <small>UP FROM 0.7640 BASELINE</small>
          </div>
          <div className="eval-stat">
            <span>CHUNK / OVERLAP</span>
            <strong>{best.chunkOverlap}</strong>
            <small>TOKENS PER PAGE WINDOW</small>
          </div>
        </section>

        <div className="eval-page-table-wrap">
          <EvaluationTable />
        </div>

        <section className="eval-methodology" aria-labelledby="methodology-title">
          <p className="section-kicker">BENCHMARK DESIGN</p>
          <h2 id="methodology-title">How the evaluation runs.</h2>
          <dl className="grounding-rows">
            {methodologyRows.map((row) => (
              <div className="grounding-row" key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.detail}</dd>
                <span>{row.tag}</span>
              </div>
            ))}
          </dl>
        </section>

        <div className="how-page-footer">
          <span>REPRODUCIBLE LOCALLY VIA PYTHON BACKEND/EVAL/RUN_EVAL.PY</span>
          <Link className="button button-primary" href="/signup">Try DocChat free</Link>
        </div>
      </main>
    </>
  );
}
