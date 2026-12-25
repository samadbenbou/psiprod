import { LayoutGroup, motion, useScroll, useSpring } from "motion/react";
import { useMemo, useRef, useState, type RefObject } from "react";
import { Link, useParams } from "react-router";
import { ClearSearch } from "../components/ClearSearch";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { Cover } from "../components/Cover";
import { ArticleBlockView } from "../components/ArticleBlockView";
import { ArrowUpRight, SocialIcon } from "../components/Icons";
import { FadeUp, RevealText } from "../components/Reveal";
import { useLenis } from "../components/SmoothScroll";
import { ShareButtons } from "../components/marketing/Share";
import { articleBlocks, stripInline } from "../lib/article";
import { useI18n } from "../lib/i18n";
import { useAllPostBodies, usePostBody } from "../lib/post-body";
import { useSiteData } from "../lib/site";
import type { Lang, Post } from "../lib/types";
import { cn, formatDate, IS_TOUCH } from "../lib/utils";
import NotFound from "./NotFound";

/* ------------------------------------------------------------ helpers */

/** Minutes to read the article body (≈ 200 words a minute). */
export function readingTime(post: Post, lang: Lang) {
  const text = stripInline(String(post[`body_${lang}`] || post.body_en || ""));
  const words = post.words?.[lang] ?? text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

const tagsOf = (post: Post) => (post.tags || "").split(",").map((t) => t.trim()).filter(Boolean);

/** Lower-case text without accents, for search. */
const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

function PostMeta({ post, className = "" }: { post: Post; className?: string }) {
  const { t, lang } = useI18n();
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 text-sm text-white/45", className)}>
      {post.published_at && <time dateTime={post.published_at}>{formatDate(post.published_at, lang)}</time>}
      {post.published_at && <span aria-hidden="true">·</span>}
      <span>
        {readingTime(post, lang)} {t("blog.min_read")}
      </span>
    </p>
  );
}

/* ------------------------------------------------------------ cards */

export function PostCard({ post, index = 0, className = "", heading: Heading = "h3" }: { post: Post; index?: number; className?: string; heading?: "h2" | "h3" }) {
  const { tf, t, path } = useI18n();
  const { services } = useSiteData();
  const service = services.find((s) => s.id === post.service_id);
  return (
    <FadeUp delay={(index % 3) * 0.08} className={className}>
      <Link to={path(`/blog/${post.slug}`)} className="group flex h-full flex-col" data-cursor={t("blog.read")}>
        <div className="relative aspect-[16/11] overflow-hidden rounded-[22px] bg-ink-3">
          <div className="absolute inset-0 transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-105">
            <Cover src={post.cover} title={tf(post, "title")} />
          </div>
          {service && <span className="absolute start-4 top-4 rounded-full bg-ink/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur touch:backdrop-blur-none">{tf(service, "title")}</span>}
        </div>
        <div className="mt-5 flex flex-1 flex-col">
          <PostMeta post={post} />
          <Heading className="mt-2 text-xl font-semibold leading-snug transition-colors group-hover:text-brand sm:text-2xl">{tf(post, "title")}</Heading>
          <p className="mt-3 line-clamp-3 rtl:leading-[1.75] text-white/55">{tf(post, "excerpt")}</p>
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold">
            {t("blog.read")}
            <ArrowUpRight className="h-4 w-4 text-brand transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
          </span>
        </div>
      </Link>
    </FadeUp>
  );
}

function FeaturedPost({ post }: { post: Post }) {
  const { tf, t, path } = useI18n();
  const { services } = useSiteData();
  const service = services.find((s) => s.id === post.service_id);
  return (
    <FadeUp className="mb-20">
      <Link to={path(`/blog/${post.slug}`)} className="group grid items-center gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-14" data-cursor={t("blog.read")}>
        <div className="relative aspect-[16/10] overflow-hidden rounded-[28px] bg-ink-3">
          <div className="absolute inset-0 transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:scale-105">
            <Cover src={post.cover} title={tf(post, "title")} />
          </div>
          <span className="absolute start-5 top-5 rounded-full bg-brand px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white">{t("blog.featured")}</span>
        </div>
        <div>
          {service && <SectionLabel>{tf(service, "title")}</SectionLabel>}
          <h2 className="display mt-5 text-[clamp(2rem,3.8vw,3.6rem)] transition-colors group-hover:text-brand">{tf(post, "title")}</h2>
          <PostMeta post={post} className="mt-5" />
          <p className="mt-5 line-clamp-4 text-lg leading-relaxed text-white/60">{tf(post, "excerpt")}</p>
          <span className="btn btn-ghost mt-8">
            {t("blog.read")}
            <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
          </span>
        </div>
      </Link>
    </FadeUp>
  );
}

