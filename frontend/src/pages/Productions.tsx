import { AnimatePresence, motion, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { Cover } from "../components/Cover";
import { ArrowUpRight, PlayIcon, SocialIcon } from "../components/Icons";
import { LogoMark } from "../components/Logo";
import { RevealImage } from "../components/Parallax";
import { FadeUp } from "../components/Reveal";
import { useLenis } from "../components/SmoothScroll";
import { Lightbox } from "../components/marketing/Lightbox";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Production, ProductionVideo } from "../lib/types";
import { cn, formatDate, pad2, paragraphs } from "../lib/utils";
import { isYoutubeChannel, isYoutubeUrl, subscribeUrl, videoSource, videoThumb, youtubeId } from "../lib/video";
import NotFound from "./NotFound";
import { useSectionProgress } from "../components/useSectionProgress";

const PAGE_SIZE = 12;

/** "1 video" / "12 videos" in the current language. */
function useVideoCount() {
  const { t } = useI18n();
  return (n: number) => (n === 1 ? t("productions.video_one") : t("productions.video_many").replace("{n}", String(n)));
}

/** Videos of each production, in display order. */
function useVideosOf(productionId: number | undefined) {
  const { production_videos } = useSiteData();
  return useMemo(() => (production_videos ?? []).filter((v) => v.production_id === productionId), [production_videos, productionId]);
}

function ProductionCard({ item, index }: { item: Production; index: number }) {
  const { tf, t, path } = useI18n();
  const count = useVideosOf(item.id).length;
  const videoCount = useVideoCount();
  const wide = index % 3 === 0;
  const youtube = isYoutubeUrl(item.channel_url);
  return (
    <FadeUp delay={(index % 2) * 0.08} className={cn("relative", wide && "md:col-span-2")}>
      <Link to={path(`/productions/${item.slug}`)} className="group block" data-cursor={t("common.view")}>
        <div className={cn("relative overflow-hidden rounded-[26px] bg-ink-3", wide ? "aspect-[4/3] md:aspect-[21/9]" : "aspect-[4/3]")}>
          <div className="absolute inset-0 transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-[1.04]">
            <Cover src={item.cover} title={tf(item, "title")} />
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/20 to-transparent" />
          <div className="absolute start-5 top-5 flex flex-wrap gap-2 pe-28">
            {tf(item, "kind") && <span className="rounded-full bg-ink/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur touch:backdrop-blur-none">{tf(item, "kind")}</span>}
            {count > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur touch:backdrop-blur-none">
                <PlayIcon className="h-3 w-3 text-brand" />
                {videoCount(count)}
              </span>
            )}
          </div>
          {!youtube && <span className="absolute end-5 top-5 text-sm font-semibold text-white/70 tabular-nums">{pad2(index + 1)}</span>}
          <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-6 sm:inset-x-8 sm:bottom-8">
            <div className="min-w-0">
              <h2 className="display text-[clamp(2rem,4.5vw,4.5rem)]">{tf(item, "title")}</h2>
              {tf(item, "summary") && <p className="mt-3 max-w-xl text-white/65">{tf(item, "summary")}</p>}
            </div>
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-ink transition-colors duration-500 group-hover:bg-brand group-hover:text-white">
              <ArrowUpRight className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
            </span>
          </div>
        </div>
      </Link>
      {youtube && (
        // Outside the card link (a link cannot contain another link).
        <a
          href={item.channel_url}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute end-4 top-4 z-10 inline-flex items-center gap-2 rounded-full bg-brand px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-black/30 transition-colors hover:bg-white hover:text-ink sm:end-5 sm:top-5"
          aria-label={`${t("productions.youtube")} — ${tf(item, "title")}`}
        >
          <SocialIcon name="youtube" className="h-4 w-4" />
          YouTube
          <ArrowUpRight className="h-3 w-3 rtl:-scale-x-100" />
        </a>
      )}
    </FadeUp>
  );
}

