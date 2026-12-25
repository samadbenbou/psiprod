import { Link, useParams } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { CTASection, PageHero, ProjectCard, SectionLabel, useTitle } from "../components/Common";
import { ParallaxImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { ArrowUpRight, ServiceIcon, Star } from "../components/Icons";
import { moneyMad } from "../components/marketing/offers";
import { lines, paragraphs } from "../lib/utils";
import NotFound from "./NotFound";

export default function ServiceDetail() {
  const { slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { services, projects, posts, pages, settings } = useSiteData();
  const service = services.find((s) => s.slug === slug);
  useTitle(service ? tf(service, "title") : undefined, service?.[`seo_title_${lang}`]);
  if (!service) return <NotFound />;
  const related = projects.filter((p) => p.service_id === service.id);
  const guides = [
    ...pages.filter((p) => p.cover && p.service_id === service.id).map((p) => ({ to: `/${p.slug}`, title: tf(p, "title") })),
    // Articles tagged Marrakech stay on the blog (Samad, 2026-12-25).
    ...posts.filter((p) => p.service_id === service.id && !/\bmarrakech\b/i.test(p.tags || "")).map((p) => ({ to: `/blog/${p.slug}`, title: tf(p, "title") })),
  ].slice(0, 6);

  return (
    <>
      <PageHero label={t("nav.services")} title={tf(service, "title")} place={t("services.h1_place")} text={tf(service, "summary")}>
        <FadeUp delay={0.4} className="mt-10 grid h-16 w-16 place-items-center rounded-full border border-white/15">
          <ServiceIcon name={service.icon} className="h-7 w-7 text-brand" />
        </FadeUp>
      </PageHero>
      <section className="container-x">
        <ParallaxImage src={service.image} alt={tf(service, "title")} className="aspect-[16/10] rounded-[28px] sm:aspect-[21/9]" priority />
      </section>

      <section className="container-x grid gap-16 py-28 sm:py-36 lg:grid-cols-[1.4fr_1fr] lg:gap-24">
        <div className="prose-psi space-y-6 text-lg leading-relaxed text-white/75 sm:text-xl">
          {paragraphs(tf(service, "body")).map((p, i) => (
            <FadeUp key={i} delay={i * 0.08}>
              <p className={i === 0 ? "text-[clamp(1.4rem,2.2vw,2rem)] font-medium leading-snug text-white" : ""}>{p}</p>
            </FadeUp>
          ))}
        </div>
        <div className="rounded-[26px] border border-white/10 bg-ink-2 p-8 sm:p-10 lg:self-start">
          <SectionLabel as="h2">{t("common.deliverables")}</SectionLabel>
          <ul className="mt-8 divide-y divide-white/10">
            {lines(tf(service, "deliverables")).map((d, i) => (
              <FadeUp as="li" key={d} delay={i * 0.05} className="flex items-center gap-4 py-4 text-lg">
                <Star className="h-3.5 w-3.5 shrink-0 text-brand" />
                {d}
              </FadeUp>
            ))}
          </ul>
          {settings.promo?.orders && (
            <div className="mt-8 border-t border-white/10 pt-8">
              {!!service.online_price && (
                <p className="mb-5 flex items-baseline justify-between gap-4">
                  <span className="text-white/50">{t("order.price")}</span>
                  <span className="text-2xl font-bold">{moneyMad(service.online_price, lang)}</span>
                </p>
              )}
              <Link to={`${path("/order")}?service=${encodeURIComponent(service.slug)}`} className="btn btn-primary group w-full">
                {t("order.cta")}
                <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {related.length > 0 && (
        <section className="pb-28 sm:pb-36">
          <div className="container-x">
            <RevealText as="h2" text={t("common.related_works")} className="display text-[clamp(2.2rem,5vw,4.5rem)]" />
            <div className="mt-14 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p, i) => (
                <FadeUp key={p.id} delay={(i % 3) * 0.08}>
                  <ProjectCard project={p} />
                </FadeUp>
              ))}
            </div>
          </div>
        </section>
      )}
      {guides.length > 0 && (
        <section className="container-x pb-28 sm:pb-36">
          <SectionLabel as="h2">{t("common.guides")}</SectionLabel>
          <ul className="mt-8 divide-y divide-white/10 border-y border-white/10">
            {guides.map((g) => (
              <li key={g.to}>
                <Link to={path(g.to)} className="group flex items-center justify-between gap-6 py-6 text-xl font-semibold leading-snug transition-colors hover:text-brand sm:text-2xl">
                  {g.title}
                  <ArrowUpRight className="h-5 w-5 shrink-0 text-brand transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CTASection />
    </>
  );
}
