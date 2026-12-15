import Link from "next/link";
import FooterSupportFeedback from "@/components/FooterSupportFeedback";
import HalftoneShaderCanvas from "@/components/effects/HalftoneShaderCanvas";
import MaskReveal from "@/components/effects/MaskReveal";
import RippleSurface from "@/components/effects/RippleSurface";
import TextScramble from "@/components/effects/TextScramble";

export default function CloseSection() {
  return (
    <footer className="close-section">
      <HalftoneShaderCanvas />
      <div className="close-main">
        <div>
          <TextScramble as="p" className="section-kicker" text="DOCCHAT / PDF QUESTION ANSWERING" />
          <MaskReveal>
            <h2>Your PDFs, <em>answerable.</em></h2>
          </MaskReveal>
          <p className="close-fineprint">A cited answer starts with a page you can find again.</p>
        </div>
        <div className="close-actions">
          <RippleSurface>
            <Link className="button button-primary" href="/signup">Create account</Link>
          </RippleSurface>
          <RippleSurface>
            <a className="button button-secondary" href="https://github.com/zaptox369/Doc-Chat" target="_blank" rel="noreferrer">View on GitHub</a>
          </RippleSurface>
        </div>
      </div>
      <div className="close-meta-bar">
        <div className="close-stack"><span>NEXT.JS</span><i /> <span>FASTAPI</span><i /> <span>POSTGRESQL + PGVECTOR</span></div>
        <FooterSupportFeedback />
      </div>
      <div className="close-wordmark" aria-hidden="true">DocChat</div>
    </footer>
  );
}
