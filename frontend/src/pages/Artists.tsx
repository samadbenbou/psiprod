import { CTASection, PageHero, useTitle } from "../components/Common";
import { Cover } from "../components/Cover";
import { ArrowUpRight } from "../components/Icons";
import { FadeUp } from "../components/Reveal";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Artist } from "../lib/types";
import { pad2 } from "../lib/utils";

function ArtistCard({ artist, index }: { artist: Artist; index: number }) {
  const { tf, t } = useI18n();
  const inner = (
    <>
      <div className="relative aspect-[3/4] overflow-hidden rounded-[24px] bg-ink-3">
        <div className="absolute inset-0 grayscale transition duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-105 group-hover:grayscale-0">
          <Cover src={artist.photo} title={artist.name} />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent" />
        <span className="absolute start-5 top-5 text-sm font-semibold text-white/70 tabular-nums">{pad2(index + 1)}</span>
        {artist.url && (
          <span className="absolute end-5 top-5 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-ink opacity-0 transition duration-500 group-hover:bg-brand group-hover:text-white group-hover:opacity-100">
            <ArrowUpRight className="h-4 w-4 rtl:-scale-x-100" />
          </span>
        )}
      </div>
      <div className="mt-5 flex items-baseline justify-between gap-4">
        <h2 className="text-2xl font-bold uppercase tracking-tight">{artist.name}</h2>
      </div>
      <p className="mt-1 text-white/50">{tf(artist, "genre")}</p>
    </>
  );
  return (
    <FadeUp delay={(index % 4) * 0.07}>
      {artist.url ? (
        <a href={artist.url} target="_blank" rel="noreferrer" className="group block" data-cursor={t("artists.listen")}>
          {inner}
        </a>
      ) : (
        <div className="group">{inner}</div>
      )}
    </FadeUp>
  );
}

export default function Artists() {
  const { t } = useI18n();
  const { artists } = useSiteData();
  useTitle(t("meta.artists.title") || t("nav.artists"));
  return (
    <>
      <PageHero label={t("artists.hero.label")} title={t("artists.hero.title")} text={t("artists.hero.text")} />
      <section className="container-x grid gap-x-6 gap-y-14 pb-24 sm:grid-cols-2 sm:pb-32 lg:grid-cols-4">
        {artists.map((a, i) => (
          <ArtistCard key={a.id} artist={a} index={i} />
        ))}
      </section>
      <CTASection />
    </>
  );
}
