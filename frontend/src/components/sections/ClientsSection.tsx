import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { ButtonLink, SectionLabel } from "../Common";
import { RevealText, FadeUp } from "../Reveal";
import { CssMarquee } from "../Marquee";
import type { Client } from "../../lib/types";

export function ClientLogo({ client, className = "" }: { client: Client; className?: string }) {
  const inner = client.logo ? (
    <img src={client.logo} alt={client.name} loading="lazy" className={`max-h-16 w-auto max-w-[180px] object-contain ${className}`} />
  ) : (
    <span className="text-xl font-semibold">{client.name}</span>
  );
  return client.url ? (
    <a href={client.url} target="_blank" rel="noreferrer">
      {inner}
    </a>
  ) : (
    inner
  );
}

export function ClientsSection({ withLink = true }: { withLink?: boolean }) {
  const { t, path } = useI18n();
  const { clients } = useSiteData();
  if (!clients.length) return null;
  const half = Math.ceil(clients.length / 2);
  const rows = [clients.slice(0, half), clients.slice(half)];
  return (
    <section className="relative overflow-hidden py-28 sm:py-36">
      <div className="container-x mb-16 flex flex-col gap-8 lg:mb-20 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <SectionLabel>{t("clients.label")}</SectionLabel>
          <RevealText as="h2" text={t("clients.title")} className="display mt-6 max-w-[14ch] text-[clamp(2.4rem,6vw,6rem)]" />
        </div>
        <FadeUp className="max-w-md">
          <p className="text-lg text-white/60">{t("clients.text")}</p>
          {withLink && (
            <div className="mt-8">
              <ButtonLink to={path("/clients")} variant="ghost">{t("nav.clients")}</ButtonLink>
            </div>
          )}
        </FadeUp>
      </div>
      <div className="space-y-6">
        {rows.map((row, r) => (
          <CssMarquee key={r} duration={35} reverse={r === 1}>
            {row.map((c) => (
              <div key={c.id} className="mx-3 grid h-32 w-[260px] place-items-center rounded-2xl border border-white/10 bg-white/[0.02] px-8 opacity-70 transition hover:border-brand/50 hover:opacity-100 sm:h-40 sm:w-[300px]">
                <ClientLogo client={c} />
              </div>
            ))}
          </CssMarquee>
        ))}
      </div>
    </section>
  );
}

export function Testimonials() {
  const { t, tf } = useI18n();
  const { testimonials } = useSiteData();
  if (!testimonials.length) return null;
  return (
    <section className="bg-ink-2 py-28 sm:py-36">
      <div className="container-x">
        <SectionLabel>{t("testimonials.label")}</SectionLabel>
        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {testimonials.map((q, i) => (
            <FadeUp key={q.id} delay={(i % 3) * 0.1} className="flex flex-col justify-between rounded-3xl border border-white/10 bg-ink p-8">
              <p className="text-xl leading-relaxed text-white/85">“{tf(q, "quote")}”</p>
              <div className="mt-10 flex items-center gap-4">
                {q.photo ? <img src={q.photo} alt="" className="h-12 w-12 rounded-full object-cover" loading="lazy" /> : <span className="grid h-12 w-12 place-items-center rounded-full bg-brand font-bold">{q.name.charAt(0)}</span>}
                <div>
                  <p className="font-semibold">{q.name}</p>
                  <p className="text-sm text-white/50">{q.company}</p>
                </div>
              </div>
            </FadeUp>
          ))}
        </div>
      </div>
    </section>
  );
}
