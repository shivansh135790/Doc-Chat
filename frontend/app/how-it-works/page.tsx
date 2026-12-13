import Link from "next/link";
import HowItWorksSlider from "@/components/HowItWorksSlider";
import Navbar from "@/components/Navbar";

export default function HowItWorksPage() {
  return (
    <>
      <Navbar />
      <main className="how-page">
        <div className="how-page-intro">
          <p className="section-kicker">DOCCHAT / THE PROCESS</p>
          <h1>From a PDF to an answer you can <em>trace.</em></h1>
          <p>Move through the steps to see how a document becomes a grounded, page-cited response.</p>
        </div>
        <HowItWorksSlider />
        <div className="how-page-footer">
          <span>YOUR DOCUMENTS STAY THE SOURCE OF THE ANSWER.</span>
          <Link className="button button-primary" href="/signup">Start free</Link>
        </div>
      </main>
    </>
  );
}
