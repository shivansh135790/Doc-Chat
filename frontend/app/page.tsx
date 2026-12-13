import Hero from "@/components/Hero";
import Navbar from "@/components/Navbar";
import PageChunks from "@/components/PageChunks";
import HowItWorksSlider from "@/components/HowItWorksSlider";
import PipelineStudy from "@/components/PipelineStudy";
import GroundingRows from "@/components/GroundingRows";
import EvaluationTable from "@/components/EvaluationTable";
import CloseSection from "@/components/CloseSection";

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="landing-main">
        <Hero />
        <PageChunks />
        <HowItWorksSlider />
        <PipelineStudy />
        <GroundingRows />
        <EvaluationTable />
      </main>
      <CloseSection />
    </>
  );
}
