import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { api } from "../../lib/api";
import type { Lang } from "../../lib/types";
import { cn } from "../../lib/utils";
import { useAdmin } from "../context";
import { Badge, Card, Empty, Icon, Input, Loading, useLoad } from "../ui";
import { tr, trn, trNode } from "../i18n";

/**
 * FAQ translations: which questions the chat assistant can answer in English, French and Arabic.
 * Used in Live chat → "FAQ languages" (full table) and on the /admin/faqs list (per-row chips + warning).
 */

export type FaqLike = { id: number | string; category?: unknown; hits?: unknown; active?: unknown } & Partial<Record<`question_${Lang}` | `answer_${Lang}`, unknown>>;
type TrState = "done" | "partial" | "missing";

const LANGS: Lang[] = ["en", "fr", "ar"];
const SHORT: Record<Lang, string> = { en: "EN", fr: "FR", ar: "AR" };
const NAME: Record<Lang, string> = { en: "English", fr: "French", ar: "Arabic" };
const has = (v: unknown) => !!String(v ?? "").trim();

/** Question and answer both written (done), only one of them (partial) or neither (missing). */
export function trState(f: FaqLike, l: Lang): TrState {
  const q = has(f[`question_${l}`]);
  const a = has(f[`answer_${l}`]);
  return q && a ? "done" : q || a ? "partial" : "missing";
}
const complete = (f: FaqLike, l: Lang) => trState(f, l) === "done";
/** First language to fill in, for the edit link. */
const firstGap = (f: FaqLike): Lang => LANGS.find((l) => !complete(f, l)) ?? "en";
const STATE_LABEL: Record<TrState, string> = { done: "written", partial: "incomplete (question or answer missing)", missing: "missing" };

/** One-line status for the generic list subtitle, e.g. "Missing FR & AR". */
export function faqLangSummary(f: FaqLike): string {
  const gaps = LANGS.filter((l) => !complete(f, l)).map((l) => SHORT[l]);
  return gaps.length ? `Missing ${gaps.join(" & ")}` : "";
}

/** EN / FR / AR chips: green when written, amber when incomplete, red when missing. */
export function LangChips({ row, link = true, stacked = false }: { row: FaqLike; link?: boolean; stacked?: boolean }) {
  return (
    <span className={cn("flex", stacked ? "h-full w-full flex-col justify-center gap-[3px] p-1" : "items-center gap-1")}>
      {LANGS.map((l) => {
        const s = trState(row, l);
        const cls = cn(
          "inline-flex items-center justify-center gap-0.5 rounded-md font-semibold tabular-nums",
          stacked ? "h-[12px] w-full text-[9px] leading-none" : "h-6 min-w-[38px] px-1.5 text-[11px]",
          s === "done" && "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
          s === "partial" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
          s === "missing" && "bg-brand/10 text-brand-600 dark:text-brand-300",
        );
        const title = `${NAME[l]}: ${STATE_LABEL[s]}`;
        const inner = (
          <>
            {SHORT[l]}
            {!stacked && <Icon name={s === "done" ? "check" : s === "partial" ? "alert" : "x"} className="h-3 w-3" />}
          </>
        );
        return link ? (
          <Link key={l} to={`/admin/faqs/${row.id}?lang=${l}`} className={cn(cls, "hover:ring-1 hover:ring-current")} title={title} aria-label={title}>
            {inner}
          </Link>
        ) : (
          <span key={l} className={cls} title={title} aria-label={title}>
            {inner}
          </span>
        );
      })}
    </span>
  );
}

