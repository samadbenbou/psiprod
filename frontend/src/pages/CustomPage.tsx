import { useParams } from "react-router";
import { ArticleBlockView } from "../components/ArticleBlockView";
import { ButtonLink, CTASection, PageHero, ProjectCard, SectionLabel, useTitle } from "../components/Common";
import { ParallaxImage } from "../components/Parallax";
import { FadeUp, RevealText } from "../components/Reveal";
import { useI18n } from "../lib/i18n";
import { articleBlocks } from "../lib/article";
import { useSiteData } from "../lib/site";
import type { Page } from "../lib/types";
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

/** Page with a cover image: a service page for one city or one need. Same text markup as the blog articles. */
function LandingPage({ page }: { page: Page }) {
  const { t, tf, path } = useI18n();
  const { services, projects } = useSiteData();
  const service = services.find((s) => s.id === page.service_id);
  const related = service ? projects.filter((p) => p.service_id === service.id).slice(0, 3) : [];
  return (
    <>
      <PageHero label={service ? tf(service, "title") : "PSIPROD"} title={tf(page, "title")}>
        <FadeUp delay={0.3} className="mt-10">
          <ButtonLink to={path("/contact")}>{t("common.start_project")}</ButtonLink>
        </FadeUp>
      </PageHero>
      <section className="container-x">
        <ParallaxImage src={page.cover || ""} alt={tf(page, "title")} className="aspect-[16/10] rounded-[28px] sm:aspect-[21/9]" priority />
      </section>
      <article className="container-x max-w-4xl space-y-6 py-20 sm:py-28">
        {articleBlocks(tf(page, "body")).map((b, i) => (
          <FadeUp key={i}>
            <ArticleBlockView block={b} id={`section-${i}`} lead={i === 0} />
          </FadeUp>
        ))}
      </article>
      {related.length > 0 && (
        <section className="container-x pb-28 sm:pb-36">
          <RevealText as="h2" text={t("common.related_works")} className="display text-[clamp(2.2rem,5vw,4.5rem)]" />
          <div className="mt-14 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((p, i) => (
              <FadeUp key={p.id} delay={i * 0.08}>
                <ProjectCard project={p} />
              </FadeUp>
            ))}
          </div>
        </section>
      )}
      <CTASection />
    </>
  );
}

/** Pages edited in the admin (Join us, Privacy policy, Terms…), rendered from simple text markup. */
export default function CustomPage() {
  const { page: slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { pages } = useSiteData();
  const page = pages.find((p) => p.slug === slug);
  useTitle(page ? tf(page, "title") : undefined, page?.[`seo_title_${lang}`]);
  if (!page) return <NotFound />;
  if (page.cover) return <LandingPage page={page} />;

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
