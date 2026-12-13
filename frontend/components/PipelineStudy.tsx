"use client";

import { useEffect, useRef, useState } from "react";
import TextScramble from "@/components/effects/TextScramble";

// Sample model: chunk_count = ceil((doc_tokens - overlap) / (chunk_size - overlap)).
// 62 pages × 200 tokens = 12,400 tokens; chunk size 500, overlap 75 gives 29 chunks.
// Retrieval returns 20 candidates, reranked to 5; cosine similarities are fixed illustrative values.
const MODEL = { pages: 62, tokensPerPage: 200, chunkSize: 500, overlap: 75, candidates: 20, topK: 5 };
const docTokens = MODEL.pages * MODEL.tokensPerPage;
const chunkCount = Math.ceil((docTokens - MODEL.overlap) / (MODEL.chunkSize - MODEL.overlap));
const similarities = [0.93, 0.89, 0.84, 0.79, 0.74];
const citedPage = 14;

export default function PipelineStudy() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const progressPathRef = useRef<SVGPathElement>(null);
  const markerRef = useRef<SVGCircleElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLSpanElement>(null);
  const activeStageRef = useRef(1);
  const [stage, setStage] = useState(1);

  useEffect(() => {
    const section = sectionRef.current;
    const stageEl = stageRef.current;
    const path = pathRef.current;
    const progressPath = progressPathRef.current;
    const marker = markerRef.current;
    const flow = flowRef.current;
    const progressBar = progressBarRef.current;
    if (!section || !stageEl || !path || !progressPath || !marker || !flow || !progressBar) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pathLength = path.getTotalLength();
    const markerPoints = Array.from({ length: 101 }, (_, index) =>
      path.getPointAtLength((pathLength * index) / 100),
    );
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = section.getBoundingClientRect();
        const travel = Math.max(1, section.offsetHeight - stageEl.offsetHeight);
        const next = reducedMotion.matches ? 1 : Math.min(1, Math.max(0, -rect.top / travel));
        progressBar.style.transform = `scaleX(${next})`;
        progressPath.style.strokeDashoffset = String(1 - next);

        // Scroll 3D: drive subtle perspective tilt & depth shift from scroll progress.
        if (reducedMotion.matches) {
          flow.style.setProperty("--scroll-rx", "0deg");
          flow.style.setProperty("--scroll-ry", "0deg");
          flow.style.setProperty("--scroll-z", "0px");
        } else {
          const rx = (0.5 - next) * 9.5;
          const ry = (next - 0.5) * 12;
          const tz = Math.sin(next * Math.PI) * 28;
          flow.style.setProperty("--scroll-rx", `${rx.toFixed(2)}deg`);
          flow.style.setProperty("--scroll-ry", `${ry.toFixed(2)}deg`);
          flow.style.setProperty("--scroll-z", `${tz.toFixed(1)}px`);
        }

        const nextStage = next < 0.34 ? 1 : next < 0.67 ? 2 : 3;
        if (activeStageRef.current !== nextStage) {
          activeStageRef.current = nextStage;
          flow.dataset.stage = String(nextStage);
          setStage(nextStage);
        }
        const position = next * (markerPoints.length - 1);
        const pointIndex = Math.min(markerPoints.length - 2, Math.floor(position));
        const pointProgress = position - pointIndex;
        const start = markerPoints[pointIndex];
        const end = markerPoints[pointIndex + 1];
        marker.setAttribute("cx", String(start.x + (end.x - start.x) * pointProgress));
        marker.setAttribute("cy", String(start.y + (end.y - start.y) * pointProgress));
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    reducedMotion.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      reducedMotion.removeEventListener("change", update);
    };
  }, []);

  const bestSimilarity = similarities[0];

  function goToStage(targetStage: number) {
    const section = sectionRef.current;
    const stageEl = stageRef.current;
    if (!section || !stageEl) return;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      activeStageRef.current = targetStage;
      if (flowRef.current) flowRef.current.dataset.stage = String(targetStage);
      setStage(targetStage);
      return;
    }
    const progress = targetStage === 1 ? 0 : targetStage === 2 ? 0.5 : 1;
    const sectionTop = window.scrollY + section.getBoundingClientRect().top;
    const travel = Math.max(0, section.offsetHeight - stageEl.offsetHeight);
    window.scrollTo({
      top: sectionTop + travel * progress,
      behavior: "smooth",
    });
  }

  return (
    <section ref={sectionRef} className="pipeline-study" aria-labelledby="study-title">
      <div ref={stageRef} className="study-stage">
        <div className="study-heading">
          <div>
            <TextScramble as="p" className="section-kicker" text="02 / RETRIEVAL" />
            <h2 id="study-title">One question through the pipeline.</h2>
          </div>
          <p className="illustrative-label">ILLUSTRATIVE MODEL · SCROLL 3D</p>
        </div>
        <div className="study-steps" role="group" aria-label="Explore retrieval pipeline stages">
          {["Embed question", "Rank passages", "Cite page"].map((label, index) => (
            <button key={label} type="button" aria-pressed={stage === index + 1} onClick={() => goToStage(index + 1)}>
              <span>0{index + 1}</span>{label}
            </button>
          ))}
        </div>
        <div className="study-flow-perspective">
          <div className="study-flow study-flow-3d" ref={flowRef} data-stage={stage}>
            <div className="study-node question-node"><span className="node-number">01</span><span className="node-label">QUESTION</span><p>“What does the report say about page 14?”</p></div>
            <div className="study-node chunks-node"><span className="node-number">02</span><span className="node-label">TOP-K CHUNKS</span><div className="chunk-stack" aria-label={`${MODEL.candidates} retrieved and reranked to ${MODEL.topK} chunks`}>
              {similarities.map((score, index) => <div className="study-chunk" key={score}><span>CHUNK {String(index + 1).padStart(2, "0")}</span><span>{score.toFixed(2)}</span><i style={{ "--score": `${score * 100}%` } as React.CSSProperties} /></div>)}
            </div></div>
            <div className="study-node citation-node"><span className="node-number">03</span><span className="node-label">CITED PAGE</span><div className="mini-page"><span>DOCCHAT / SOURCE</span><i /><i /><i className="highlight-line" /><i /><i /><b>p.{citedPage}</b></div><p>Source page {citedPage}</p></div>
            <svg className="study-arc" viewBox="0 0 1000 360" preserveAspectRatio="none" aria-hidden="true">
              <path ref={pathRef} className="arc-base" d="M105 270 C270 30 410 35 500 170 S720 325 895 90" />
              <path ref={progressPathRef} className="arc-progress" d="M105 270 C270 30 410 35 500 170 S720 325 895 90" pathLength="1" />
              <circle ref={markerRef} className="study-marker" cx="105" cy="270" r="7" />
            </svg>
          </div>
        </div>
        <div className="study-readouts">
          <div><span>TOKENS</span><strong>{docTokens.toLocaleString("en-US")}</strong></div>
          <div><span>CHUNKS</span><strong>{chunkCount}</strong></div>
          <div><span>TOP-K</span><strong>{MODEL.topK} / {MODEL.candidates}</strong></div>
          <div><span>SIMILARITY</span><strong>{bestSimilarity.toFixed(2)}</strong></div>
          <div><span>PAGE CITED</span><strong>{citedPage}</strong></div>
        </div>
        <div className="study-progress" aria-hidden="true"><span ref={progressBarRef} /></div>
      </div>
    </section>
  );
}