export default function Productions() {
  const { t } = useI18n();
  const { productions } = useSiteData();
  useTitle(t("meta.productions.title") || t("nav.productions"));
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

/* ================================================================== channel page */

/** Thumbnail with a branded background that stays when the image is missing or cannot load. */
function VideoThumb({ src, className = "", priority = false }: { src: string; className?: string; priority?: boolean }) {
  const [failed, setFailed] = useState("");
  return (
    <div className={cn("overflow-hidden bg-[radial-gradient(120%_90%_at_10%_0%,rgba(237,33,35,0.38),transparent_55%),linear-gradient(160deg,#1c1d20,#0b0b0c)]", className)}>
      <LogoMark className="absolute -bottom-[22%] -end-[10%] h-[80%] w-[80%] opacity-[0.1]" mono />
      {src && failed !== src && (
        <img src={src} alt="" loading={priority ? "eager" : "lazy"} decoding="async" onError={() => setFailed(src)} className="absolute inset-0 h-full w-full object-cover" />
      )}
    </div>
  );
}

/** Plain text with clickable links (video descriptions often contain some). */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-white underline decoration-white/30 underline-offset-4 hover:decoration-brand" dir="ltr">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

type PlayableVideo = Pick<ProductionVideo, "id" | "video_url" | "thumbnail"> & { title: string };

/**
 * Main player. YouTube / Vimeo load nothing until the visitor presses play (thumbnail + play button first);
 * uploaded files use the browser's own player.
 */
function Player({ video, playing, onPlay, poster }: { video: PlayableVideo; playing: boolean; onPlay: () => void; poster?: string }) {
  const { t } = useI18n();
  const source = videoSource(video.video_url);
  const thumb = videoThumb(video) || poster || "";
  if (source?.kind === "file") {
    return <video key={video.id} src={source.src} poster={thumb || undefined} className="absolute inset-0 h-full w-full bg-black object-contain" controls playsInline preload="metadata" autoPlay={playing} />;
  }
  if (source && playing) {
    return (
      <iframe
        key={video.id}
        src={source.embed}
        title={video.title}
        className="absolute inset-0 h-full w-full"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }
  const content = (
    <>
      <VideoThumb src={thumb} priority className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]" />
      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/20" />
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-brand text-white shadow-[0_10px_40px_rgba(237,33,35,0.45)] transition-transform duration-500 group-hover:scale-110 sm:h-20 sm:w-20">
          <PlayIcon className="ms-1 h-7 w-7 sm:h-8 sm:w-8" />
        </span>
      </span>
      {source && (
        <span className="absolute bottom-4 start-4 inline-flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white/85 backdrop-blur touch:backdrop-blur-none">
          {source.kind === "youtube" ? <SocialIcon name="youtube" className="h-4 w-4" /> : null}
          {source.kind === "youtube" ? "YouTube" : "Vimeo"}
        </span>
      )}
    </>
  );
  if (!source) {
    // Unknown link: open it in a new tab.
    return (
      <a href={video.video_url} target="_blank" rel="noopener noreferrer" className="group absolute inset-0" aria-label={`${t("productions.play")} — ${video.title}`}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" onClick={onPlay} className="group absolute inset-0 w-full text-start" aria-label={`${t("productions.play")} — ${video.title}`} data-cursor={t("productions.play")}>
      {content}
    </button>
  );
}

function VideoCard({ video, active, onSelect }: { video: ProductionVideo; active: boolean; onSelect: () => void }) {
  const { t, tf, lang } = useI18n();
  const title = tf(video, "title");
  const source = videoSource(video.video_url);
  return (
    <article className="group">
      <button type="button" onClick={onSelect} className="block w-full text-start" aria-current={active ? "true" : undefined} data-cursor={t("productions.play")}>
        <div className={cn("relative aspect-video overflow-hidden rounded-2xl ring-1 transition-shadow duration-300", active ? "ring-2 ring-brand" : "ring-white/10")}>
          <VideoThumb src={videoThumb(video)} className="absolute inset-0 transition-transform duration-700 ease-[var(--ease-expo)] group-hover:scale-[1.05]" />
          <span className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/30" />
          <span className={cn("absolute inset-0 grid place-items-center transition-opacity duration-300", active ? "opacity-0" : "opacity-0 group-hover:opacity-100")}>
            <span className="grid h-12 w-12 place-items-center rounded-full bg-brand text-white">
              <PlayIcon className="ms-0.5 h-5 w-5" />
            </span>
          </span>
          {active && (
            <span className="absolute start-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-brand px-2.5 py-1 text-[11px] font-semibold text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              {t("productions.now_playing")}
            </span>
          )}
          {video.duration && (
            <span className="absolute bottom-2.5 end-2.5 rounded-md bg-black/80 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white" dir="ltr">
              {video.duration}
            </span>
          )}
        </div>
        <h3 className={cn("mt-4 line-clamp-2 text-[17px] font-semibold leading-snug transition-colors", active ? "text-white" : "text-white/85 group-hover:text-white")} dir="auto">
          {title}
        </h3>
      </button>
      <div className="mt-2 flex items-center justify-between gap-3 text-sm text-white/45">
        {video.published_at ? <time dateTime={video.published_at.slice(0, 10)}>{formatDate(video.published_at, lang)}</time> : <span />}
        {source?.kind === "youtube" && (
          <a href={source.watch} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1.5 text-white/55 transition-colors hover:text-brand" aria-label={`${t("productions.youtube")} — ${title}`}>
            <SocialIcon name="youtube" className="h-4 w-4" />
            YouTube
            <ArrowUpRight className="h-3 w-3 rtl:-scale-x-100" />
          </a>
        )}
      </div>
    </article>
  );
}

/** Channel buttons: "Watch on YouTube" (or "Visit the channel") and "Subscribe" for YouTube channels. */
function ChannelButtons({ item, className = "" }: { item: Production; className?: string }) {
  const { t } = useI18n();
  if (!item.channel_url) return null;
  const youtube = isYoutubeUrl(item.channel_url);
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      <a href={item.channel_url} target="_blank" rel="noopener noreferrer" className="btn btn-primary group max-sm:flex-1 max-sm:gap-2 max-sm:px-4">
        {youtube ? <SocialIcon name="youtube" className="h-5 w-5 shrink-0" /> : null}
        {youtube ? t("productions.youtube") : t("productions.visit")}
        <ArrowUpRight className="h-4 w-4 shrink-0 transition-transform duration-500 group-hover:rotate-45 max-[359px]:hidden rtl:-scale-x-100" />
      </a>
      {isYoutubeChannel(item.channel_url) && (
        <a href={subscribeUrl(item.channel_url)} target="_blank" rel="noopener noreferrer" className="btn btn-ghost max-sm:gap-2 max-sm:px-5">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
          {t("productions.subscribe")}
        </a>
      )}
    </div>
  );
}

/** Summary, page text, the production's own video link (if not already a channel video) and the gallery. */
function AboutSection({ item, videos }: { item: Production; videos: ProductionVideo[] }) {
  const { t, tf } = useI18n();
  const [open, setOpen] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const title = tf(item, "title");
  const body = paragraphs(tf(item, "body"));
  const ownVideo = item.video_url && !videos.some((v) => v.video_url === item.video_url || (youtubeId(v.video_url) && youtubeId(v.video_url) === youtubeId(item.video_url))) ? item.video_url : "";
  const gallery = item.gallery.map((src, i) => ({ src, alt: `${title} — ${i + 1}` }));
  const hasText = !!tf(item, "summary") || body.length > 0;
  return (
    <>
      {hasText && (
        <section className="container-x py-14 sm:py-20">
          <div className="max-w-4xl space-y-6">
            {tf(item, "summary") && (
              <FadeUp>
                <p className="text-[clamp(1.4rem,2.4vw,2.2rem)] font-medium leading-snug">{tf(item, "summary")}</p>
              </FadeUp>
            )}
            {body.map((p, i) => (
              <FadeUp key={i} delay={0.06 + i * 0.05}>
                <p className="text-lg leading-relaxed text-white/65">{p}</p>
              </FadeUp>
            ))}
          </div>
        </section>
      )}
      {ownVideo && (
        <section className={cn("container-x pb-16", !hasText && "pt-14")}>
          <div className="relative aspect-video overflow-hidden rounded-[28px] bg-black">
            <Player video={{ id: -1, video_url: ownVideo, thumbnail: "", title }} playing={playing} onPlay={() => setPlaying(true)} poster={item.cover} />
          </div>
        </section>
      )}
      {gallery.length > 0 && (
        <section className={cn("container-x pb-24 sm:pb-32", !hasText && !ownVideo && "pt-14")} aria-label={t("work.gallery")}>
          <div className="mb-10 flex items-end justify-between gap-6 border-t border-white/12 pt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("work.gallery")}</h2>
            <span className="text-sm tabular-nums text-white/40">{pad2(gallery.length)}</span>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 sm:gap-8">
            {gallery.map((img, i) => {
              const wide = gallery.length % 2 === 1 && i === 0;
              return (
                <button key={img.src + i} type="button" onClick={() => setOpen(i)} className={cn("group relative block w-full overflow-hidden rounded-[24px] text-start", wide && "sm:col-span-2")} data-cursor={t("common.view")} aria-label={`${img.alt} — ${i + 1} / ${gallery.length}`}>
                  <RevealImage src={img.src} alt={img.alt} className={cn("transition-transform duration-700 group-hover:scale-[1.02]", wide ? "aspect-[16/9] rounded-[24px]" : "aspect-[4/5] rounded-[24px] sm:aspect-square")} />
                </button>
              );
            })}
          </div>
          <Lightbox images={gallery} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
        </section>
      )}
    </>
  );
}

function Tab({ active, onClick, children, count }: { active: boolean; onClick: () => void; children: ReactNode; count?: number }) {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick} className={cn("relative pb-4 text-[15px] font-semibold transition-colors sm:text-base", active ? "text-white" : "text-white/45 hover:text-white/80")}>
      <span className="inline-flex items-center gap-2">
        {children}
        {count !== undefined && <span className={cn("rounded-full px-2 py-0.5 text-xs tabular-nums", active ? "bg-brand text-white" : "bg-white/10 text-white/60")}>{count}</span>}
      </span>
      {active && <motion.span layoutId="production-tab" className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand" />}
    </button>
  );
}

