import { useParams } from "react-router";
import { ButtonLink, SectionLabel, useTitle } from "../components/Common";
import { FadeUp, RevealText } from "../components/Reveal";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { splitEmails, textBlocks } from "../lib/utils";
import NotFound from "./NotFound";

function Rich({ text }: { text: string }) {
  return (
    <>
      {splitEmails(text).map((part, i) =>
        part.email ? (
          <a key={i} href={`mailto:${part.text}`} className="font-medium text-brand hover:underline" dir="ltr">
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/** Pages edited in the admin (Join us, Privacy policy, Terms…), rendered from simple text markup. */
export default function CustomPage() {
  const { page: slug } = useParams();
  const { t, tf, path } = useI18n();
  const { pages } = useSiteData();
  const page = pages.find((p) => p.slug === slug);
  useTitle(page ? tf(page, "title") : undefined);
  if (!page) return <NotFound />;

  const blocks = textBlocks(tf(page, "body"));
  const isJoin = page.slug === "join-us";

  return (
    <article className="pb-24 pt-40 sm:pb-32 sm:pt-48">
      <div className="container-x max-w-4xl">
        <FadeUp>
          <SectionLabel>PSIPROD</SectionLabel>
        </FadeUp>
        <RevealText as="h1" text={tf(page, "title")} className="display mt-6 text-[clamp(2.6rem,7vw,6.5rem)]" stagger={0.05} />
        <div className="mt-14 space-y-6">
          {blocks.map((b, i) => (
            <FadeUp key={i} delay={Math.min(i, 6) * 0.03}>
              {b.type === "h" ? (
                <h2 className="pt-6 text-2xl font-bold tracking-tight sm:text-3xl">{b.text}</h2>
              ) : b.type === "ul" ? (
                <ul className="space-y-2.5">
                  {b.items.map((it, k) => (
                    <li key={k} className="flex gap-3 text-lg leading-relaxed text-white/70">
                      <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      <span>
                        <Rich text={it} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : /^(last updated|dernière mise à jour|آخر تحديث)/i.test(b.text) ? (
                <p className="text-sm uppercase tracking-[0.14em] text-white/40">{b.text}</p>
              ) : (
                <p className={i === 0 && isJoin ? "text-[clamp(1.3rem,2.2vw,2rem)] font-medium leading-snug" : "text-lg leading-relaxed text-white/70"}>
                  <Rich text={b.text} />
                </p>
              )}
            </FadeUp>
          ))}
        </div>
        {isJoin && (
          <FadeUp className="mt-14">
            <ButtonLink to={path("/contact")}>{t("nav.cta")}</ButtonLink>
          </FadeUp>
        )}
      </div>
    </article>
  );
}