/** Header button on /admin/faqs: how many questions lack French or Arabic text (links to the full view when allowed). */
export function FaqLanguagesButton() {
  const { can } = useAdmin();
  const [items, setItems] = useState<FaqLike[] | null>(null);
  useEffect(() => {
    let alive = true;
    api<{ items: FaqLike[] }>("admin/faqs")
      .then((r) => alive && setItems(r.items))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!items) return null;
  const fr = items.filter((f) => f.active !== false && !complete(f, "fr")).length;
  const ar = items.filter((f) => f.active !== false && !complete(f, "ar")).length;
  const gaps = Math.max(fr, ar);
  const label = gaps ? tr("To translate: {fr} FR · {ar} AR", { fr, ar }) : tr("EN · FR · AR complete");
  const cls = cn(
    "inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium",
    gaps ? "border-amber-500/30 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:text-amber-300" : "border-fg/10 bg-surface text-fg/70",
  );
  const body = (
    <>
      <Icon name={gaps ? "alert" : "globe"} className="h-4 w-4" />
      {label}
    </>
  );
  return can("chatbot") ? (
    <Link to={`/admin/chat?tab=languages${gaps ? `&missing=${fr >= ar ? "fr" : "ar"}` : ""}`} className={cls} title={tr("FAQ languages in Live chat")}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}

type Filter = "all" | "fr" | "ar" | "done";

/** Live chat → FAQ languages. */
export function FaqLanguages({ initialFilter }: { initialFilter?: string | null }) {
  const { data, loading } = useLoad<{ items: (FaqLike & { id: number; category: string; hits: number; active: boolean })[] }>("admin/chat/faqs");
  const [filter, setFilter] = useState<Filter>(initialFilter === "fr" || initialFilter === "ar" || initialFilter === "done" ? initialFilter : "all");
  const [q, setQ] = useState("");
  const items = useMemo(() => data?.items ?? [], [data]);

  const counts = useMemo(
    () => ({
      all: items.length,
      fr: items.filter((f) => !complete(f, "fr")).length,
      ar: items.filter((f) => !complete(f, "ar")).length,
      done: items.filter((f) => LANGS.every((l) => complete(f, l))).length,
      per: Object.fromEntries(LANGS.map((l) => [l, items.filter((f) => complete(f, l)).length])) as Record<Lang, number>,
    }),
    [items],
  );

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((f) => {
      if (filter === "fr" && complete(f, "fr")) return false;
      if (filter === "ar" && complete(f, "ar")) return false;
      if (filter === "done" && !LANGS.every((l) => complete(f, l))) return false;
      return !s || LANGS.some((l) => `${f[`question_${l}`] ?? ""} ${f[`answer_${l}`] ?? ""} ${f.category}`.toLowerCase().includes(s));
    });
  }, [items, filter, q]);

  if (loading && !data) return <Loading />;

  const FILTERS: { id: Filter; label: string; n: number }[] = [
    { id: "all", label: "All", n: counts.all },
    { id: "fr", label: "Missing French", n: counts.fr },
    { id: "ar", label: "Missing Arabic", n: counts.ar },
    { id: "done", label: "Complete", n: counts.done },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {LANGS.map((l) => {
          const n = counts.per[l];
          const pct = counts.all ? Math.round((n / counts.all) * 100) : 0;
          return (
            <div key={l} className="rounded-2xl border border-fg/[0.07] bg-surface p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className={cn("text-sm font-semibold", l === "ar" && "font-arabic")}>{l === "en" ? tr("English") : l === "fr" ? tr("Français") : tr("العربية")}</span>
                <span className="text-xs tabular-nums text-fg/50">
                  <span className="font-semibold text-fg">{n}</span> / {counts.all} {tr("answered")}
                </span>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-fg/[0.06]">
                <div className={cn("h-full rounded-full", pct === 100 ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {(counts.fr > 0 || counts.ar > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-500/10 p-3.5 text-[13px] text-amber-800 dark:text-amber-300">
          <Icon name="alert" className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            {[counts.fr ? trn(counts.fr, "{n} question without French", "{n} questions without French") : "", counts.ar ? tr("{n} without Arabic", { n: counts.ar }) : ""].filter(Boolean).join(` ${tr("and")} `)}{tr(". Visitors who write in that language get the answer in another one (French → English; Arabic → French, then English).")}
          </span>
        </div>
      )}

      <Card
        padded={false}
        title={tr("Questions by language")}
        description={tr("The assistant answers in the language the visitor writes in. Click a language to write its question and answer.")}
        actions={
          <Link to="/admin/faqs/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:bg-brand-600">
            <Icon name="plus" className="h-4 w-4" /> {tr("New question")}
          </Link>
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-fg/[0.06] px-5 py-3">
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-fg/[0.05] p-1" role="group" aria-label={tr("Filter")}>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors", filter === f.id ? "bg-surface text-fg shadow-sm" : "text-fg/55 hover:text-fg")}
              >
                {trNode(f.label)}
                <span className={cn("tabular-nums", (f.id === "fr" || f.id === "ar") && f.n ? "font-bold text-amber-600 dark:text-amber-300" : "text-fg/40")}>{f.n}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search in all languages…")} className="h-9 ps-9" aria-label={tr("Search the FAQ")} />
          </div>
        </div>
        {list.length === 0 ? (
          <div className="p-6">
            <Empty icon={filter === "all" ? "messages" : "check"} title={filter === "all" ? tr("No question found") : tr("Nothing to translate here")} text={q ? `No question matches “${q}”.` : undefined} />
          </div>
        ) : (
          <ul>
            {list.map((f) => {
              const title = LANGS.map((l) => String(f[`question_${l}`] ?? "").trim()).find(Boolean) || "Untitled";
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-fg/[0.05] px-5 py-3 last:border-0 hover:bg-fg/[0.015]">
                  <Link to={`/admin/faqs/${f.id}?lang=${firstGap(f)}`} className="min-w-0 flex-1 basis-[260px]">
                    <span className="flex items-center gap-2">
                      <span className={cn("truncate text-sm font-medium", !f.active && "text-fg/45")} dir="auto">
                        {title}
                      </span>
                      {!f.active && <Badge>{tr("Inactive")}</Badge>}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-fg/45">
                      {[f.category, f.hits ? `answered ${f.hits}×` : ""].filter(Boolean).join(" · ") || "—"}
                    </span>
                  </Link>
                  <LangChips row={f} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