/* ------------------------------------------------------------ list */

export default function Blog() {
  const { t, tf, lang } = useI18n();
  const { posts, services } = useSiteData();
  const [filter, setFilter] = useState<number | null>(null);
  const [q, setQ] = useState("");
  useTitle(t("meta.blog.title") || t("nav.blog"));
  const categories = useMemo(() => services.filter((s) => posts.some((p) => p.service_id === s.id)), [services, posts]);
  const needle = fold(q.trim());
  const searching = !!needle || filter !== null;
  const bodies = useAllPostBodies(!!needle);
  const featured = !searching && posts.length > 2 ? posts.find((p) => p.featured) ?? posts[0] : undefined;
  const list = posts.filter((p) => {
    if (p === featured) return false;
    if (filter && p.service_id !== filter) return false;
    if (!needle) return true;
    return fold([tf(p, "title"), tf(p, "excerpt"), p.tags || "", p.author || "", String(p[`body_${lang}`] || bodies[p.slug]?.[`body_${lang}`] || "")].join(" ")).includes(needle);
  });

  return (
    <>
      <PageHero label={t("blog.hero.label")} title={t("blog.hero.title")} text={t("blog.hero.text")} />
      <section className="container-x pb-24 sm:pb-32">
        {posts.length > 3 && (
          <div className="mb-12 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            {categories.length > 1 ? (
              <LayoutGroup>
                <div className="flex flex-wrap gap-2">
                  {[{ id: null as number | null, label: t("common.all") }, ...categories.map((c) => ({ id: c.id as number | null, label: tf(c, "title") }))].map((c) => (
                    <button
                      key={String(c.id)}
                      type="button"
                      onClick={() => setFilter(c.id)}
                      aria-pressed={filter === c.id}
                      className={cn("relative rounded-full border px-5 py-2.5 text-sm font-medium transition-colors", filter === c.id ? "border-transparent text-white" : "border-white/15 text-white/65 hover:text-white")}
                    >
                      {filter === c.id && <motion.span layoutId="blog-pill" className="absolute inset-0 rounded-full bg-brand" transition={{ type: "spring", stiffness: 400, damping: 35 }} />}
                      <span className="relative">{c.label}</span>
                    </button>
                  ))}
                </div>
              </LayoutGroup>
            ) : (
              <span />
            )}
            <label className="relative block w-full lg:w-[340px]">
              <span className="sr-only">{t("blog.search")}</span>
              <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("blog.search")}
                className="h-12 w-full rounded-full border border-white/15 bg-transparent ps-12 pe-12 text-white outline-none transition-colors placeholder:text-white/35 focus:border-white/50"
              />
              <ClearSearch value={q} onClear={() => setQ("")} lang={lang} className="absolute end-1.5 top-1 h-10 w-10 text-white" />
            </label>
          </div>
        )}
        {featured && <FeaturedPost post={featured} />}
        {posts.length === 0 ? (
          <p className="py-20 text-center text-white/50">{t("blog.empty")}</p>
        ) : list.length === 0 ? (
          <p className="py-20 text-center text-white/50">{t("blog.no_results")}</p>
        ) : (
          <div className="grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p, i) => (
              <PostCard key={p.id} post={p} index={i} heading="h2" />
            ))}
          </div>
        )}
      </section>
      <CTASection />
    </>
  );
}

/* ------------------------------------------------------------ article */

