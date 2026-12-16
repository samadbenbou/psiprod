import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { ParallaxImage, RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { Stats } from "../components/sections/Overview";
import { VisionMission, Timeline } from "../components/sections/VisionTimeline";
import { ClientsSection } from "../components/sections/ClientsSection";
import { paragraphs } from "../lib/utils";

export default function About() {
  const { t, tf } = useI18n();
  const { team } = useSiteData();
  useTitle(t("meta.about.title"));
  return (
    <>
      <PageHero label={t("about.hero.label")} title={t("about.hero.title")} text={t("about.hero.text")} />
      <section className="container-x">
        <ParallaxImage src="/media/works/green-eyes-awards.webp" className="aspect-[16/9] rounded-[28px] sm:aspect-[21/9]" priority />
      </section>

      <section className="container-x grid gap-12 py-28 sm:py-36 lg:grid-cols-[1fr_2fr] lg:gap-20">
        <div>
          <SectionLabel>{t("about.story.label")}</SectionLabel>
          <FadeUp className="mt-10 hidden lg:block">
            <img src="/media/brand/mark-3d.webp" alt="" className="w-full max-w-[280px] animate-float opacity-80" loading="lazy" />
          </FadeUp>
        </div>
        <div className="space-y-8">
          {paragraphs(t("about.story.text")).map((p, i) => (
            <FadeUp key={i} delay={i * 0.1}>
              <p className={i === 0 ? "text-[clamp(1.5rem,2.6vw,2.4rem)] font-medium leading-snug" : "text-lg leading-relaxed text-white/65 sm:text-xl"}>{p}</p>
            </FadeUp>
          ))}
          <div className="pt-12">
            <Stats />
          </div>
        </div>
      </section>

      <VisionMission />
      <Timeline />

      {team.length > 0 && (
        <section className="py-28 sm:py-36">
          <div className="container-x">
            <SectionLabel>{t("about.team.label")}</SectionLabel>
            <RevealText as="h2" text={t("about.team.title")} className="display mt-6 text-[clamp(2.4rem,5vw,5rem)]" />
            <div className="mt-16 grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
              {team.map((m, i) => (
                <FadeUp key={m.id} delay={i * 0.1} className="group">
                  <RevealImage src={m.photo} alt={m.name} className="aspect-[4/5] rounded-[22px] grayscale transition duration-700 group-hover:grayscale-0" />
                  <h3 className="mt-6 text-2xl font-semibold">{m.name}</h3>
                  <p className="mt-1 text-brand">{tf(m, "role")}</p>
                  {tf(m, "bio") && <p className="mt-4 text-white/60">{tf(m, "bio")}</p>}
                </FadeUp>
              ))}
            </div>
          </div>
        </section>
      )}

      <ClientsSection />
      <CTASection />
    </>
  );
}
