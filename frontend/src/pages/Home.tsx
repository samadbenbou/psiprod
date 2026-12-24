import { useTitle, CTASection } from "../components/Common";
import { Hero } from "../components/sections/Hero";
import { Overview, ServicesMarquee } from "../components/sections/Overview";
import { ServicesList } from "../components/sections/ServicesList";
import { WorksHorizontal } from "../components/sections/WorksHorizontal";
import { VisionMission, Timeline } from "../components/sections/VisionTimeline";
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
      <Timeline />
      <ClientsSection />
      <Testimonials />
      <NewsSection />
      <CTASection />
    </>
  );
}
