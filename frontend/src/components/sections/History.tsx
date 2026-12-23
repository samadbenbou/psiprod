import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { Milestone, Project } from "../../lib/types";
import { cn, IS_TOUCH } from "../../lib/utils";
import { ButtonLink, SectionLabel } from "../Common";
import { ArrowRight, ArrowUpRight, BigArrow } from "../Icons";
import { FadeUp, RevealText } from "../Reveal";
import { useLenis } from "../SmoothScroll";

type Step = { item: Milestone; project?: Project; image: string };

/** Each year with its picture: the one chosen in the admin, or the cover of the linked project. */
function useSteps(): Step[] {
  const { milestones, projects } = useSiteData();
  return milestones.map((item) => {
    const project = item.project_id ? projects.find((p) => p.id === item.project_id) : undefined;
    return { item, project, image: item.image || project?.cover || "" };
  });
}

/** Picture of a year. Without one, a red tile with the arrow of the PSIPROD logo. */
function Picture({ image, className = "" }: { image: string; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden", image ? "bg-ink" : "bg-brand", className)}>
      {image ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-[1.05]"
        />
      ) : (
        <BigArrow className="absolute end-[7%] top-[8%] h-[48%] w-auto text-ink" />
      )}
    </div>
  );
}

/** Home page: the years side by side, scrolled sideways by the browser itself. */
export function HistoryStrip() {
  const { t, tf, path, dir } = useI18n();
  const steps = useSteps();
  const track = useRef<HTMLOListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  if (!steps.length) return null;

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft); // negative in Arabic
    const start = x < 8;
    const end = x > el.scrollWidth - el.clientWidth - 8;
    setEdge((e) => (e.start === start && e.end === end ? e : { start, end }));
  };
  const move = (by: 1 | -1) => {
    const el = track.current;
    const card = el?.children[1] as HTMLElement | undefined;
    if (el && card) el.scrollBy({ left: by * (dir === "rtl" ? -1 : 1) * card.offsetWidth * 2, behavior: "smooth" });
  };

  return (
    <section className="overflow-hidden bg-paper py-24 text-ink sm:py-32">
      <div className="container-x flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <SectionLabel dark>{t("history.label")}</SectionLabel>
          <RevealText as="h2" text={t("history.title")} className="display mt-6 max-w-[18ch] text-[clamp(2.4rem,5.4vw,5.6rem)]" />
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <ButtonLink to={path("/about#history")} variant="dark">
            {t("history.more")}
          </ButtonLink>
          {([-1, 1] as const).map((by) => (
            <button
              key={by}
              type="button"
              onClick={() => move(by)}
              disabled={by < 0 ? edge.start : edge.end}
              aria-label={t(by < 0 ? "history.previous" : "history.next")}
              className="hidden h-[54px] w-[54px] place-items-center rounded-full border border-ink/25 transition-colors duration-300 enabled:hover:border-ink enabled:hover:bg-ink enabled:hover:text-white disabled:opacity-30 lg:grid"
            >
              <ArrowRight className={cn("h-5 w-5", by < 0 && "rotate-180")} />
            </button>
          ))}
        </div>
      </div>

      <ol
        ref={track}
        onScroll={IS_TOUCH ? undefined : onScroll}
        tabIndex={0}
        aria-label={t("history.label")}
        className="mt-14 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-4 [--edge:1.25rem] [scrollbar-width:none] ps-(--edge) pe-(--edge) scroll-ps-(--edge) sm:gap-6 sm:[--edge:2rem] lg:mt-20 lg:[--edge:max(3rem,calc((100vw-1600px)/2+3rem))] [&::-webkit-scrollbar]:hidden"
      >
        {steps.map(({ item, image }, i) => (
          <li key={item.id} className="group w-[76vw] max-w-[320px] shrink-0 snap-start sm:max-w-[360px] lg:w-[27vw] lg:max-w-[430px]">
            <FadeUp delay={Math.min(i, 3) * 0.08} amount={0.05}>
              <div className="relative">
                <Picture image={image} className="aspect-[4/5] rounded-[24px]" />
                <div className={cn("absolute inset-0 rounded-[24px]", image && "bg-gradient-to-t from-ink/85 via-ink/10 to-transparent")} />
                <h3 dir="ltr" className="absolute inset-x-5 bottom-4 text-[clamp(4.5rem,8vw,7.5rem)] font-bold leading-none tracking-[-0.06em] text-white tabular-nums rtl:text-right">
                  {item.year}
                </h3>
              </div>
              {tf(item, "place") && <p className="mt-6 font-semibold text-brand-600">{tf(item, "place")}</p>}
              <p className="mt-2 max-w-[34ch] text-lg leading-snug text-ink/75 rtl:leading-relaxed">{tf(item, "text")}</p>
            </FadeUp>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** About page: one chapter per year. On large screens the year stays in view and its digits roll to the next one. */
export function HistoryChapters() {
  const { t, tf, path } = useI18n();
  const steps = useSteps();
  const lenis = useLenis();
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!list.current) return;
    const items = Array.from(list.current.children);
    // The chapter that crosses the middle of the screen is the current one.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(items.indexOf(e.target));
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [steps.length]);

  if (!steps.length) return null;
  const current = steps[Math.min(active, steps.length - 1)].item;
  const goTo = (i: number) => {
    const el = list.current?.children[i] as HTMLElement | undefined;
    if (!el) return;
    const offset = Math.min(0, (el.offsetHeight - window.innerHeight) / 2);
    if (lenis.current) lenis.current.scrollTo(el, { offset });
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + offset });
  };

  return (
    <section id="history" className="bg-paper text-ink">
      <div className="container-x pt-24 sm:pt-32">
        <SectionLabel dark>{t("history.label")}</SectionLabel>
        <RevealText as="h2" text={t("history.title")} className="display mt-6 max-w-[18ch] text-[clamp(2.4rem,6.4vw,7rem)]" />
      </div>
      <div className="container-x grid pb-24 sm:pb-32 lg:grid-cols-[5fr_6fr] lg:gap-16 lg:pb-0">
        <div className="hidden lg:block">
          <div className="sticky top-0 flex h-screen flex-col justify-center">
            <YearDial year={current.year} />
            <p aria-hidden="true" className="mt-6 text-2xl font-semibold">{tf(current, "place")}</p>
            <nav aria-label={t("history.label")} className="mt-12 flex max-w-[520px] border-t border-ink/20">
              {steps.map(({ item }, i) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={item.year}
                  aria-current={i === active ? "step" : undefined}
                  className={cn(
                    "-mt-px flex-1 border-t-2 pt-3 text-start text-sm font-semibold tabular-nums transition-colors duration-300",
                    i === active ? "border-brand text-ink" : "border-transparent text-ink/55 hover:text-ink",
                  )}
                >
                  <span dir="ltr">{item.year.length === 4 ? `’${item.year.slice(2)}` : item.year}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
        <ol ref={list} className="mt-16 space-y-20 lg:mt-0 lg:space-y-0">
          {steps.map(({ item, project, image }) => (
            <li key={item.id} className="group lg:flex lg:min-h-[86vh] lg:flex-col lg:justify-center lg:py-10">
              <div className="mb-5 flex items-end justify-between gap-4 lg:sr-only">
                <h3 dir="ltr" className="text-[clamp(4.5rem,23vw,9rem)] font-bold leading-[0.85] tracking-[-0.06em] text-brand tabular-nums">
                  {item.year}
                </h3>
                <p className="max-w-[16ch] text-end text-sm font-semibold leading-snug">{tf(item, "place")}</p>
              </div>
              <FadeUp amount={0.1}>
                {project ? (
                  <Link to={path(`/works/${project.slug}`)} data-cursor={t("common.view")} className="block" tabIndex={-1} aria-hidden="true">
                    <Picture image={image} className="aspect-[4/3] rounded-[24px] lg:aspect-[16/10] lg:rounded-[32px]" />
                  </Link>
                ) : (
                  <Picture image={image} className="aspect-[4/3] rounded-[24px] lg:aspect-[16/10] lg:rounded-[32px]" />
                )}
                <p className="mt-6 max-w-[34ch] text-[clamp(1.35rem,2vw,2rem)] font-medium leading-snug tracking-tight rtl:leading-relaxed">{tf(item, "text")}</p>
                {project && (
                  <Link to={path(`/works/${project.slug}`)} className="mt-4 inline-flex items-center gap-2 font-semibold text-brand-600">
                    <span className="link-underline">{tf(project, "title")}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" />
                  </Link>
                )}
              </FadeUp>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const DIGITS = "0123456789";

/** The current year in very large type; each digit rolls to its next value. */
function YearDial({ year }: { year: string }) {
  return (
    <div
      aria-hidden="true"
      dir="ltr"
      className={cn("-ms-[0.05em] flex font-bold leading-none text-brand tabular-nums rtl:justify-end", year.length > 4 ? "text-[clamp(3rem,6vw,6.5rem)]" : "text-[clamp(8rem,16.5vw,17.5rem)]")}
    >
      {[...year].map((char, i) =>
        DIGITS.includes(char) ? (
          <span key={i} className="-ms-[0.09em] block h-[0.86em] overflow-hidden px-[0.03em] first:ms-0">
            <span className="-mt-[0.07em] block transition-transform duration-[0.9s] ease-[var(--ease-expo)]" style={{ transform: `translateY(-${Number(char) * 10}%)` }}>
              {[...DIGITS].map((d) => (
                <span key={d} className="block h-[1em]">
                  {d}
                </span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i}>{char}</span>
        ),
      )}
    </div>
  );
}