function ReadingProgress({ target }: { target: RefObject<HTMLElement | null> }) {
  const { scrollYProgress } = useScroll({ target, offset: ["start start", "end end"] });
  // Phones: the bar follows the scroll directly, without a spring that keeps running after it.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const scaleX = IS_TOUCH ? scrollYProgress : useSpring(scrollYProgress, { stiffness: 200, damping: 30, restDelta: 0.001 });
  return <motion.div aria-hidden="true" style={{ scaleX }} className="fixed inset-x-0 top-0 z-[70] h-[3px] origin-left bg-brand rtl:origin-right" />;
}

/** Invitation to ask for a quote, right after the text of an article. */
function QuoteBox({ whatsapp }: { whatsapp?: string }) {
  const { t, path } = useI18n();
  return (
    <FadeUp>
      <aside className="mt-10 rounded-[22px] border border-white/10 bg-white/[0.04] p-6 sm:p-8">
        <p className="text-2xl font-semibold leading-tight">{t("blog.cta_title")}</p>
        <p className="mt-3 text-white/70">{t("blog.cta_text")}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to={path("/contact")} className="btn btn-primary group">
            {t("blog.cta_button")}
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:rotate-45 rtl:-scale-x-100" />
          </Link>
          {whatsapp && (
            <a href={`https://wa.me/${String(whatsapp).replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="btn btn-ghost">
              <SocialIcon name="whatsapp" className="h-4 w-4" />
              WhatsApp
            </a>
          )}
        </div>
      </aside>
    </FadeUp>
  );
}

export function BlogPost() {
  const { slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { posts, services, settings } = useSiteData();
  const lenis = useLenis();
  const articleRef = useRef<HTMLElement>(null);
  const post = posts.find((p) => p.slug === slug);
  useTitle(post ? tf(post, "title") : undefined, post?.[`seo_title_${lang}`]);
  const loaded = usePostBody(post);
  if (!post) return <NotFound />;

  const body = typeof loaded === "object" ? loaded : undefined;
  const title = tf(post, "title");
  const service = services.find((s) => s.id === post.service_id);
  const blocks = articleBlocks(body?.[`body_${lang}`] || body?.body_en);
  const excerpt = tf(post, "excerpt");
  const firstP = blocks.find((b) => b.type === "p");
  const showExcerpt = excerpt && (!firstP || firstP.text !== excerpt);
  const headings = blocks.flatMap((b, i) =>
    b.type === "h2" || b.type === "faq" ? [{ id: `section-${i}`, text: stripInline(b.type === "faq" ? b.title : b.text) }] : [],
  );
  const tags = tagsOf(post);

  // Related: same category first, then shared tags, then the most recent.
  const related = posts
    .filter((p) => p.id !== post.id)
    .map((p, i) => ({ p, score: (p.service_id && p.service_id === post.service_id ? 10 : 0) + tagsOf(p).filter((x) => tags.includes(x)).length * 3 - i * 0.01 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.p);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (lenis.current) lenis.current.scrollTo(el, { offset: -110 });
    else el.scrollIntoView({ behavior: "smooth" });
  };

  let firstParagraph = !showExcerpt;
  return (
    <>
      <ReadingProgress target={articleRef} />
      <article ref={articleRef} className="pt-36 sm:pt-44">
        <header className="container-x max-w-5xl">
          <FadeUp>
            <Link to={path("/blog")} className="eyebrow hover:text-white">
              <span className="text-brand rtl:-scale-x-100">←</span> {t("blog.back")}
            </Link>
          </FadeUp>
          <FadeUp delay={0.05} className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/50">
            {service && <SectionLabel>{tf(service, "title")}</SectionLabel>}
            <PostMeta post={post} />
          </FadeUp>
          <RevealText as="h1" text={title} className="display mt-6 text-[clamp(2.2rem,5.5vw,5.5rem)]" stagger={0.04} />
          {post.author && (
            <FadeUp delay={0.15} className="mt-8 flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-brand text-sm font-bold uppercase text-white">
                {post.author
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)}
              </span>
              <span className="text-sm">
                <span className="text-white/45">{t("blog.by")} </span>
                <span className="font-semibold">{post.author}</span>
              </span>
            </FadeUp>
          )}
        </header>
        {post.cover && (
          <FadeUp className="container-x mt-14">
            <div className="aspect-[16/9] overflow-hidden rounded-[28px]">
              <img src={post.cover} alt={title} className="h-full w-full object-cover" />
            </div>
          </FadeUp>
        )}
        {!loaded ? (
          <div className="min-h-screen" aria-busy="true" />
        ) : (
          <div className={cn("container-x py-16 sm:py-24", headings.length >= 2 ? "grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-16" : "max-w-3xl")}>
            {headings.length >= 2 && (
              <nav aria-label={t("blog.toc")} className="lg:order-2">
                <div className="rounded-[22px] border border-white/10 p-6 lg:sticky lg:top-28">
                  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{t("blog.toc")}</p>
                  <ol className="mt-4 space-y-3 text-sm">
                    {headings.map((h, i) => (
                      <li key={h.id} className="flex gap-3">
                        <span className="tabular-nums text-brand">{String(i + 1).padStart(2, "0")}</span>
                        <a
                          href={`#${h.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            jump(h.id);
                          }}
                          className="text-white/70 transition-colors hover:text-white"
                        >
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              </nav>
            )}
            <div className="min-w-0 max-w-3xl space-y-6">
              {showExcerpt && (
                <FadeUp>
                  <p className="text-[clamp(1.3rem,2vw,1.8rem)] font-medium leading-snug">{excerpt}</p>
                </FadeUp>
              )}
              {blocks.map((b, i) => {
                if (b.type !== "p")
                  return (
                    <FadeUp key={i}>
                      <ArticleBlockView block={b} id={`section-${i}`} />
                    </FadeUp>
                  );
                const lead = firstParagraph;
                firstParagraph = false;
                return (
                  <FadeUp key={i} delay={Math.min(0.05 * i, 0.3)}>
                    <ArticleBlockView block={b} lead={lead} />
                  </FadeUp>
                );
              })}

              {loaded === "error" && (
                <p className="text-white/70">
                  {t("blog.text_error")}{" "}
                  <button type="button" onClick={() => window.location.reload()} className="font-semibold text-white underline underline-offset-4">
                    {t("blog.text_retry")}
                  </button>
                </p>
              )}
              <QuoteBox whatsapp={settings.whatsapp} />

              {tags.length > 0 && (
                <div className="pt-8">
                  <p className="sr-only">{t("blog.tags")}</p>
                  <ul className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <li key={tag} className="rounded-full bg-white/[0.06] px-3.5 py-1.5 text-sm text-white/70">
                        #{tag}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ShareButtons title={title} className="border-t border-white/10 pt-8" />
            </div>
          </div>
        )}
      </article>

      {related.length > 0 && (
        <section className="container-x border-t border-white/10 py-20 sm:py-28">
          <div className="mb-12 flex items-end justify-between gap-6">
            <h2 className="display text-[clamp(2rem,4.5vw,4rem)]">{t("blog.related")}</h2>
            <Link to={path("/blog")} className="btn btn-ghost group hidden sm:inline-flex">
              {t("blog.back")}
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:rotate-45 rtl:-scale-x-100" />
            </Link>
          </div>
          <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((p, i) => (
              <PostCard key={p.id} post={p} index={i} />
            ))}
          </div>
        </section>
      )}
      <CTASection />
    </>
  );
}

/** "Recent news" strip for the home page. */
export function NewsSection() {
  const { t, path } = useI18n();
  const { posts } = useSiteData();
  if (!posts.length) return null;
  return (
    <section className="container-x py-24 sm:py-32">
      <div className="mb-14 flex flex-wrap items-end justify-between gap-6">
        <div>
          <FadeUp>
            <SectionLabel>{t("home.news.label")}</SectionLabel>
          </FadeUp>
          <RevealText as="h2" text={t("home.news.title")} className="display mt-6 text-[clamp(2.4rem,6vw,6rem)]" />
        </div>
        <Link to={path("/blog")} className="btn btn-ghost group">
          {t("blog.back")}
          <ArrowUpRight className="h-4 w-4 transition-transform group-hover:rotate-45 rtl:-scale-x-100" />
        </Link>
      </div>
      <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
        {posts.slice(0, 3).map((p, i) => (
          <PostCard key={p.id} post={p} index={i} />
        ))}
      </div>
    </section>
  );
}
