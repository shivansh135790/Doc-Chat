export type EvaluationMethod = {
  name: string;
  hitAt1: string;
  hitAt5: string;
  mrr: string;
  averageLatency: string;
  chunkOverlap: string;
};

// Measured locally from backend/eval/run_eval.py on the 50-question DocChat corpus.
export const evaluationResults: EvaluationMethod[] = [
  {
    name: "Vector only",
    hitAt1: "66.00%",
    hitAt5: "94.00%",
    mrr: "0.7640",
    averageLatency: "—",
    chunkOverlap: "500 / 75",
  },
  {
    name: "Hybrid (vector + FTS)",
    hitAt1: "86.00%",
    hitAt5: "100.00%",
    mrr: "0.9217",
    averageLatency: "—",
    chunkOverlap: "500 / 75",
  },
  {
    name: "Hybrid + rerank (20 → 5)",
    hitAt1: "96.00%",
    hitAt5: "100.00%",
    mrr: "0.9767",
    averageLatency: "—",
    chunkOverlap: "500 / 75",
  },
];
