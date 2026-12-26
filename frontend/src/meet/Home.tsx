import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { PublicFrame } from "../calendar/PublicFrame";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/utils";
import { LOCALES, useLang } from "../suite/lang";
import { I } from "../suite/icons";
import { Button, cardCls, Input, Notice, Spinner } from "../suite/ui";
import { MeetIcon } from "./icons";
import { clockOf, copy, meetError, meetLink, teamHome } from "./lib";
import { ReportView } from "./Report";
import { useT } from "./strings";
import type { ReportSummary } from "./types";
import { useApp } from "./useApp";

/** /meet: a meeting now, a code to join, and the reports of the past ones. */
export default function Home() {
  useApp();
  return <PublicFrame><Inner /></PublicFrame>;
}

/** /meet/<code>/report?session= */
export function ReportPage() {
  useApp();
  const { code = "" } = useParams();
  const [params] = useSearchParams();
  return <PublicFrame><div className="space-y-4 py-4"><BackLink /><ReportView code={code} session={Number(params.get("session")) || 0} /></div></PublicFrame>;
}
function BackLink() {
  const t = useT();
  const navigate = useNavigate();
  return <button type="button" onClick={() => void navigate("/meet")} className="flex items-center gap-1.5 text-sm font-medium text-fg/70 hover:text-fg"><I n="back" className="h-4 w-4" />{t("All the meetings")}</button>;
}

/** The code of "psiprod.com/meet/abc-defg-hij", or of the letters alone. */
const codeIn = (text: string) => {
  const m = /([a-z]{3})[\s-]?([a-z]{4})[\s-]?([a-z]{3})\s*\/?(?:\?.*)?$/i.exec(text.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}`.toLowerCase() : "";
};

function Inner() {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const [items, setItems] = useState<ReportSummary[] | null>(null);
  const [guest, setGuest] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState(false);
  const [made, setMade] = useState("");
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => {
    setError(null);
    api<{ items: ReportSummary[] }>("meet").then((r) => setItems(r.items), (e) => (e instanceof ApiError && e.status === 401 ? setGuest(true) : setError(e)));
  }, []);
  useEffect(load, [load]);

  const create = async (go: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const { code } = await api<{ code: string }>("meet", { method: "POST", json: { title: title.trim() } });
      if (go) return void navigate(`/meet/${code}`);
      setMade(code);
      setCopied(await copy(meetLink(code)));
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    const code = codeIn(typed);
    setBad(!code);
    if (code) void navigate(`/meet/${code}`);
  };
  return (
    <div className="space-y-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">PSIPROD Meet</h1>
          <p className="mt-1 text-sm text-fg/60">{t("Video meetings with your clients and the team, from the browser, with a report at the end.")}</p>
        </div>
        {items && <a href={teamHome()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-4 text-sm font-medium hover:border-brand/30 hover:bg-brand/10"><I n="calendar" />{t("Calendar")}</a>}
      </div>
      {error ? <Notice>{meetError(error, t)}</Notice> : null}
      <div className={cn("grid gap-4", !guest && "md:grid-cols-2")}>
        {!guest && (
          <div className={cn(cardCls, "space-y-3 p-5")}>
            <h2 className="flex items-center gap-2 font-semibold"><MeetIcon n="camera" className="h-5 w-5 text-brand-600" />{t("New meeting")}</h2>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Title (optional)")} aria-label={t("Title (optional)")} maxLength={200} dir="auto" />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={busy || !items} onClick={() => void create(true)}>{t("Start now")}</Button>
              <Button disabled={busy || !items} onClick={() => void create(false)}><I n="link" />{t("Get a link for later")}</Button>
            </div>
            {made && (
              <button type="button" onClick={() => void copy(meetLink(made)).then(setCopied)} className="flex w-full items-center gap-2 rounded-lg bg-brand/10 px-3 py-2.5 text-start text-sm">
                <span className="min-w-0 flex-1 truncate" dir="ltr">{meetLink(made)}</span>
                <I n={copied ? "check" : "copy"} className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <form onSubmit={join} className={cn(cardCls, "space-y-3 p-5")}>
          <h2 className="flex items-center gap-2 font-semibold"><I n="link" className="h-5 w-5 text-brand-600" />{t("Join with a link")}</h2>
          <Input value={typed} onChange={(e) => { setTyped(e.target.value); setBad(false); }} placeholder="abc-defg-hij" aria-label={t("Link or code of the meeting")} dir="ltr" autoCapitalize="none" autoCorrect="off" className="rtl:text-right" />
          {bad && <p className="text-xs text-danger">{t("This is not a link or a code of PSIPROD Meet.")}</p>}
          <Button type="submit" disabled={!typed.trim()}>{t("Join")}</Button>
        </form>
      </div>
      {!guest && (
        <section className={cn(cardCls, "overflow-hidden")}>
          <h2 className="border-b border-fg/[0.07] px-5 py-3.5 font-semibold">{t("Reports")}</h2>
          {!items ? <div className="grid place-items-center py-10">{!error && <Spinner />}</div> : !items.length ? (
            <p className="px-5 py-8 text-center text-sm text-fg/55">{t("The report of each meeting will be here, in points, ready to download.")}</p>
          ) : (
            <ul>
              {items.map((r) => (
                <li key={`${r.code}-${r.session}`} className="border-b border-fg/[0.05] last:border-0">
                  <button type="button" onClick={() => void navigate(`/meet/${r.code}/report?session=${r.session}`)} className="flex w-full items-center gap-4 px-5 py-3.5 text-start hover:bg-brand/5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-600"><MeetIcon n="notes" className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" dir="auto">{r.title || "PSIPROD Meet"}</span>
                      <span className="block truncate text-[13px] text-fg/55">{new Date(r.session).toLocaleDateString(LOCALES[lang], { weekday: "short", day: "numeric", month: "short" })}, {clockOf(r.session, lang)} · {r.people.map((p) => p.name).join(", ")}</span>
                    </span>
                    <I n="chevronRight" className="h-4 w-4 text-fg/40 rtl:-scale-x-100" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
