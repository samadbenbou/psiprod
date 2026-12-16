import { LayoutGroup, motion } from "motion/react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { CTASection, PageHero, SectionLabel, useTitle } from "../components/Common";
import { Cover } from "../components/Cover";
import { ArrowUpRight } from "../components/Icons";
import { FadeUp, RevealText } from "../components/Reveal";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import type { Post } from "../lib/types";
import { cn, formatDate, paragraphs } from "../lib/utils";
import NotFound from "./NotFound";

export function PostCard({ post, index = 0, className = "" }: { post: Post; index?: number; className?: string }) {
  const { tf, t, path, lang } = useI18n();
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
          {post.published_at && <time className="text-sm text-white/45">{formatDate(post.published_at, lang)}</time>}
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

export default function Blog() {
  const { t, tf } = useI18n();
  const { posts, services } = useSiteData();
  const [filter, setFilter] = useState<number | null>(null);
  useTitle(t("nav.blog"));
  const categories = useMemo(() => services.filter((s) => posts.some((p) => p.service_id === s.id)), [services, posts]);
  const list = filter ? posts.filter((p) => p.service_id === filter) : posts;

  return (
    <>
      <PageHero label={t("blog.hero.label")} title={t("blog.hero.title")} text={t("blog.hero.text")} />
      <section className="container-x pb-24 sm:pb-32">
        {categories.length > 1 && (
          <LayoutGroup>
            <div className="mb-12 flex flex-wrap gap-2">
              {[{ id: null as number | null, label: t("common.all") }, ...categories.map((c) => ({ id: c.id as number | null, label: tf(c, "title") }))].map((c) => (
                <button
                  key={String(c.id)}
                  type="button"
                  onClick={() => setFilter(c.id)}
                  className={cn("relative rounded-full border px-5 py-2.5 text-sm font-medium transition-colors", filter === c.id ? "border-transparent text-white" : "border-white/15 text-white/65 hover:text-white")}
                >
                  {filter === c.id && <motion.span layoutId="blog-pill" className="absolute inset-0 rounded-full bg-brand" transition={{ type: "spring", stiffness: 400, damping: 35 }} />}
                  <span className="relative">{c.label}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>
        )}
        {list.length === 0 ? (
          <p className="py-20 text-center text-white/50">{t("blog.empty")}</p>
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

export function BlogPost() {
  const { slug } = useParams();
  const { t, tf, path, lang } = useI18n();
  const { posts, services } = useSiteData();
  const post = posts.find((p) => p.slug === slug);
  useTitle(post ? tf(post, "title") : undefined);
  if (!post) return <NotFound />;

  const service = services.find((s) => s.id === post.service_id);
  const more = posts.filter((p) => p.id !== post.id).slice(0, 3);
  const body = paragraphs(tf(post, "body"));
  const excerpt = tf(post, "excerpt");
  const showExcerpt = excerpt && body[0] !== excerpt;

  return (
    <>
      <article className="pt-36 sm:pt-44">
        <header className="container-x max-w-5xl">
          <FadeUp>
            <Link to={path("/blog")} className="eyebrow hover:text-white">
              <span className="text-brand">←</span> {t("blog.back")}
            </Link>
          </FadeUp>
          <FadeUp delay={0.05} className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/50">
            {service && <SectionLabel>{tf(service, "title")}</SectionLabel>}
            {post.published_at && <time>{formatDate(post.published_at, lang)}</time>}
          </FadeUp>
          <RevealText as="h1" text={tf(post, "title")} className="display mt-6 text-[clamp(2.2rem,5.5vw,5.5rem)]" stagger={0.04} />
        </header>
        {post.cover && (
          <FadeUp className="container-x mt-14">
            <div className="aspect-[16/9] overflow-hidden rounded-[28px]">
              <img src={post.cover} alt={tf(post, "title")} className="h-full w-full object-cover" />
            </div>
          </FadeUp>
        )}
        <div className="container-x max-w-3xl space-y-6 py-16 sm:py-24">
          {showExcerpt && (
            <FadeUp>
              <p className="text-[clamp(1.3rem,2vw,1.8rem)] font-medium leading-snug">{excerpt}</p>
            </FadeUp>
          )}
          {body.map((p, i) => (
            <FadeUp key={i} delay={0.05 * i}>
              <p className={cn("leading-relaxed", i === 0 && !showExcerpt ? "text-[clamp(1.2rem,1.8vw,1.6rem)] font-medium text-white" : "text-lg text-white/70")}>{p}</p>
            </FadeUp>
          ))}
        </div>
      </article>

      {more.length > 0 && (
        <section className="container-x border-t border-white/10 py-20 sm:py-28">
          <div className="mb-12 flex items-end justify-between gap-6">
            <h2 className="display text-[clamp(2rem,4.5vw,4rem)]">{t("home.news.title")}</h2>
            <Link to={path("/blog")} className="btn btn-ghost group hidden sm:inline-flex">
              {t("blog.back")}
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:rotate-45 rtl:-scale-x-100" />
            </Link>
          </div>
          <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {more.map((p, i) => (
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
