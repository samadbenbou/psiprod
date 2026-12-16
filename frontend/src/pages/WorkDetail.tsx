import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { Link, useParams } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { SectionLabel, useTitle } from "../components/Common";
import { RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { ArrowUpRight } from "../components/Icons";
import { paragraphs, videoEmbed } from "../lib/utils";
import NotFound from "./NotFound";

export default function WorkDetail() {
  const { slug } = useParams();
  const { t, tf, path } = useI18n();
  const { projects, services } = useSiteData();
  const index = projects.findIndex((p) => p.slug === slug);
  const project = projects[index];
  useTitle(project ? tf(project, "title") : undefined);
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.25]);
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "20%"]);
  if (!project) return <NotFound />;

  const service = services.find((s) => s.id === project.service_id);
  const next = projects[(index + 1) % projects.length];
  const video = videoEmbed(project.video_url);
  const meta = [
    { label: t("common.client"), value: project.client },
    { label: t("common.service"), value: service ? tf(service, "title") : "", to: service ? path(`/services/${service.slug}`) : undefined },
    { label: t("common.location"), value: tf(project, "location") },
    { label: t("common.year"), value: project.year },
  ].filter((m) => m.value);

  return (
    <>
      <section className="pt-36 sm:pt-44">
        <div className="container-x">
          <FadeUp>
            <SectionLabel>{service ? tf(service, "title") : t("nav.works")}</SectionLabel>
          </FadeUp>
          <RevealText as="h1" text={tf(project, "title")} className="display mt-6 max-w-[18ch] text-[clamp(2.4rem,7vw,7.5rem)]" stagger={0.05} />
        </div>
        <div ref={ref} className="container-x mt-14">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] sm:aspect-[16/9]">
            <motion.img src={project.cover} alt={tf(project, "title")} style={{ scale, y }} className="absolute inset-0 h-full w-full object-cover" />
          </div>
        </div>
      </section>

      <section className="container-x grid gap-14 py-24 sm:py-32 lg:grid-cols-[1fr_2fr] lg:gap-24">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 self-start lg:grid-cols-1">
          {meta.map((m, i) => (
            <FadeUp key={m.label} delay={i * 0.06} className="border-t border-white/12 pt-4">
              <dt className="text-sm text-white/45">{m.label}</dt>
              <dd className="mt-1 text-lg font-medium">
                {m.to ? (
                  <Link to={m.to} className="link-underline">
                    {m.value}
                  </Link>
                ) : (
                  m.value
                )}
              </dd>
            </FadeUp>
          ))}
        </dl>
        <div className="space-y-6">
          <FadeUp>
            <p className="text-[clamp(1.4rem,2.4vw,2.2rem)] font-medium leading-snug">{tf(project, "summary")}</p>
          </FadeUp>
          {paragraphs(tf(project, "body")).map((p, i) => (
            <FadeUp key={i} delay={0.1 + i * 0.06}>
              <p className="text-lg leading-relaxed text-white/65">{p}</p>
            </FadeUp>
          ))}
        </div>
      </section>

      {video && (
        <section className="container-x pb-16">
          <div className="aspect-video overflow-hidden rounded-[28px] bg-black">
            {video.type === "iframe" ? (
              <iframe src={video.src.replace("autoplay=1", "autoplay=0")} className="h-full w-full" allow="fullscreen; picture-in-picture" allowFullScreen title={tf(project, "title")} loading="lazy" />
            ) : (
              <video src={video.src} className="h-full w-full" controls playsInline preload="metadata" />
            )}
          </div>
        </section>
      )}

      {project.gallery.length > 0 && (
        <section className="container-x grid gap-6 pb-24 sm:grid-cols-2 sm:gap-8 sm:pb-32">
          {project.gallery.map((img, i) => (
            <RevealImage
              key={img + i}
              src={img}
              alt={`${tf(project, "title")} — ${i + 1}`}
              className={project.gallery.length % 2 === 1 && i === 0 ? "aspect-[16/9] rounded-[24px] sm:col-span-2" : "aspect-[4/5] rounded-[24px] sm:aspect-[1/1]"}
            />
          ))}
        </section>
      )}

      {next && next.id !== project.id && (
        <Link to={path(`/works/${next.slug}`)} className="group relative block overflow-hidden border-t border-white/10" data-cursor={t("common.view")}>
          <img src={next.cover} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30 transition duration-1000 group-hover:scale-105 group-hover:opacity-50" loading="lazy" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-ink/30" />
          <div className="container-x relative flex flex-col gap-6 py-28 sm:py-40">
            <span className="eyebrow">{t("common.next_project")}</span>
            <span className="display flex items-center gap-6 text-[clamp(2.2rem,7vw,7rem)]">
              {tf(next, "title")}
              <ArrowUpRight className="h-[0.6em] w-[0.6em] shrink-0 text-brand transition-transform duration-700 group-hover:rotate-45" />
            </span>
          </div>
        </Link>
      )}
    </>
  );
}
