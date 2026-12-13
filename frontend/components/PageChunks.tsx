import MaskReveal from "@/components/effects/MaskReveal";
import TextScramble from "@/components/effects/TextScramble";

const PAGE = { width: 210, height: 297, marginX: 22, marginY: 24, textHeight: 249 };
const MODEL = { tokens: 1200, chunkSize: 500, overlap: 75 };
const chunkCount = Math.ceil((MODEL.tokens - MODEL.overlap) / (MODEL.chunkSize - MODEL.overlap));
const boundaryTokens = Array.from({ length: chunkCount - 1 }, (_, index) => (index + 1) * (MODEL.chunkSize - MODEL.overlap));
const boundaryY = (token: number) => PAGE.marginY + (token / MODEL.tokens) * PAGE.textHeight;

export default function PageChunks() {
  return (
    <section className="page-chunks" id="how-it-works" aria-labelledby="chunks-title">
      <div className="chunks-copy">
        <TextScramble as="p" className="section-kicker" text="01 / INGESTION" />
        <MaskReveal>
          <h2 id="chunks-title">Every answer starts as a page.</h2>
        </MaskReveal>
        <MaskReveal delayMs={80}>
          <p className="section-lede">Text is extracted one page at a time, divided into overlapping passages, and stored with its page number for retrieval.</p>
        </MaskReveal>
        <MaskReveal delayMs={140}>
          <dl className="process-list">
            <div><dt>INGEST</dt><dd>PyMuPDF text per page</dd><span>PAGE LEVEL</span></div>
            <div><dt>CHUNK</dt><dd>About 500 tokens, 50–100 overlap, page number kept</dd><span>≈{chunkCount} / SAMPLE</span></div>
            <div><dt>EMBED</dt><dd>Batched and stored in pgvector</dd><span>VECTOR</span></div>
            <div><dt>SCOPE</dt><dd>Every query filtered by user_id</dd><span>ISOLATED</span></div>
          </dl>
        </MaskReveal>
      </div>
      <MaskReveal direction="left" delayMs={120}>
        <figure className="page-diagram">
          <svg viewBox="0 0 500 320" role="img" aria-labelledby="a4-title a4-desc">
            <title id="a4-title">A4 page divided into overlapping chunks</title>
            <desc id="a4-desc">A page drawn at 210 by 297 units, showing three chunks and two 75-token overlap boundaries from a sample of 1200 tokens.</desc>
            <rect className="a4-outline" x="20" y="11.5" width={PAGE.width} height={PAGE.height} />
            <rect className="a4-text-margin" x={20 + PAGE.marginX} y={11.5 + PAGE.marginY} width={PAGE.width - PAGE.marginX * 2} height={PAGE.textHeight} />
            {Array.from({ length: 11 }, (_, index) => <line key={`text-${index}`} className="a4-text-line" x1="48" x2={index % 3 === 2 ? 174 : 190} y1={47 + index * 19} y2={47 + index * 19} />)}
            {boundaryTokens.map((token, index) => {
              const y = 11.5 + boundaryY(token);
              const overlapY = 11.5 + boundaryY(token + MODEL.overlap / 2);
              return <g key={token}>
                <line className="a4-chunk-mark" x1="40" x2="198" y1={y} y2={y} />
                <line className="a4-overlap-mark" x1="196" x2="204" y1={y} y2={overlapY} />
                <path className="a4-leader" d={`M204 ${overlapY} H260 L282 ${90 + index * 112}`} />
              </g>;
            })}
            <text className="diagram-label" x="290" y="93">CHUNK 2</text>
            <text className="diagram-label pigment-label" x="290" y="108">OVERLAP 75 TOK</text>
            <path className="a4-leader" d="M230 274 H260 L282 238" />
            <text className="diagram-label" x="290" y="242">PAGE 14</text>
            <text className="diagram-note" x="20" y="319">A4 / 210 × 297 MM · SAMPLE: 1,200 TOKENS · 500 / 75 CHUNK MODEL</text>
          </svg>
          <figcaption>CHUNK BOUNDARIES FOLLOW THE SAMPLE TOKEN MODEL</figcaption>
        </figure>
      </MaskReveal>
    </section>
  );
}
