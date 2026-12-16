import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { FadeUp } from "../components/Reveal";
import { ClientLogo } from "../components/sections/ClientsSection";
import { Stats } from "../components/sections/Overview";
import { Star } from "../components/Icons";

export default function Clients() {
  const { t } = useI18n();
  const { clients, projects } = useSiteData();
  useTitle(t("meta.clients.title"));
  const countries = t("clients.countries.list").split(/[,،]/).map((c) => c.trim()).filter(Boolean);
  const count = (name: string) => projects.filter((p) => p.client && name && (p.client.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(p.client.toLowerCase()))).length;

  return (
    <>
      <PageHero label={t("clients.label")} title={t("clientspage.hero.title")} text={t("clients.text")} />
      <section className="container-x pb-28 sm:pb-36">
        <div className="grid grid-cols-2 border-s border-t border-white/12 md:grid-cols-3 lg:grid-cols-4">
          {clients.map((c, i) => {
            const n = count(c.name);
            return (
              <FadeUp key={c.id} delay={(i % 4) * 0.06} className="group relative grid aspect-[4/3] place-items-center border-b border-e border-white/12 p-8 transition-colors duration-500 hover:bg-white/[0.03]">
                <ClientLogo client={c} className="opacity-75 transition duration-500 group-hover:scale-105 group-hover:opacity-100" />
                {n > 0 && (
                  <span className="absolute bottom-3 end-4 text-[12px] text-white/40">
                    {n} {t("common.projects")}
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-brand transition-transform duration-700 group-hover:scale-x-100 rtl:origin-right" />
              </FadeUp>
            );
          })}
        </div>
      </section>

      <section className="bg-paper py-28 text-ink sm:py-36">
        <div className="container-x">
          <SectionLabel dark>{t("clients.countries.label")}</SectionLabel>
          <ul className="mt-12">
            {countries.map((c, i) => (
              <FadeUp as="li" key={c} delay={i * 0.05} className="group flex items-center justify-between border-t border-ink/15 py-6 last:border-b">
                <span className="display text-[clamp(1.8rem,5vw,4.5rem)] transition-colors duration-300 group-hover:text-brand">{c}</span>
                <Star className="h-8 w-8 text-brand opacity-0 transition-all duration-500 group-hover:rotate-90 group-hover:opacity-100" />
              </FadeUp>
            ))}
          </ul>
          <div className="mt-24">
            <Stats light />
          </div>
        </div>
      </section>
      <CTASection />
    </>
  );
}
