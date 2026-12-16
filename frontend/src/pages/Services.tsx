import { Link } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { ArrowUpRight, ServiceIcon } from "../components/Icons";
import { lines, pad2 } from "../lib/utils";

export default function Services() {
  const { t, tf, path } = useI18n();
  const { services } = useSiteData();
  useTitle(t("meta.services.title"));
  return (
    <>
      <PageHero label={t("services.hero.label")} title={t("services.hero.title")} text={t("services.hero.text")} />

      <section className="container-x space-y-24 pb-28 sm:space-y-36 sm:pb-36">
        {services.map((s, i) => (
          <article key={s.id} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
            <Link to={path(`/services/${s.slug}`)} className={`group block ${i % 2 ? "lg:order-2" : ""}`} data-cursor={t("common.discover")}>
              <RevealImage src={s.image} alt={tf(s, "title")} className="aspect-[4/3] rounded-[26px]" />
            </Link>
            <div>
              <FadeUp className="flex items-center gap-4 text-white/45">
                <span className="text-sm font-semibold tabular-nums">{pad2(i + 1)}</span>
                <span className="h-px w-10 bg-white/20" />
                <ServiceIcon name={s.icon} className="h-6 w-6 text-brand" />
              </FadeUp>
              <RevealText as="h2" text={tf(s, "title")} className="display mt-6 text-[clamp(2.4rem,5vw,4.8rem)]" />
              <FadeUp delay={0.1}>
                <p className="mt-6 text-lg leading-relaxed text-white/65">{tf(s, "summary")}</p>
                <ul className="mt-8 flex flex-wrap gap-2">
                  {lines(tf(s, "deliverables")).map((d) => (
                    <li key={d} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/75">
                      {d}
                    </li>
                  ))}
                </ul>
                <Link to={path(`/services/${s.slug}`)} className="group mt-10 inline-flex items-center gap-3 font-medium">
                  <span className="link-underline">{t("common.discover")}</span>
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-brand transition-transform duration-500 group-hover:rotate-45">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </Link>
              </FadeUp>
            </div>
          </article>
        ))}
      </section>

      <section className="bg-paper py-28 text-ink sm:py-36">
        <div className="container-x">
          <SectionLabel dark>{t("services.process.label")}</SectionLabel>
          <RevealText as="h2" text={t("services.process.title")} className="display mt-6 text-[clamp(2.4rem,6vw,6rem)]" />
          <div className="mt-16 grid gap-px overflow-hidden rounded-[26px] bg-ink/10 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <FadeUp key={n} delay={n * 0.08} className="group bg-paper p-8 transition-colors duration-500 hover:bg-ink hover:text-white sm:p-10">
                <span className="text-6xl font-bold text-brand">{pad2(n)}</span>
                <h3 className="mt-12 text-2xl font-semibold">{t(`services.process.${n}.title`)}</h3>
                <p className="mt-4 leading-relaxed text-ink/60 transition-colors group-hover:text-white/65">{t(`services.process.${n}.text`)}</p>
              </FadeUp>
            ))}
          </div>
        </div>
      </section>
      <CTASection />
    </>
  );
}
