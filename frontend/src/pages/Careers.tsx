import { useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ClearSearch } from "../components/ClearSearch";
import { ButtonLink, PageHero, SectionLabel, useTitle } from "../components/Common";
import { ArrowRight, ArrowUpRight, SocialIcon } from "../components/Icons";
import { FadeUp, RevealText } from "../components/Reveal";
import { ApplyForm } from "../components/careers/ApplyForm";
import { CcmBadge, DisciplineIcon, JobRow, daysLeft, useJobLabels, useStudio } from "../components/careers/studio";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Job } from "../lib/types";
import { cn, textBlocks } from "../lib/utils";

const PERKS = [
  { key: "1", icon: "M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5M12 12v10" },
  { key: "2", icon: "M3 7h13v10H3zM16 10.5l5-3v9l-5-3" },
  { key: "3", icon: "M4 19V9M10 19V5M16 19v-7M22 19H2" },
  { key: "4", icon: "M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3Z" },
];

/** Openings, sorted: featured first, then the admin order. */
function useJobs() {
  const { jobs } = useSiteData();
  return useMemo(() => [...(jobs ?? [])].sort((a, b) => Number(b.featured) - Number(a.featured) || a.sort - b.sort), [jobs]);
}

function FilterSelect({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: ReactNode; label: string }) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-12 appearance-none rounded-full border bg-transparent pe-11 ps-5 text-sm outline-none transition-colors focus:border-brand [&>option]:bg-ink",
          value ? "border-white text-white" : "border-white/20 text-white/75 hover:border-white/50",
        )}
      >
        {children}
      </select>
      <svg viewBox="0 0 12 12" className="pointer-events-none absolute end-5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 text-white/60" aria-hidden="true">
        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </label>
  );
}