/** Videos tab: main player (featured or latest video) + the grid of all videos. ?v=<slug> selects a video. */
function VideosSection({ item, videos }: { item: Production; videos: ProductionVideo[] }) {
  const { t, tf, lang } = useI18n();
  const lenis = useLenis();
  const [params, setParams] = useSearchParams();
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState(false);
  const playerRef = useRef<HTMLDivElement>(null);
  const fallback = videos.find((v) => v.featured) ?? videos[0];
  const requested = videos.find((v) => v.slug === params.get("v"));
  const current = requested ?? fallback;
  const index = videos.indexOf(current);
  const source = videoSource(current.video_url);
  const description = tf(current, "description");
  const long = description.length > 320 || description.split("\n").length > 6;

  const scrollToPlayer = (smooth = true) => {
    const el = playerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.top > 70 && rect.top < window.innerHeight * 0.3) return; // already in view
    const top = rect.top + window.scrollY - 110;
    if (lenis.current) lenis.current.scrollTo(top, { duration: smooth ? 1.1 : 0, immediate: !smooth });
    else window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
  };

  // A shared link (?v=…) opens with that video in view.
  useEffect(() => {
    if (!requested) return;
    const id = window.setTimeout(() => scrollToPlayer(), 650);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = (v: ProductionVideo) => {
    setPlaying(true);
    setExpanded(false);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("v", v.slug);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
    scrollToPlayer();
  };

  const label = current.featured ? t("productions.featured") : index === 0 ? t("productions.latest") : t("productions.now_playing");
  const meta = [current.published_at ? formatDate(current.published_at, lang) : "", current.duration].filter(Boolean);

  return (
    <section className="container-x pt-10 pb-24 sm:pt-12 sm:pb-32">
      <div ref={playerRef} className="grid gap-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:gap-12">
        <div className="relative aspect-video overflow-hidden rounded-[22px] bg-black ring-1 ring-white/10 sm:rounded-[28px]">
          <Player video={{ ...current, title: tf(current, "title") }} playing={playing} onPlay={() => setPlaying(true)} poster={item.cover} />
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={current.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }} className="flex min-w-0 flex-col">
            <SectionLabel>{label}</SectionLabel>
            <h2 className="mt-4 text-[clamp(1.5rem,2.3vw,2.3rem)] font-bold leading-tight" dir="auto">
              {tf(current, "title")}
            </h2>
            {meta.length > 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/50">
                {meta.map((m, i) => (
                  <span key={i} className="inline-flex items-center gap-3 tabular-nums">
                    {i > 0 && <span className="h-1 w-1 rounded-full bg-white/30" />}
                    {m}
                  </span>
                ))}
              </p>
            )}
            {description && (
              <div className="mt-5">
                <p className={cn("whitespace-pre-line leading-relaxed text-white/65", long && !expanded && "line-clamp-6")} dir="auto">
                  <Linkified text={description} />
                </p>
                {long && (
                  <button type="button" onClick={() => setExpanded((x) => !x)} className="mt-2 text-sm font-semibold text-white hover:text-brand">
                    {expanded ? t("productions.show_less") : t("productions.show_more")}
                  </button>
                )}
              </div>
            )}
            {source && source.kind !== "file" && (
              <div className="mt-6">
                <a href={source.watch} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-brand hover:bg-brand">
                  {source.kind === "youtube" && <SocialIcon name="youtube" className="h-4 w-4" />}
                  {source.kind === "youtube" ? t("productions.youtube") : "Vimeo"}
                  <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
                </a>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {videos.length > 1 && (
        <>
          <div className="mt-16 flex items-end justify-between gap-6 border-t border-white/12 pt-8 sm:mt-20">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("productions.all_videos")}</h2>
            <span className="text-sm tabular-nums text-white/40">{pad2(videos.length)}</span>
          </div>
          <ul className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {videos.slice(0, shown).map((v) => (
              <li key={v.id}>
                <VideoCard video={v} active={v.id === current.id} onSelect={() => select(v)} />
              </li>
            ))}
          </ul>
          {shown < videos.length && (
            <div className="mt-12 flex justify-center">
              <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)} className="btn btn-ghost">
                {t("productions.more_videos")}
                <span className="text-white/50 tabular-nums">{videos.length - shown}</span>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function ProductionDetail() {
  const { slug } = useParams();
  const { t, tf, path } = useI18n();
  const { productions } = useSiteData();
  const [params] = useSearchParams();
  const index = productions.findIndex((p) => p.slug === slug);
  const item = productions[index];
  const videos = useVideosOf(item?.id);
  const videoCount = useVideoCount();
  const shared = videos.find((v) => v.slug === params.get("v"));
  useTitle(item ? (shared ? `${tf(shared, "title")} — ${tf(item, "title")}` : tf(item, "title")) : undefined);
  const [tab, setTab] = useState<"videos" | "about">("videos");
  const ref = useRef<HTMLDivElement>(null);
  const scrollYProgress = useSectionProgress(ref, ["start start", "end start"], 0);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.15]);
  if (!item) return <NotFound />;

  const title = tf(item, "title");
  const next = productions[(index + 1) % productions.length];
  const hasAbout = !!tf(item, "summary") || !!tf(item, "body") || item.gallery.length > 0 || !!item.video_url;

  return (
    <>
      <section className="pt-28 sm:pt-32 lg:pt-36">
        <div className="container-x">
          <FadeUp>
            <Link to={path("/productions")} className="eyebrow hover:text-white">
              <span className="inline-block text-brand rtl:-scale-x-100">←</span> {t("nav.productions")}
            </Link>
          </FadeUp>
          {/* Channel banner */}
          <div ref={ref} className="relative mt-6 aspect-[16/8] overflow-hidden rounded-[22px] bg-ink-3 sm:aspect-[16/6] sm:rounded-[28px] lg:aspect-[16/4.6]">
            <motion.div style={{ scale }} className="absolute inset-0">
              <Cover src={item.cover} title={title} />
            </motion.div>
            <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent" />
          </div>
          {/* Avatar (over the banner edge), name, buttons */}
          <div className="relative flex flex-col gap-6 px-1 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:px-10">
            <div className="flex min-w-0 flex-col gap-5 sm:flex-row sm:items-start sm:gap-7">
              <div className="relative -mt-12 h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 border-ink bg-ink-2 shadow-2xl sm:-mt-16 sm:h-32 sm:w-32 lg:-mt-20 lg:h-40 lg:w-40">
                {item.logo ? <img src={item.logo} alt="" className="h-full w-full object-contain p-3 sm:p-4" /> : <Cover src={item.cover} title={title} className="[&_span]:!text-[2rem] sm:[&_span]:!text-[2.6rem]" />}
              </div>
              <div className="min-w-0 sm:pt-6 lg:pt-7">
                {tf(item, "kind") && <SectionLabel>{tf(item, "kind")}</SectionLabel>}
                <h1 className="display mt-3 break-words text-[clamp(2.2rem,5.2vw,5.4rem)]">{title}</h1>
                {videos.length > 0 && (
                  <p className="mt-3 inline-flex items-center gap-2 text-sm text-white/55">
                    <PlayIcon className="h-3.5 w-3.5 text-brand" />
                    {videoCount(videos.length)}
                  </p>
                )}
              </div>
            </div>
            <ChannelButtons item={item} className="shrink-0 lg:pb-3" />
          </div>
        </div>
      </section>

      {videos.length > 0 ? (
        <>
          {hasAbout && (
            <div className="container-x mt-12 sm:mt-16">
              <div role="tablist" className="flex gap-8 border-b border-white/10">
                <Tab active={tab === "videos"} onClick={() => setTab("videos")} count={videos.length}>
                  {t("productions.videos")}
                </Tab>
                <Tab active={tab === "about"} onClick={() => setTab("about")}>
                  {t("productions.about")}
                </Tab>
              </div>
            </div>
          )}
          {tab === "videos" || !hasAbout ? <VideosSection item={item} videos={videos} /> : <AboutSection item={item} videos={videos} />}
        </>
      ) : (
        <div className="mt-6 border-t border-white/10 sm:mt-10">
          <AboutSection item={item} videos={videos} />
        </div>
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
