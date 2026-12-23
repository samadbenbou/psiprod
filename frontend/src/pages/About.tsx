import { useEffect } from "react";
import { useLocation } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { ButtonLink, CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { CcmCard, ToolTile, useStudio } from "../components/careers/studio";
import { ParallaxImage, RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { Stats } from "../components/sections/Overview";
import { VisionMission } from "../components/sections/VisionMission";
import { HistoryChapters } from "../components/sections/History";
import { ClientsSection } from "../components/sections/ClientsSection";
import { paragraphs } from "../lib/utils";

export default function About() {
  const { t, tf, path } = useI18n();
  const { team } = useSiteData();
  const { tools } = useStudio();
  useTitle(t("meta.about.title"));
  const { hash } = useLocation();
  // "Our full history" on the home page opens this page at the history, once the page change has reset the scroll.
  useEffect(() => {
    if (hash !== "#history") return;
    const timer = window.setTimeout(() => document.getElementById("history")?.scrollIntoView({ behavior: "instant" }), 80);
    return () => window.clearTimeout(timer);
  }, [hash]);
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
      <HistoryChapters />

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
            <FadeUp className="mt-16">
              <ButtonLink to={path("/team")} variant="ghost">
                {t("about.team.more")}
              </ButtonLink>
            </FadeUp>
          </div>
        </section>
      )}

      {/* Tools & filming authorization (edited in /admin/studio) */}
      <section className="container-x grid gap-14 pb-28 sm:pb-36 lg:grid-cols-2 lg:gap-20">
        {tools.length > 0 && (
          <div>
            <SectionLabel>{t("team.tools.label")}</SectionLabel>
            <h2 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">{t("team.tools.title")}</h2>
            <p className="mt-4 max-w-lg text-white/60">{t("team.tools.text")}</p>
            <FadeUp className="mt-10 grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {tools.map((tool) => (
                <ToolTile key={tool.name} tool={tool} size="sm" />
              ))}
            </FadeUp>
          </div>
        )}
        <FadeUp className="lg:pt-2">
          <CcmCard compact />
        </FadeUp>
      </section>

      <ClientsSection />
      <CTASection />
    </>
  );
}
