import { motion, useScroll, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Lang, Project } from "../lib/types";
import { SectionLabel, useTitle } from "../components/Common";
import { RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { ArrowUpRight } from "../components/Icons";
import { Lightbox } from "../components/marketing/Lightbox";
import { ShareButtons } from "../components/marketing/Share";
import { cn, lines, pad2, paragraphs, videoEmbed } from "../lib/utils";
import NotFound from "./NotFound";

/** Caption of a gallery image in the current language (falls back to English). */
function captionOf(project: Project, src: string, lang: Lang) {
  const c = project.gallery_captions?.[src];
  if (!c) return "";
  if (typeof c === "string") return c;
  return c[lang] || c.en || "";
}

export default function WorkDetail() {
  const { slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { projects, services } = useSiteData();
  const index = projects.findIndex((p) => p.slug === slug);
  const project = projects[index];
  useTitle(project ? tf(project, "title") : undefined);
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.25]);
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "20%"]);
  const [open, setOpen] = useState<number | null>(null);
  if (!project) return <NotFound />;

  const title = tf(project, "title");
  const service = services.find((s) => s.id === project.service_id);
  const next = projects[(index + 1) % projects.length];
  const video = videoEmbed(project.video_url);
  const meta = [
    { label: t("common.client"), value: project.client },
    { label: t("common.service"), value: service ? tf(service, "title") : "", to: service ? path(`/services/${service.slug}`) : undefined },
    { label: t("common.location"), value: tf(project, "location") },
    { label: t("common.year"), value: project.year },
  ].filter((m) => m.value);
  const scope = lines(tf(project, "scope")).map((l) => l.replace(/^[-•*]\s*/, ""));
  const tools = (project.tools || "").split(",").map((s) => s.trim()).filter(Boolean);
  const behance = /^https:\/\/(www\.)?(behance\.net|be\.net)\//i.test(project.behance_url || "") ? project.behance_url : "";
  const gallery = project.gallery.map((src, i) => ({ src, alt: captionOf(project, src, lang) || `${title} — ${i + 1}`, caption: captionOf(project, src, lang) }));

  return (
    <>
      <section className="pt-36 sm:pt-44">
        <div className="container-x">
          <FadeUp>
            <SectionLabel>{service ? tf(service, "title") : t("nav.works")}</SectionLabel>
          </FadeUp>
          <RevealText as="h1" text={title} className="display mt-6 max-w-[18ch] text-[clamp(2.4rem,7vw,7.5rem)]" stagger={0.05} />
        </div>
        <div ref={ref} className="container-x mt-14">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] sm:aspect-[16/9]">
            <motion.img src={project.cover} alt={title} style={{ scale, y }} className="absolute inset-0 h-full w-full object-cover" />
          </div>
        </div>
      </section>

      <section className="container-x grid gap-14 py-24 sm:py-32 lg:grid-cols-[1fr_2fr] lg:gap-24">
        <div className="space-y-10 self-start">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-1">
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
          {tools.length > 0 && (
            <FadeUp className="border-t border-white/12 pt-4">
              <p className="text-sm text-white/45">{t("work.tools")}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {tools.map((tool) => (
                  <li key={tool} className="rounded-full border border-white/15 px-3.5 py-1.5 text-sm text-white/80" dir="ltr">
                    {tool}
                  </li>
                ))}
              </ul>
            </FadeUp>
          )}
          {behance && (
            <FadeUp>
              <a href={behance} target="_blank" rel="noopener noreferrer" className="btn btn-ghost group">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                  <path d="M8.2 11.4c.8-.4 1.5-1.1 1.5-2.3C9.7 6.8 8 6 6 6H1v12h5.2c2 0 3.9-1 3.9-3.3 0-1.5-.7-2.7-1.9-3.3ZM3.4 8h2.2c.9 0 1.7.2 1.7 1.2 0 .9-.6 1.3-1.5 1.3H3.4V8Zm2.5 8H3.4v-3.3h2.5c1 0 1.8.4 1.8 1.6 0 1.3-.8 1.7-1.8 1.7ZM15 7h5v1.3h-5V7Zm2.6 2.3c-2.7 0-4.4 1.9-4.4 4.4 0 2.6 1.6 4.4 4.4 4.4 2 0 3.4-.9 4-2.9h-2.1c-.2.7-1.1 1.1-1.8 1.1-1.4 0-2.1-.8-2.1-2.1h6.1c.2-2.6-1.3-4.9-4.1-4.9Zm-2 3.5c.1-1.1.8-1.8 1.9-1.8 1.1 0 1.7.7 1.8 1.8h-3.7Z" />
                </svg>
                {t("work.behance")}
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:rotate-45 rtl:-scale-x-100" />
              </a>
            </FadeUp>
          )}
        </div>
        <div>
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
          {scope.length > 0 && (
            <FadeUp className="mt-14 border-t border-white/12 pt-8">
              <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("work.scope")}</h2>
              <ol className="mt-6 grid gap-x-10 gap-y-4 sm:grid-cols-2">
                {scope.map((item, i) => (
                  <li key={item + i} className="flex gap-4 border-b border-white/[0.08] pb-4">
                    <span className="font-mono text-sm text-brand tabular-nums">{pad2(i + 1)}</span>
                    <span className="text-lg text-white/85">{item}</span>
                  </li>
                ))}
              </ol>
            </FadeUp>
          )}
        </div>
      </section>

      {video && (
        <section className="container-x pb-16">
          <div className="aspect-video overflow-hidden rounded-[28px] bg-black">
            {video.type === "iframe" ? (
              <iframe src={video.src.replace("autoplay=1", "autoplay=0")} className="h-full w-full" allow="fullscreen; picture-in-picture" allowFullScreen title={title} loading="lazy" />
            ) : (
              <video src={video.src} className="h-full w-full" controls playsInline preload="metadata" />
            )}
          </div>
        </section>
      )}

      {gallery.length > 0 && (
        <section className="container-x pb-24 sm:pb-32" aria-label={t("work.gallery")}>
          <div className="mb-10 flex items-end justify-between gap-6 border-t border-white/12 pt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("work.gallery")}</h2>
            <span className="text-sm tabular-nums text-white/40">{pad2(gallery.length)}</span>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 sm:gap-8">
            {gallery.map((img, i) => {
              const wide = gallery.length % 2 === 1 && i === 0;
              return (
                <figure key={img.src + i} className={cn(wide && "sm:col-span-2")}>
                  <button type="button" onClick={() => setOpen(i)} className="group relative block w-full overflow-hidden rounded-[24px] text-start" data-cursor={t("common.view")} aria-label={`${img.alt} — ${i + 1} / ${gallery.length}`}>
                    <RevealImage src={img.src} alt={img.alt} className={cn("transition-transform duration-700 group-hover:scale-[1.02]", wide ? "aspect-[16/9] rounded-[24px]" : "aspect-[4/5] rounded-[24px] sm:aspect-[1/1]")} />
                    <span className="pointer-events-none absolute end-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-black/50 text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                      </svg>
                    </span>
                  </button>
                  {img.caption && <figcaption className="mt-3 text-sm leading-relaxed text-white/55">{img.caption}</figcaption>}
                </figure>
              );
            })}
          </div>
        </section>
      )}

      <section className="container-x pb-20">
        <ShareButtons title={title} label={t("work.share")} className="border-t border-white/12 pt-8" />
      </section>

      <Lightbox images={gallery} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />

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
