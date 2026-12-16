import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { Link, useParams } from "react-router";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { Cover } from "../components/Cover";
import { ArrowUpRight, SocialIcon } from "../components/Icons";
import { RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Production } from "../lib/types";
import { cn, pad2, paragraphs, videoEmbed } from "../lib/utils";
import NotFound from "./NotFound";

function ProductionCard({ item, index }: { item: Production; index: number }) {
  const { tf, t, path } = useI18n();
  const wide = index % 3 === 0;
  return (
    <FadeUp delay={(index % 2) * 0.08} className={cn(wide && "md:col-span-2")}>
      <Link to={path(`/productions/${item.slug}`)} className="group block" data-cursor={t("common.view")}>
        <div className={cn("relative overflow-hidden rounded-[26px] bg-ink-3", wide ? "aspect-[4/3] md:aspect-[21/9]" : "aspect-[4/3]")}>
          <div className="absolute inset-0 transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-[1.04]">
            <Cover src={item.cover} title={tf(item, "title")} />
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/20 to-transparent" />
          <span className="absolute start-5 top-5 rounded-full bg-ink/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">{tf(item, "kind")}</span>
          <span className="absolute end-5 top-5 text-sm font-semibold text-white/70 tabular-nums">{pad2(index + 1)}</span>
          <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-6 sm:inset-x-8 sm:bottom-8">
            <div className="min-w-0">
              <h2 className="display text-[clamp(2rem,4.5vw,4.5rem)] leading-none">{tf(item, "title")}</h2>
              {tf(item, "summary") && <p className="mt-3 max-w-xl text-white/65">{tf(item, "summary")}</p>}
            </div>
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-ink transition-colors duration-500 group-hover:bg-brand group-hover:text-white">
              <ArrowUpRight className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
            </span>
          </div>
        </div>
      </Link>
    </FadeUp>
  );
}

export default function Productions() {
  const { t } = useI18n();
  const { productions } = useSiteData();
  useTitle(t("nav.productions"));
  return (
    <>
      <PageHero label={t("productions.hero.label")} title={t("productions.hero.title")} text={t("productions.hero.text")} />
      <section className="container-x grid gap-6 pb-24 sm:pb-32 md:grid-cols-2 md:gap-8">
        {productions.map((p, i) => (
          <ProductionCard key={p.id} item={p} index={i} />
        ))}
      </section>
      <CTASection />
    </>
  );
}

export function ProductionDetail() {
  const { slug } = useParams();
  const { t, tf, path } = useI18n();
  const { productions } = useSiteData();
  const index = productions.findIndex((p) => p.slug === slug);
  const item = productions[index];
  useTitle(item ? tf(item, "title") : undefined);
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.2]);
  if (!item) return <NotFound />;

  const next = productions[(index + 1) % productions.length];
  const video = videoEmbed(item.video_url);
  const body = paragraphs(tf(item, "body"));

  return (
    <>
      <section className="pt-36 sm:pt-44">
        <div className="container-x">
          <FadeUp>
            <Link to={path("/productions")} className="eyebrow hover:text-white">
              <span className="text-brand">←</span> {t("nav.productions")}
            </Link>
          </FadeUp>
          <FadeUp delay={0.05} className="mt-6">
            <SectionLabel>{tf(item, "kind")}</SectionLabel>
          </FadeUp>
          <RevealText as="h1" text={tf(item, "title")} className="display mt-5 max-w-[16ch] text-[clamp(2.6rem,8vw,8.5rem)]" stagger={0.06} />
        </div>
        <div ref={ref} className="container-x mt-14">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] sm:aspect-[21/9]">
            <motion.div style={{ scale }} className="absolute inset-0">
              <Cover src={item.cover} title={tf(item, "title")} />
            </motion.div>
          </div>
        </div>
      </section>

      <section className="container-x grid gap-12 py-20 sm:py-28 lg:grid-cols-[2fr_1fr] lg:gap-24">
        <div className="space-y-6">
          {tf(item, "summary") && (
            <FadeUp>
              <p className="text-[clamp(1.4rem,2.4vw,2.2rem)] font-medium leading-snug">{tf(item, "summary")}</p>
            </FadeUp>
          )}
          {body.map((p, i) => (
            <FadeUp key={i} delay={0.08 + i * 0.05}>
              <p className="text-lg leading-relaxed text-white/65">{p}</p>
            </FadeUp>
          ))}
        </div>
        <FadeUp className="flex flex-col items-start gap-4 self-start lg:items-stretch">
          {item.logo && <img src={item.logo} alt="" className="mb-2 h-20 w-auto object-contain object-left" />}
          {item.channel_url && (
            <a href={item.channel_url} target="_blank" rel="noreferrer" className="btn btn-primary group">
              <SocialIcon name="youtube" className="h-5 w-5" />
              {t("productions.visit")}
              <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
            </a>
          )}
        </FadeUp>
      </section>

      {video && (
        <section className="container-x pb-16">
          <div className="aspect-video overflow-hidden rounded-[28px] bg-black">
            {video.type === "iframe" ? (
              <iframe src={video.src.replace("autoplay=1", "autoplay=0")} className="h-full w-full" allow="fullscreen; picture-in-picture" allowFullScreen title={tf(item, "title")} loading="lazy" />
            ) : (
              <video src={video.src} className="h-full w-full" controls playsInline preload="metadata" />
            )}
          </div>
        </section>
      )}

      {item.gallery.length > 0 && (
        <section className="container-x grid gap-6 pb-24 sm:grid-cols-2 sm:gap-8 sm:pb-32">
          {item.gallery.map((img, i) => (
            <RevealImage key={img + i} src={img} alt={`${tf(item, "title")} — ${i + 1}`} className={item.gallery.length % 2 === 1 && i === 0 ? "aspect-[16/9] rounded-[24px] sm:col-span-2" : "aspect-[4/5] rounded-[24px] sm:aspect-square"} />
          ))}
        </section>
      )}

      {next && next.id !== item.id && (
        <Link to={path(`/productions/${next.slug}`)} className="group relative block overflow-hidden border-t border-white/10" data-cursor={t("common.view")}>
          <div className="absolute inset-0 opacity-30 transition duration-1000 group-hover:scale-105 group-hover:opacity-50">
            <Cover src={next.cover} title={tf(next, "title")} />
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-ink/30" />
          <div className="container-x relative flex flex-col gap-6 py-28 sm:py-40">
            <span className="eyebrow">{t("productions.next")}</span>
            <span className="display flex items-center gap-6 text-[clamp(2.2rem,7vw,7rem)]">
              {tf(next, "title")}
              <ArrowUpRight className="h-[0.6em] w-[0.6em] shrink-0 text-brand transition-transform duration-700 group-hover:rotate-45 rtl:-scale-x-100" />
            </span>
          </div>
        </Link>
      )}
    </>
  );
}
