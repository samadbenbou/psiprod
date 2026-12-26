import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { cn } from "../lib/utils";
import { LANG_LABELS, useLang, type Lang } from "../suite/lang";
import { I } from "../suite/icons";
import { Button, cardCls, Notice } from "../suite/ui";
import { MeetIcon } from "./icons";
import { clockOf, copy, meetError } from "./lib";
import { useT } from "./strings";
import type { Report } from "./types";

/** What was said in a meeting, as points: read, copy, download. */
export function ReportView({ code, session }: { code: string; session: number }) {
  const t = useT();
  const page = useLang();
  const [lang, setLang] = useState<Lang | null>(null); // null: not chosen yet
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);
  const [asked, setAsked] = useState(0);
  const write = useCallback(async (cancelled: () => boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ report: Report }>(`meet/${code}/report`, { method: "POST", json: { session, lang } });
      if (cancelled()) return;
      setReport(r.report);
      // Written before: it opens at once. Otherwise the person chooses.
      if (!lang && r.report.langs.length) return setLang(r.report.langs.includes(page) ? page : r.report.langs[0]);
    } catch (e) {
      if (cancelled()) return;
      setError(e);
      // The points did not come, but what was said is there.
      const r = await api<{ report: Report }>(`meet/${code}/report?session=${session}&lang=${lang ?? page}`).catch(() => null);
      if (!cancelled() && r) setReport(r.report);
    }
    if (!cancelled()) setBusy(false);
  }, [code, session, lang, page]);
  useEffect(() => {
    let off = false;
    void write(() => off);
    return () => void (off = true);
  }, [write, asked]);

  if (!report) {
    if (busy) return <Writing reading />;
    // Nobody was heard and nobody wrote: there is no report.
    if (error instanceof ApiError && error.status === 404) return <p className="text-sm text-fg/60">{t("Nothing was written down in this meeting, so there is no report.")}</p>;
    return <Notice>{meetError(error, t)}</Notice>;
  }
  if (!report.said) return <p className="text-sm text-fg/60">{t("Nothing was written down in this meeting, so there is no report.")}</p>;

  const p = lang && report.lang === lang ? report.points : null;
  const file = (format: "pdf" | "text") => `/api/meet/${code}/report?session=${report.session}&lang=${lang ?? page}&format=${format}`;
  const plain = () => [report.title, "", p?.summary ?? "", ...(p?.topics ?? []).flatMap((x) => ["", x.title, ...x.points.map((y) => `- ${y}`)]), ...section(t("Decisions"), p?.decisions), ...section(t("To do"), p?.actions.map(line)), ...section(t("To confirm"), p?.questions)].join("\n").trim();
  const line = (a: { who: string; what: string; when: string }) => `${a.who ? `${a.who}: ` : ""}${a.what}${a.when ? ` (${a.when})` : ""}`;
  const button = "inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-3.5 text-sm font-medium hover:border-brand/30 hover:bg-brand/10";
  return (
    <section className={cn(cardCls, "overflow-hidden")}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-fg/[0.07] p-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="font-semibold">{t("Report of the meeting")}</h2>
          <p className="truncate text-[13px] text-fg/55" dir="auto">{new Date(report.session).toLocaleDateString(page === "ar" ? "ar-MA" : page === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric" })}, {clockOf(report.session, page)} · {report.people.map((x) => x.name).join(", ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lang && <select aria-label={t("Language of the report")} value={lang} onChange={(e) => setLang(e.target.value as Lang)} disabled={busy} className="h-10 rounded-lg border border-fg/10 bg-surface px-3 text-sm outline-none">
            {Object.entries(LANG_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>}
          {p && <button type="button" className={button} onClick={() => void copy(plain()).then((ok) => { setCopied(ok); window.setTimeout(() => setCopied(false), 2000); })}><I n={copied ? "check" : "copy"} />{t(copied ? "Copied" : "Copy")}</button>}
          <a href={file("text")} download className={button}><I n="file" />{t("Text")}</a>
          {p && <a href={file("pdf")} download className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600"><I n="download" />{t("Download the PDF")}</a>}
        </div>
      </header>
      <div className="p-4 sm:p-6">
        {busy ? <Writing reading={!lang} /> : !lang && !error ? (
          <div className="py-4 text-center">
            <h3 className="font-semibold">{t("In which language do you want the report?")}</h3>
            <p className="mt-1 text-sm text-fg/55">{t("Whatever was spoken in the meeting. You can change it afterwards.")}</p>
            <div className="mx-auto mt-4 grid max-w-md gap-2 sm:grid-cols-3">
              {(["ar", "fr", "en"] as const).map((k) => (
                <button key={k} type="button" lang={k} onClick={() => setLang(k)} className="h-12 rounded-xl border border-fg/10 text-[15px] font-medium hover:border-brand/40 hover:bg-brand/10">{LANG_LABELS[k]}</button>
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="space-y-3">
            <Notice>{meetError(error, t)}</Notice>
            <Button onClick={() => setAsked((n) => n + 1)}>{t("Try again")}</Button>
          </div>
        ) : p && lang && (
          <div className="space-y-6" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
            {p.summary && <p className="text-[15.5px] leading-relaxed">{p.summary}</p>}
            {p.topics.map((x, i) => <Points key={i} title={x.title} items={x.points} />)}
            {!!p.decisions.length && <Points title={HEAD[lang].decisions} items={p.decisions} icon="check" />}
            {!!p.actions.length && <Points title={HEAD[lang].actions} items={p.actions.map(line)} icon="check" />}
            {!!p.questions.length && <Points title={HEAD[lang].questions} items={p.questions} />}
            <p className="border-t border-fg/[0.07] pt-4 text-xs text-fg/50">{HEAD[lang].note}</p>
          </div>
        )}
        <details className="mt-6 rounded-xl border border-fg/[0.07]">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{t("Everything that was said")} ({report.said})</summary>
          <div className="max-h-96 space-y-2 overflow-y-auto border-t border-fg/[0.07] p-4 text-sm">
            {[...report.lines.map((l) => ({ ...l, chat: false })), ...report.chat.map((l) => ({ ...l, chat: true }))].sort((a, b) => a.at - b.at).map((l, i) => (
              <p key={i} dir="auto">
                <span className="text-fg/45">{clockOf(l.at, page)}</span> <b className="font-semibold">{l.name}</b>{l.chat && <I n="chat" className="mx-1 inline h-3.5 w-3.5 text-fg/45" />} {l.text}
              </p>
            ))}
          </div>
        </details>
      </div>
    </section>
  );
}

/** The titles are in the language of the report, which may not be the one of the page. */
const HEAD = {
  fr: { decisions: "Décisions", actions: "À faire", questions: "À confirmer", note: "Écrit automatiquement à partir de la voix : vérifiez les noms, les chiffres et les dates." },
  en: { decisions: "Decisions", actions: "To do", questions: "To confirm", note: "Written automatically from speech: check names, figures and dates." },
  ar: { decisions: "القرارات", actions: "المهام", questions: "للتأكيد", note: "كُتب هذا التقرير آليا انطلاقا من الصوت: تحققوا من الأسماء والأرقام والتواريخ." },
};
const section = (title: string, items?: string[]) => (items?.length ? ["", title, ...items.map((x) => `- ${x}`)] : []);

function Points({ title, items, icon }: { title: string; items: string[]; icon?: string }) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <ul className="space-y-1.5">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed">
            {icon ? <I n={icon} className="mt-1 h-4 w-4 text-brand-600" /> : <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />}
            <span className="min-w-0">{x}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `reading`: what was said is fetched, nothing is being written yet. */
function Writing({ reading }: { reading?: boolean }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 py-6 text-sm text-fg/60" role="status">
      <MeetIcon n="notes" className="h-5 w-5 animate-pulse text-brand-600" />
      {t(reading ? "One moment…" : "The report is being written. It takes less than a minute.")}
    </div>
  );
}
