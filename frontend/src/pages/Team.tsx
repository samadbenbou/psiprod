import { useMemo } from "react";
import { ButtonLink, PageHero, SectionLabel, useTitle } from "../components/Common";
import { ArrowUpRight, SocialIcon } from "../components/Icons";
import { RevealImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { CcmCard, DISCIPLINES, DisciplineIcon, ToolTile, useStudio } from "../components/careers/studio";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { TeamMember } from "../lib/types";
import { cn } from "../lib/utils";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function MemberCard({ m, index }: { m: TeamMember; index: number }) {
  const { t, tf } = useI18n();
  const skills = (m.skills || "").split(",").map((s) => s.trim()).filter(Boolean);
  return (
    <FadeUp delay={(index % 3) * 0.08} className="group">
      {m.photo ? (
        <RevealImage src={m.photo} alt={m.name} className="aspect-[4/5] rounded-[22px] grayscale transition duration-700 group-hover:grayscale-0" />
      ) : (
        <div className="grid aspect-[4/5] place-items-center rounded-[22px] border border-white/10 bg-ink-2 text-5xl font-semibold text-white/30">{initials(m.name)}</div>
      )}
      <div className="mt-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-2xl font-semibold">{m.name}</h3>
          {tf(m, "role") && <p className="mt-1 text-brand">{tf(m, "role")}</p>}
        </div>
        <div className="flex shrink-0 gap-2">
          {m.linkedin && (
            <a href={m.linkedin} target="_blank" rel="noreferrer" aria-label={`LinkedIn — ${m.name}`} className="grid h-10 w-10 place-items-center rounded-full border border-white/15 transition-colors hover:border-brand hover:bg-brand">
              <SocialIcon name="linkedin" className="h-4 w-4" />
            </a>
          )}
          {m.portfolio && (
            <a href={m.portfolio} target="_blank" rel="noreferrer" aria-label={`${t("team.member.portfolio")} — ${m.name}`} className="grid h-10 w-10 place-items-center rounded-full border border-white/15 transition-colors hover:border-brand hover:bg-brand">
              <ArrowUpRight className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
      {tf(m, "bio") && <p className="mt-4 leading-relaxed text-white/60">{tf(m, "bio")}</p>}
      {skills.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-1.5">
          {skills.map((s) => (
            <span key={s} className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-white/70">
              {s}
            </span>
          ))}
        </div>
      )}
    </FadeUp>
  );
}

export default function Team() {
  const { t, path } = useI18n();
  const { team } = useSiteData();
  const { tools, ccm } = useStudio();
  useTitle(t("meta.team.title") || t("team.hero.label"));

  const people = useMemo(() => [...team].sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || a.sort - b.sort), [team]);
  const byDiscipline = (deps: string[]) => people.filter((m) => m.department && deps.includes(m.department));

  return (
    <>
      <PageHero label={t("team.hero.label")} title={t("team.hero.title")} text={t("team.hero.text")}>
        <FadeUp delay={0.45} className="mt-12 grid max-w-3xl grid-cols-3 gap-6 border-t border-white/10 pt-8">
          {[
            { n: DISCIPLINES.length, label: t("team.stats.disciplines") },
            { n: tools.length, label: t("team.stats.tools") },
            { n: 3, label: t("team.stats.languages") },
          ].map((s) => (
            <div key={s.label}>
              <p className="text-4xl font-semibold tabular-nums sm:text-5xl" dir="ltr">
                {s.n}
              </p>
              <p className="mt-2 text-sm text-white/50">{s.label}</p>
            </div>
          ))}
        </FadeUp>
      </PageHero>

      {/* Disciplines */}
      <section className="container-x pb-24 sm:pb-32">
        <div className="max-w-3xl">
          <SectionLabel>{t("team.disciplines.label")}</SectionLabel>
          <RevealText as="h2" text={t("team.disciplines.title")} className="display mt-6 text-[clamp(2.4rem,5vw,5rem)]" />
        </div>
        <div className="mt-16 grid gap-px overflow-hidden rounded-[28px] border border-white/10 bg-white/10 sm:grid-cols-2 xl:grid-cols-4">
          {DISCIPLINES.map((d, i) => {
            const members = byDiscipline(d.departments);
            return (
              <FadeUp key={d.id} delay={(i % 4) * 0.06} className="group relative flex flex-col bg-ink p-8 transition-colors duration-500 hover:bg-ink-2 sm:p-9">
                <div className="flex items-center justify-between">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.05] text-brand transition-colors duration-500 group-hover:bg-brand group-hover:text-white">
                    <DisciplineIcon path={d.icon} className="h-6 w-6" />
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-white/30" dir="ltr">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="mt-10 text-2xl font-semibold tracking-tight">{t(`team.dept.${d.id}`)}</h3>
                <p className="mt-3 flex-1 leading-relaxed text-white/60">{t(`team.dept.${d.id}.text`)}</p>
                <p className="mt-6 text-sm text-white/40">{t(`team.dept.${d.id}.roles`)}</p>
                {members.length > 0 && (
                  <div className="mt-6 flex -space-x-2 rtl:space-x-reverse">
                    {members.slice(0, 5).map((m) =>
                      m.photo ? (
                        <img key={m.id} src={m.photo} alt={m.name} title={m.name} className="h-9 w-9 rounded-full border-2 border-ink object-cover" loading="lazy" />
                      ) : (
                        <span key={m.id} title={m.name} className="grid h-9 w-9 place-items-center rounded-full border-2 border-ink bg-ink-4 text-[11px] font-semibold">
                          {initials(m.name)}
                        </span>
                      ),
                    )}
                  </div>
                )}
              </FadeUp>
            );
          })}
        </div>
      </section>

      {/* People */}
      {people.length > 0 && (
        <section className="border-t border-white/10 py-24 sm:py-32">
          <div className="container-x">
            <SectionLabel>{t("team.people.label")}</SectionLabel>
            <RevealText as="h2" text={t("team.people.title")} className="display mt-6 text-[clamp(2.4rem,5vw,5rem)]" />
            <div className={cn("mt-16 grid gap-x-10 gap-y-16 sm:grid-cols-2 lg:grid-cols-3", people.length > 6 && "xl:grid-cols-4")}>
              {people.map((m, i) => (
                <MemberCard key={m.id} m={m} index={i} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Tools & software */}
      {tools.length > 0 && (
        <section className="border-t border-white/10 py-24 sm:py-32">
          <div className="container-x grid gap-14 lg:grid-cols-[1fr_1.6fr] lg:gap-24">
            <div>
              <SectionLabel>{t("team.tools.label")}</SectionLabel>
              <RevealText as="h2" text={t("team.tools.title")} className="display mt-6 text-[clamp(2.2rem,4.5vw,4.5rem)]" />
              <FadeUp delay={0.2}>
                <p className="mt-8 max-w-md text-lg leading-relaxed text-white/60">{t("team.tools.text")}</p>
              </FadeUp>
            </div>
            <div>
              <FadeUp className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
                {tools.map((tool) => (
                  <ToolTile key={tool.name} tool={tool} />
                ))}
              </FadeUp>
              <p className="mt-12 text-xs text-white/30">{t("team.tools.trademarks")}</p>
            </div>
          </div>
        </section>
      )}

      {/* Filming authorization */}
      {ccm.enabled !== false && (
        <section className="container-x pb-24 sm:pb-32">
          <CcmCard />
        </section>
      )}

      {/* Join */}
      <section className="border-t border-white/10 py-24 sm:py-32">
        <div className="container-x flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <SectionLabel>{t("nav.careers")}</SectionLabel>
            <RevealText as="h2" text={t("team.join.title")} className="display mt-6 text-[clamp(2.4rem,5.5vw,5.5rem)]" />
            <FadeUp delay={0.2}>
              <p className="mt-6 max-w-xl text-lg text-white/60">{t("team.join.text")}</p>
            </FadeUp>
          </div>
          <FadeUp delay={0.3} className="flex flex-wrap gap-4">
            <ButtonLink to={path("/careers")}>{t("team.join.cta")}</ButtonLink>
            <ButtonLink to={path("/careers/spontaneous")} variant="ghost">
              {t("careers.spontaneous.cta")}
            </ButtonLink>
          </FadeUp>
        </div>
      </section>
    </>
  );
}
