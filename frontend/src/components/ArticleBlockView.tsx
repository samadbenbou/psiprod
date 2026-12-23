import { RichText } from "./RichText";
import { stripInline, type ArticleBlock } from "../lib/article";
import { cn } from "../lib/utils";

/** One block of an article body (see lib/article.ts for the markup). */
export function ArticleBlockView({ block, id, lead = false }: { block: ArticleBlock; id?: string; lead?: boolean }) {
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
