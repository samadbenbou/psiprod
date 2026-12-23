import { motion, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Lang, Project } from "../lib/types";
import { SectionLabel, useTitle } from "../components/Common";
import { FadeUp, RevealText } from "../components/Reveal";
import { ArrowUpRight } from "../components/Icons";
import { ShareButtons } from "../components/marketing/Share";
import { cn, lines, pad2, paragraphs, videoEmbed } from "../lib/utils";
import NotFound from "./NotFound";
import { useSectionProgress } from "../components/useSectionProgress";

/** Caption of a gallery image in the current language (falls back to English). */
function captionOf(project: Project, src: string, lang: Lang) {
  const c = project.gallery_captions?.[src];
  if (!c) return "";
  if (typeof c === "string") return c;
  return c[lang] || c.en || "";
}

/**
 * One project image, shown whole at the full width of the page (no crop, no click). Keeps a
 * 16:10 placeholder until the file loads so lazy loading works and the page does not jump much.
 * Portrait images are limited to the screen height on large screens so they can be seen at once.
 */
function StackedImage({ src, alt }: { src: string; alt: string }) {
  const img = useRef<HTMLImageElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const measure = (el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth) setSize({ w: el.naturalWidth, h: el.naturalHeight });
  };
  useEffect(() => measure(img.current), [src]);
  if (failed) return null;
  const ratio = size ? size.w / size.h : 16 / 10;
  return (
    <div
      className={cn("mx-auto w-full overflow-hidden rounded-[20px] bg-ink-3 sm:rounded-[28px]", size && ratio < 1 && "lg:max-w-[var(--max-w)]")}
      style={{ aspectRatio: size ? `${size.w} / ${size.h}` : "16 / 10", ["--max-w" as string]: `calc(88svh * ${ratio.toFixed(4)})` }}
    >
      <img
        ref={img}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={(e) => measure(e.currentTarget)}
        onError={() => setFailed(true)}
        className={cn("block h-full w-full object-cover transition-opacity duration-700", size ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}

export default function WorkDetail() {
  const { slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { projects, services } = useSiteData();
  const index = projects.findIndex((p) => p.slug === slug);
  const project = projects[index];
  useTitle(project ? tf(project, "title") : undefined, project?.[`seo_title_${lang}`]);
  const ref = useRef<HTMLDivElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start start", "end start"], 0);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.25]);
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "20%"]);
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
          <div className="space-y-8 sm:space-y-14">
            {gallery.map((img, i) => (
              <FadeUp key={img.src + i}>
                <figure>
                  <StackedImage src={img.src} alt={img.alt} />
                  {img.caption && <figcaption className="mx-auto mt-4 max-w-3xl text-center text-sm leading-relaxed text-white/55 sm:text-base">{img.caption}</figcaption>}
                </figure>
              </FadeUp>
            ))}
          </div>
        </section>
      )}

      <section className="container-x pb-20">
        <ShareButtons title={title} label={t("work.share")} className="border-t border-white/12 pt-8" />
      </section>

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
