import { LayoutGroup, motion, useScroll, useSpring } from "motion/react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link, useParams } from "react-router";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { Cover } from "../components/Cover";
import { RichText } from "../components/RichText";
import { ArrowUpRight } from "../components/Icons";
import { FadeUp, RevealText } from "../components/Reveal";
import { useLenis } from "../components/SmoothScroll";
import { ShareButtons } from "../components/marketing/Share";
import { articleBlocks, stripInline, type ArticleBlock } from "../lib/article";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Lang, Post } from "../lib/types";
import { cn, formatDate } from "../lib/utils";
import NotFound from "./NotFound";

/* ------------------------------------------------------------ helpers */

/** Minutes to read the article body (≈ 200 words a minute). */
export function readingTime(post: Post, lang: Lang) {
  const text = stripInline(String(post[`body_${lang}`] || post.body_en || ""));
  const words = text.trim().split(/\s+/).filter(Boolean).length;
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

export function PostCard({ post, index = 0, className = "" }: { post: Post; index?: number; className?: string }) {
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
          {service && <span className="absolute start-4 top-4 rounded-full bg-ink/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">{tf(service, "title")}</span>}
        </div>
        <div className="mt-5 flex flex-1 flex-col">
          <PostMeta post={post} />
          <h3 className="mt-2 text-xl font-semibold leading-snug transition-colors group-hover:text-brand sm:text-2xl">{tf(post, "title")}</h3>
          <p className="mt-3 line-clamp-3 text-white/55">{tf(post, "excerpt")}</p>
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
  useTitle(t("nav.blog"));
  const categories = useMemo(() => services.filter((s) => posts.some((p) => p.service_id === s.id)), [services, posts]);
  const needle = fold(q.trim());
  const searching = !!needle || filter !== null;
  const featured = !searching && posts.length > 2 ? posts.find((p) => p.featured) ?? posts[0] : undefined;
  const list = posts.filter((p) => {
    if (p === featured) return false;
    if (filter && p.service_id !== filter) return false;
    if (!needle) return true;
    return fold([tf(p, "title"), tf(p, "excerpt"), p.tags || "", p.author || "", String(p[`body_${lang}`] || "")].join(" ")).includes(needle);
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
                className="h-12 w-full rounded-full border border-white/15 bg-transparent ps-12 pe-5 text-white outline-none transition-colors placeholder:text-white/35 focus:border-white/50"
              />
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
              <PostCard key={p.id} post={p} index={i} />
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
  const scaleX = useSpring(scrollYProgress, { stiffness: 200, damping: 30, restDelta: 0.001 });
  return <motion.div aria-hidden="true" style={{ scaleX }} className="fixed inset-x-0 top-0 z-[70] h-[3px] origin-left bg-brand rtl:origin-right" />;
}

/** One block of an article body (see lib/article.ts for the markup). */
function ArticleBlockView({ block, id, lead = false }: { block: ArticleBlock; id?: string; lead?: boolean }) {
  switch (block.type) {
    case "h2":
      return (
        <h2 id={id} className="scroll-mt-28 pt-6 text-[clamp(1.5rem,2.4vw,2.1rem)] font-semibold leading-tight">
          {stripInline(block.text)}
        </h2>
      );
    case "h3":
      return <h3 className="pt-2 text-xl font-semibold leading-snug sm:text-[1.35rem]">{stripInline(block.text)}</h3>;
    case "ul":
      return (
        <ul className="space-y-3 text-lg text-white/70">
          {block.items.map((it, j) => (
            <li key={j} className="flex gap-3">
              <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
              <span className="min-w-0 leading-relaxed">
                <RichText text={it} />
              </span>
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol className="space-y-4 text-lg text-white/70">
          {block.items.map((it, j) => (
            <li key={j} className="flex gap-4">
              <span className="mt-[0.1em] grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-semibold tabular-nums text-brand" aria-hidden="true">
                {j + 1}
              </span>
              <span className="min-w-0 leading-relaxed">
                <RichText text={it} />
              </span>
            </li>
          ))}
        </ol>
      );
    case "faq":
      return (
        <section aria-labelledby={id} className="pt-6">
          <h2 id={id} className="scroll-mt-28 text-[clamp(1.5rem,2.4vw,2.1rem)] font-semibold leading-tight">
            {stripInline(block.title)}
          </h2>
          {block.intro.length > 0 && (
            <div className="mt-6 space-y-6">
              {block.intro.map((b, j) => (
                <ArticleBlockView key={j} block={b} />
              ))}
            </div>
          )}
          {block.items.length > 0 && (
            <div className="mt-8 divide-y divide-white/10 rounded-[22px] border border-white/10">
              {block.items.map((item, j) => (
                <div key={j} className="p-6 sm:p-8">
                  <h3 className="text-lg font-semibold leading-snug text-white sm:text-xl">{stripInline(item.q)}</h3>
                  <div className="mt-3 space-y-4 [&_ol]:text-base [&_p]:text-base [&_ul]:text-base sm:[&_ol]:text-lg sm:[&_p]:text-lg sm:[&_ul]:text-lg">
                    {item.a.map((b, k) => (
                      <ArticleBlockView key={k} block={b} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    default:
      return (
        <p className={cn("leading-relaxed", lead ? "text-[clamp(1.2rem,1.8vw,1.6rem)] font-medium text-white" : "text-lg text-white/70")}>
          <RichText text={block.text} />
        </p>
      );
  }
}

export function BlogPost() {
  const { slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { posts, services } = useSiteData();
  const lenis = useLenis();
  const articleRef = useRef<HTMLElement>(null);
  const post = posts.find((p) => p.slug === slug);
  useTitle(post ? tf(post, "title") : undefined);
  // The article's own Google title (admin SEO card), when set, also names the browser tab.
  const seoTitle = post ? String(post[`seo_title_${lang}`] || "").trim() : "";
  useEffect(() => {
    if (seoTitle) document.title = seoTitle;
  }, [seoTitle]);
  if (!post) return <NotFound />;

  const title = tf(post, "title");
  const service = services.find((s) => s.id === post.service_id);
  const blocks = articleBlocks(tf(post, "body"));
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
