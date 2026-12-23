import { useTitle, CTASection } from "../components/Common";
import { Hero } from "../components/sections/Hero";
import { Overview, ServicesMarquee } from "../components/sections/Overview";
import { ServicesList } from "../components/sections/ServicesList";
import { WorksHorizontal } from "../components/sections/WorksHorizontal";
import { VisionMission } from "../components/sections/VisionMission";
import { HistoryStrip } from "../components/sections/History";
import { ClientsSection, Testimonials } from "../components/sections/ClientsSection";
import { NewsSection } from "./Blog";

export default function Home() {
  useTitle();
  return (
    <>
      <Hero />
      <ServicesMarquee />
      <Overview />
      <ServicesList />
      <WorksHorizontal />
      <VisionMission />
      <HistoryStrip />
      <ClientsSection />
      <Testimonials />
      <NewsSection />
      <CTASection />
    </>
  );
}
