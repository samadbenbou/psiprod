import { Link } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { ScrollRevealText } from "../ScrollRevealText";
import { SectionLabel } from "../Common";
import { Counter } from "../Counter";
import { DrawLine, FadeUp } from "../Reveal";
import { ArrowUpRight, Star } from "../Icons";
import { VelocityMarquee } from "../Marquee";
import { Photo, initialsOf } from "../Photo";

export function ServicesMarquee() {
  const { tf } = useI18n();
  const { services } = useSiteData();
  if (!services.length) return null;
  return (
    <section className="relative border-y border-white/10 bg-ink" aria-hidden="true">
      <VelocityMarquee baseVelocity={-2.2} className="py-6 sm:py-8">
        {services.map((s, i) => (
          <span key={s.id} className="flex items-center">
            <span className={`display px-6 text-[clamp(2.2rem,6vw,6rem)] sm:px-10 ${i % 2 ? "text-outline text-white/80" : "text-white"}`}>{tf(s, "title")}</span>
            <Star className="h-8 w-8 text-brand sm:h-12 sm:w-12" />
          </span>
        ))}
      </VelocityMarquee>
    </section>
  );
}

export function Stats({ light = false }: { light?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-12 lg:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <FadeUp key={i} delay={i * 0.08}>
          <DrawLine className={light ? "text-ink/15" : "text-white/15"} delay={i * 0.08} />
          <div className="pt-6">
            <Counter value={t(`stats.${i}.value`)} className="block text-[clamp(3rem,6vw,5.5rem)] font-bold leading-none tracking-tight" />
            <p className={`mt-3 text-sm sm:text-base ${light ? "text-ink/60" : "text-white/55"}`}>{t(`stats.${i}.label`)}</p>
          </div>
        </FadeUp>
      ))}
    </div>
  );
}

export function Overview() {
  const { t, tf, path } = useI18n();
  const { team } = useSiteData();
  const founder = team[0];
  return (
    <section className="relative py-28 sm:py-36 lg:py-44">
      <div className="container-x grid gap-12 lg:grid-cols-[1fr_3fr] lg:gap-20">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <SectionLabel>{t("home.overview.label")}</SectionLabel>
          {founder && (
            <FadeUp className="mt-10 flex items-center gap-4">
              <Photo
                src={founder.photo}
                alt={founder.name}
                className="h-16 w-16 rounded-full object-cover ring-2 ring-brand/60"
                loading="lazy"
                fallback={<span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-ink-4 text-lg font-semibold ring-2 ring-brand/60">{initialsOf(founder.name)}</span>}
              />
              <div>
                <p className="text-sm text-white/50">{tf(founder, "role")}</p>
                <p className="font-semibold">{founder.name}</p>
              </div>
            </FadeUp>
          )}
        </div>
        <div>
          <ScrollRevealText text={t("home.overview.text")} highlight={1} className="text-[clamp(1.7rem,3.6vw,3.6rem)] font-medium leading-[1.18] tracking-tight" />
          <FadeUp className="mt-12">
            <Link to={path("/about")} className="group inline-flex items-center gap-3 text-lg font-medium">
              <span className="link-underline">{t("home.overview.more")}</span>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-brand transition-transform duration-500 group-hover:rotate-45">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </Link>
          </FadeUp>
        </div>
      </div>
      <div className="container-x mt-24 lg:mt-36">
        <Stats />
      </div>
    </section>
  );
}
