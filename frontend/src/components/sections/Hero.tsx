import { AnimatePresence, motion, useInView, useMotionValue, useSpring, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { Glow, ORANGE_GLOW, TopGlow } from "../Glow";
import { useSiteData } from "../../lib/site";
import { useIntroDone } from "../SiteLayout";
import { RevealText } from "../Reveal";
import { ButtonLink, SectionLabel } from "../Common";
import { PlayIcon } from "../Icons";
import { cn, videoEmbed } from "../../lib/utils";
import { useSectionProgress } from "../useSectionProgress";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Scale the hero title so the longest line (e.g. French copy) still fits on one line. */
function heroSize(lines: string[]) {
  const longest = Math.max(...lines.map((l) => l.length));
  const vw = longest <= 15 ? 10.5 : 145 / longest;
  const k = vw / 10.5;
  return `clamp(${(3.1 * Math.max(k, 0.8)).toFixed(2)}rem, ${vw.toFixed(2)}vw, ${(11.5 * k).toFixed(2)}rem)`;
}

export function Hero() {
  const { t, path } = useI18n();
  const { settings } = useSiteData();
  const intro = useIntroDone();
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref);
  const [reel, setReel] = useState(false);
  const scrollYProgress = useSectionProgress(ref, ["start start", "end start"], 0);
  const markY = useTransform(scrollYProgress, [0, 1], [0, 260]);
  const markRotate = useTransform(scrollYProgress, [0, 1], [0, 35]);
  const markScale = useTransform(scrollYProgress, [0, 1], [1, 0.8]);
  const contentY = useTransform(scrollYProgress, [0, 1], [0, -140]);
  const fade = useTransform(scrollYProgress, [0, 0.75], [1, 0]);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const smx = useSpring(mx, { stiffness: 60, damping: 20 });
  const smy = useSpring(my, { stiffness: 60, damping: 20 });
  const tiltX = useTransform(smy, [-0.5, 0.5], [10, -10]);
  const tiltY = useTransform(smx, [-0.5, 0.5], [-14, 14]);
  const heroVideo = typeof settings.hero_video === "string" ? settings.hero_video : "";
  const showreel = typeof settings.showreel_url === "string" ? settings.showreel_url : "";

  return (
    <section
      ref={ref}
      className="relative flex min-h-[100svh] flex-col overflow-hidden"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        mx.set(e.clientX / window.innerWidth - 0.5);
        my.set(e.clientY / window.innerHeight - 0.5);
      }}
    >
      {/* background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
          backgroundSize: "clamp(60px, 8vw, 120px) clamp(60px, 8vw, 120px)",
          maskImage: "radial-gradient(ellipse at 60% 40%, #000 20%, transparent 75%)",
        }}
      />
      {heroVideo ? (
        <video className="absolute inset-0 h-full w-full object-cover opacity-40" src={heroVideo} autoPlay muted loop playsInline />
      ) : null}
      <TopGlow className="[--glow:0.27] lg:animate-breathe lg:[--glow:0.33]" />
      <Glow
        image={ORANGE_GLOW}
        className="start-[calc(-10%-420px)] top-[calc(-20%-420px)] h-[calc(min(50vw,600px)+840px)] w-[calc(min(50vw,600px)+840px)] [--glow:0.03] lg:[--glow:0.09]"
      />

      {/* 3D brand mark */}
      <motion.div
        className="pointer-events-none absolute end-[-18%] top-[14%] w-[85vw] sm:end-[-8%] sm:w-[62vw] lg:end-[2%] lg:top-[12%] lg:w-[44vw] lg:max-w-[760px]"
        style={{ y: markY, rotate: markRotate, scale: markScale, opacity: fade }}
        initial={{ opacity: 0, scale: 0.7, rotate: -40 }}
        animate={intro ? { opacity: 1, scale: 1, rotate: 0 } : {}}
        transition={{ duration: 1.8, ease: EASE, delay: 0.1 }}
      >
        <motion.div style={{ rotateX: tiltX, rotateY: tiltY, transformPerspective: 1200 }} className={cn("animate-float touch:animate-none", !inView && "[animation-play-state:paused]")}>
          <img
            src="/media/brand/mark-3d.webp"
            srcSet="/media/brand/mark-3d-640.webp 640w, /media/brand/mark-3d-960.webp 960w, /media/brand/mark-3d.webp 1286w"
            sizes="(min-width: 1024px) 44vw, (min-width: 640px) 62vw, 85vw"
            alt="" className="w-full opacity-60 drop-shadow-[0_40px_80px_rgba(0,0,0,0.6)] touch:drop-shadow-none lg:opacity-80" fetchPriority="high" />
        </motion.div>
      </motion.div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink to-transparent" />

      {/* content */}
      <motion.div style={{ y: contentY }} className="container-x relative flex flex-1 flex-col justify-end pb-10 pt-36 sm:pb-14">
        <h1>
          <motion.span className="block" initial={{ opacity: 0, y: 20 }} animate={intro ? { opacity: 1, y: 0 } : {}} transition={{ duration: 1, ease: EASE, delay: 0.2 }}>
            <SectionLabel className="text-white/70">{t("home.hero.eyebrow")}</SectionLabel>
          </motion.span>{" "}
          <span className="display mt-6 block" style={{ fontSize: heroSize([t("home.hero.line1"), t("home.hero.line2"), t("home.hero.line3")]) }}>
          <RevealText text={t("home.hero.line1")} className="block" start={intro} delay={0.25} stagger={0.07} />{" "}
          <RevealText text={t("home.hero.line2")} className="block font-light text-white/90" start={intro} delay={0.38} stagger={0.07} />{" "}
          <RevealText text={t("home.hero.line3")} className="block text-brand" start={intro} delay={0.5} stagger={0.07} />
          </span>
        </h1>
        <div className="mt-10 flex flex-col gap-8 lg:mt-14 lg:flex-row lg:items-end lg:justify-between">
          <motion.p
            className="max-w-xl text-lg leading-relaxed text-white/65 sm:text-xl"
            initial={{ opacity: 0, y: 30 }}
            animate={intro ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 1, ease: EASE, delay: 0.8 }}
          >
            {t("home.hero.text")}
          </motion.p>
          <motion.div
            className="flex flex-wrap items-center gap-4"
            initial={{ opacity: 0, y: 30 }}
            animate={intro ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 1, ease: EASE, delay: 0.95 }}
          >
            <ButtonLink to={path("/contact")}>{t("common.start_project")}</ButtonLink>
            <ButtonLink to={path("/works")} variant="ghost">{t("nav.works")}</ButtonLink>
            {showreel && videoEmbed(showreel) && (
              <button type="button" onClick={() => setReel(true)} className="group flex items-center gap-3 ps-2 text-sm font-medium" data-cursor="Play">
                <span className="relative grid h-14 w-14 place-items-center rounded-full border border-white/30 transition-colors group-hover:border-brand group-hover:bg-brand">
                  <PlayIcon className="h-5 w-5 rtl:-scale-x-100" />
                </span>
                {t("common.play_reel")}
              </button>
            )}
          </motion.div>
        </div>
      </motion.div>

      <motion.div
        className="container-x relative flex items-center justify-between border-t border-white/10 py-5 text-[13px] text-white/50"
        initial={{ opacity: 0 }}
        animate={intro ? { opacity: 1 } : {}}
        transition={{ duration: 1, delay: 1.2 }}
      >
        <span>{t("home.hero.cities")}</span>
        <span className="flex items-center gap-3">
          <span className="hidden sm:inline">{t("common.scroll")}</span>
          <span className="relative block h-8 w-px overflow-hidden bg-white/20">
            <span className="absolute inset-x-0 top-0 h-1/2 animate-scroll-hint bg-brand touch:animate-none" />
          </span>
        </span>
      </motion.div>

      <ShowreelModal url={showreel} open={reel} onClose={() => setReel(false)} />
    </section>
  );
}

export function ShowreelModal({ url, open, onClose }: { url: string; open: boolean; onClose: () => void }) {
  const embed = videoEmbed(url);
  return (
    <AnimatePresence>
      {open && embed && (
        <motion.div
          className="fixed inset-0 z-[120] grid place-items-center bg-ink/90 p-4 backdrop-blur-md sm:p-10"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            className="relative aspect-video w-full max-w-6xl overflow-hidden rounded-2xl bg-black"
            initial={{ scale: 0.9, y: 40 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, y: 40 }}
            transition={{ duration: 0.6, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
          >
            {embed.type === "iframe" ? (
              <iframe src={embed.src} className="h-full w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen title="Showreel" />
            ) : (
              <video src={embed.src} className="h-full w-full" controls autoPlay playsInline />
            )}
          </motion.div>
          <button type="button" onClick={onClose} className="absolute end-5 top-5 grid h-12 w-12 place-items-center rounded-full bg-white text-ink" aria-label="Close">
            ✕
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