export default function Careers() {
  const { t, path } = useI18n();
  const jobs = useJobs();
  const L = useJobLabels();
  useTitle(t("meta.careers.title") || t("careers.hero.label"));
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [city, setCity] = useState("");
  const [contract, setContract] = useState("");

  const uniq = (list: string[]) => [...new Set(list.filter(Boolean))];
  const depts = uniq(jobs.map((j) => j.department));
  const cities = uniq(jobs.map((j) => j.city.trim())).sort();
  const contracts = uniq(jobs.map((j) => j.contract));
  const { lang, tf } = useI18n();

  const filtered = jobs.filter((j) => {
    if (dept && j.department !== dept) return false;
    if (city && j.city.trim() !== city) return false;
    if (contract && j.contract !== contract) return false;
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return [tf(j, "title"), tf(j, "summary"), j.city, L.dept(j.department)].some((s) => s.toLowerCase().includes(needle));
  });
  const filtering = !!(q || dept || city || contract);

  return (
    <>
      <PageHero label={t("careers.hero.label")} title={t("careers.hero.title")} text={t("careers.hero.text")}>
        <FadeUp delay={0.45} className="mt-10 flex flex-wrap items-center gap-4">
          <a href="#openings" className="btn btn-primary group">
            {jobs.length ? t("careers.count").replace("{n}", String(jobs.length)) : t("careers.open.label")}
            <ArrowRight className="h-4 w-4 rotate-90 rtl:-rotate-90" />
          </a>
          <CcmBadge />
        </FadeUp>
      </PageHero>

      {/* Why join */}
      <section className="container-x pb-24 sm:pb-32">
        <div className="grid gap-12 lg:grid-cols-[1fr_2fr] lg:gap-20">
          <div>
            <SectionLabel>{t("careers.why.label")}</SectionLabel>
            <RevealText as="h2" text={t("careers.why.title")} className="display mt-6 text-[clamp(2.2rem,4.5vw,4.5rem)]" />
          </div>
          <div className="grid gap-px overflow-hidden rounded-[28px] border border-white/10 bg-white/10 sm:grid-cols-2">
            {PERKS.map((p, i) => (
              <FadeUp key={p.key} delay={i * 0.08} className="bg-ink p-8 sm:p-10">
                <DisciplineIcon path={p.icon} className="h-8 w-8 text-brand" />
                <h3 className="mt-8 text-xl font-semibold">{t(`careers.perk${p.key}.title`)}</h3>
                <p className="mt-3 leading-relaxed text-white/60">{t(`careers.perk${p.key}.text`)}</p>
              </FadeUp>
            ))}
          </div>
        </div>
      </section>

      {/* Openings */}
      <section id="openings" className="scroll-mt-24 border-t border-white/10 py-24 sm:py-32">
        <div className="container-x">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div>
              <SectionLabel>{t("careers.open.label")}</SectionLabel>
              <RevealText as="h2" text={t("careers.open.title")} className="display mt-6 text-[clamp(2.4rem,6vw,6rem)]" />
            </div>
            {jobs.length > 0 && <p className="text-white/50">{t("careers.count").replace("{n}", String(filtered.length))}</p>}
          </div>

          {jobs.length > 1 && (
            <div className="mt-12 flex flex-col gap-4 lg:flex-row lg:items-center">
              <label className="relative flex-1">
                <span className="sr-only">{t("careers.filter.search")}</span>
                <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" fill="none" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                  <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("careers.filter.search")}
                  className="h-12 w-full rounded-full border border-white/20 bg-transparent pe-12 ps-12 text-sm text-white outline-none transition-colors placeholder:text-white/40 focus:border-brand"
                />
                <ClearSearch value={q} onClear={() => setQ("")} lang={lang} className="absolute end-1.5 top-1 h-10 w-10 text-white" />
              </label>
              <div className="flex flex-wrap gap-3">
                {depts.length > 1 && (
                  <FilterSelect value={dept} onChange={setDept} label={t("careers.job.department")}>
                    <option value="">{t("careers.filter.all_departments")}</option>
                    {depts.map((d) => (
                      <option key={d} value={d}>
                        {L.dept(d)}
                      </option>
                    ))}
                  </FilterSelect>
                )}
                {cities.length > 1 && (
                  <FilterSelect value={city} onChange={setCity} label={t("careers.job.city")}>
                    <option value="">{t("careers.filter.all_cities")}</option>
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </FilterSelect>
                )}
                {contracts.length > 1 && (
                  <FilterSelect value={contract} onChange={setContract} label={t("careers.job.contract")}>
                    <option value="">{t("careers.filter.all_contracts")}</option>
                    {contracts.map((c) => (
                      <option key={c} value={c}>
                        {L.contract(c)}
                      </option>
                    ))}
                  </FilterSelect>
                )}
                {filtering && (
                  <button
                    type="button"
                    onClick={() => {
                      setQ("");
                      setDept("");
                      setCity("");
                      setContract("");
                    }}
                    className="h-12 rounded-full px-5 text-sm text-white/60 transition-colors hover:text-white"
                  >
                    {t("careers.filter.reset")}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="mt-12">
            {jobs.length === 0 ? (
              <FadeUp className="rounded-[28px] border border-dashed border-white/15 px-6 py-16 text-center sm:px-12 sm:py-20">
                <h3 className="text-2xl font-semibold sm:text-3xl">{t("careers.empty.title")}</h3>
                <p className="mx-auto mt-4 max-w-xl text-lg text-white/60">{t("careers.empty.text")}</p>
                <div className="mt-10 flex justify-center">
                  <ButtonLink to={path("/careers/spontaneous")}>{t("careers.spontaneous.cta")}</ButtonLink>
                </div>
              </FadeUp>
            ) : filtered.length === 0 ? (
              <p className="border-t border-white/10 py-16 text-center text-white/50">{t("careers.no_match")}</p>
            ) : (
              <div>
                {filtered.map((j, i) => (
                  <JobRow key={j.id} job={j} index={i} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {jobs.length > 0 && <SpontaneousBanner />}
      <TeamTeaser />
    </>
  );
}

function SpontaneousBanner() {
  const { t, path } = useI18n();
  return (
    <section className="container-x pb-24 sm:pb-32">
      <FadeUp>
        <Link to={path("/careers/spontaneous")} className="group relative flex flex-col gap-8 overflow-hidden rounded-[28px] bg-brand p-8 text-ink sm:p-12 lg:flex-row lg:items-center lg:justify-between lg:p-16">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.22em] text-ink/60">{t("careers.spontaneous.label")}</p>
            <h2 className="display mt-4 text-[clamp(2rem,4.5vw,4.25rem)]">{t("careers.spontaneous.title")}</h2>
            <p className="mt-4 max-w-xl text-lg text-ink/75">{t("careers.spontaneous.text")}</p>
          </div>
          <span className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-ink text-white transition-transform duration-500 group-hover:scale-110">
            <ArrowUpRight className="h-7 w-7 transition-transform duration-500 group-hover:rotate-45" />
          </span>
        </Link>
      </FadeUp>
    </section>
  );
}

/** Link to the Team page with the tools strip. */
function TeamTeaser() {
  const { t, path } = useI18n();
  const { tools } = useStudio();
  return (
    <section className="border-t border-white/10 py-24 sm:py-32">
      <div className="container-x grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:items-end">
        <div>
          <SectionLabel>{t("team.hero.label")}</SectionLabel>
          <RevealText as="h2" text={t("team.join.meet")} className="display mt-6 text-[clamp(2.2rem,4.5vw,4.5rem)]" />
          <FadeUp delay={0.2} className="mt-10">
            <ButtonLink to={path("/team")} variant="ghost">
              {t("about.team.more")}
            </ButtonLink>
          </FadeUp>
        </div>
        <FadeUp delay={0.1}>
          <p className="text-sm uppercase tracking-[0.18em] text-white/40">{t("team.tools.label")}</p>
          <div className="mt-6 flex flex-wrap gap-2" dir="ltr">
            {tools.map((tool) => (
              <span key={tool.name} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/75">
                {tool.name}
              </span>
            ))}
          </div>
        </FadeUp>
      </div>
    </section>
  );
}

/* ================================================================== job detail */

function Blocks({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={cn("space-y-5", className)}>
      {textBlocks(text).map((b, i) =>
        b.type === "h" ? (
          <h3 key={i} className="pt-4 text-xl font-semibold tracking-tight sm:text-2xl">
            {b.text}
          </h3>
        ) : b.type === "ul" ? (
          <ul key={i} className="space-y-3">
            {b.items.map((it, k) => (
              <li key={k} className="flex gap-3 text-lg leading-relaxed text-white/70">
                <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                <span>{it}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="text-lg leading-relaxed text-white/70">
            {b.text}
          </p>
        ),
      )}
    </div>
  );
}

function ShareLinks({ title }: { title: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? window.location.href.split("#")[0] : "";
  const enc = encodeURIComponent;
  const links = [
    { key: "linkedin", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`, label: "LinkedIn" },
    { key: "whatsapp", href: `https://wa.me/?text=${enc(`${title} — ${url}`)}`, label: "WhatsApp" },
    { key: "facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, label: "Facebook" },
    { key: "x", href: `https://x.com/intent/post?text=${enc(title)}&url=${enc(url)}`, label: "X" },
  ];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.18em] text-white/40">{t("careers.job.share")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {links.map((l) => (
          <a key={l.key} href={l.href} target="_blank" rel="noreferrer" aria-label={l.label} title={l.label} className="grid h-11 w-11 place-items-center rounded-full border border-white/15 transition-colors hover:border-brand hover:bg-brand">
            <SocialIcon name={l.key} className="h-4 w-4" />
          </a>
        ))}
        <a href={`mailto:?subject=${enc(title)}&body=${enc(url)}`} aria-label="E-mail" title="E-mail" className="grid h-11 w-11 place-items-center rounded-full border border-white/15 transition-colors hover:border-brand hover:bg-brand">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true"><path d="M3 5h18v14H3zM3 6l9 7 9-7" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        </a>
        <button type="button" onClick={() => void copy()} className="h-11 rounded-full border border-white/15 px-4 text-sm transition-colors hover:border-white" aria-live="polite">
          {copied ? t("careers.job.copied") : t("careers.job.copy")}
        </button>
      </div>
    </div>
  );
}

export function JobDetail() {
  const { slug } = useParams();
  const { t, tf, path } = useI18n();
  const jobs = useJobs();
  const L = useJobLabels();
  const spontaneous = slug === "spontaneous";
  const job: Job | null = spontaneous ? null : jobs.find((j) => j.slug === slug) ?? null;
  useTitle(job ? tf(job, "seo_title") || tf(job, "title") : spontaneous ? t("careers.spontaneous.label") : t("careers.job.closed.title"));

  if (!spontaneous && !job) {
    return (
      <section className="container-x pb-28 pt-40 sm:pt-48">
        <BackLink />
        <h1 className="display mt-8 max-w-[18ch] text-[clamp(2.4rem,6vw,5.5rem)]">{t("careers.job.closed.title")}</h1>
        <p className="mt-6 max-w-xl text-lg text-white/60">{t("careers.job.closed.text")}</p>
        <div className="mt-10 flex flex-wrap gap-4">
          <ButtonLink to={path("/careers")}>{t("careers.job.back")}</ButtonLink>
          <ButtonLink to={path("/careers/spontaneous")} variant="ghost">
            {t("careers.spontaneous.cta")}
          </ButtonLink>
        </div>
      </section>
    );
  }

  const title = job ? tf(job, "title") : t("careers.spontaneous.title");
  const left = job ? daysLeft(job) : null;
  const meta = job
    ? [
        { label: t("careers.job.department"), value: L.dept(job.department) },
        { label: t("careers.job.city"), value: job.city },
        { label: t("careers.job.contract"), value: L.contract(job.contract) },
        { label: t("careers.job.location"), value: L.location(job.location_type) },
        { label: t("careers.job.experience"), value: job.experience },
        { label: t("careers.job.salary"), value: job.salary },
        { label: t("careers.deadline"), value: L.date(job.deadline) },
      ].filter((m) => m.value)
    : [];

  return (
    <>
      <section className="pt-36 sm:pt-44">
        <div className="container-x">
          <BackLink />
          <FadeUp className="mt-10">
            <SectionLabel>{job ? L.dept(job.department) || t("careers.hero.label") : t("careers.spontaneous.label")}</SectionLabel>
          </FadeUp>
          <RevealText as="h1" text={title} className="display mt-6 max-w-[18ch] text-[clamp(2.4rem,6.5vw,6.5rem)]" stagger={0.05} />
          {job && (
            <FadeUp delay={0.25} className="mt-8 flex flex-wrap gap-2">
              {[job.city, L.contract(job.contract), L.location(job.location_type)].filter(Boolean).map((m) => (
                <span key={m} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80">
                  {m}
                </span>
              ))}
              {left !== null && left >= 0 && left <= 7 && <span className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white">{t("careers.closing_soon")}</span>}
            </FadeUp>
          )}
        </div>
      </section>

      <section className="container-x grid gap-16 py-20 sm:py-28 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-24">
        <div className="min-w-0">
          {job ? (
            <>
              {tf(job, "summary") && (
                <FadeUp>
                  <p className="text-[clamp(1.35rem,2.2vw,2rem)] font-medium leading-snug">{tf(job, "summary")}</p>
                </FadeUp>
              )}
              {tf(job, "body") && (
                <FadeUp className="mt-14">
                  <SectionLabel>{t("careers.job.about")}</SectionLabel>
                  <Blocks text={tf(job, "body")} className="mt-6" />
                </FadeUp>
              )}
              {tf(job, "requirements") && (
                <FadeUp className="mt-16">
                  <SectionLabel>{t("careers.job.requirements")}</SectionLabel>
                  <Blocks text={tf(job, "requirements")} className="mt-6" />
                </FadeUp>
              )}
              {tf(job, "benefits") && (
                <FadeUp className="mt-16">
                  <SectionLabel>{t("careers.job.benefits")}</SectionLabel>
                  <Blocks text={tf(job, "benefits")} className="mt-6" />
                </FadeUp>
              )}
            </>
          ) : (
            <FadeUp>
              <p className="text-[clamp(1.35rem,2.2vw,2rem)] font-medium leading-snug">{t("careers.spontaneous.text")}</p>
            </FadeUp>
          )}

          <div id="apply" className="mt-20 scroll-mt-28 border-t border-white/10 pt-16">
            <SectionLabel>{t("careers.job.apply")}</SectionLabel>
            <h2 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">{job ? t("careers.form.title") : t("careers.form.title_spontaneous")}</h2>
            <p className="mb-12 mt-4 max-w-2xl text-white/55">{t("careers.form.intro")}</p>
            <ApplyForm job={job} />
          </div>
        </div>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <FadeUp className="rounded-[28px] border border-white/10 bg-ink-2 p-7 sm:p-9">
            {meta.length > 0 && (
              <>
                <p className="text-xs uppercase tracking-[0.18em] text-white/40">{t("careers.job.details")}</p>
                <dl className="mt-6 space-y-5">
                  {meta.map((m) => (
                    <div key={m.label} className="flex items-baseline justify-between gap-6 border-b border-white/[0.08] pb-4 last:border-b-0">
                      <dt className="text-sm text-white/45">{m.label}</dt>
                      <dd className="text-end font-medium">{m.value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            <a href="#apply" className={cn("btn btn-primary group w-full", meta.length > 0 && "mt-8")}>
              {t("careers.job.apply")}
              <ArrowRight className="h-4 w-4 rotate-90 rtl:-rotate-90" />
            </a>
            {job && (
              <div className="mt-8 border-t border-white/10 pt-8">
                <ShareLinks title={title} />
              </div>
            )}
          </FadeUp>
          <FadeUp delay={0.1} className="mt-6">
            <CcmBadge />
          </FadeUp>
        </aside>
      </section>
    </>
  );
}

function BackLink() {
  const { t, path } = useI18n();
  return (
    <Link to={path("/careers")} className="group inline-flex items-center gap-2 text-sm text-white/60 transition-colors hover:text-white">
      <ArrowRight className="h-4 w-4 rotate-180 transition-transform group-hover:-translate-x-1 rtl:group-hover:translate-x-1" />
      {t("careers.job.back")}
    </Link>
  );
}
