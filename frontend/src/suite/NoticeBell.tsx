import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { setNotices } from "../lib/badges";
import { cn } from "../lib/utils";
import { swipeAway } from "../lib/swipe-away";
import { enablePush, pushEnabled, pushSupported } from "../lib/push";
import { I } from "./icons";
import { LOCALES, useLang } from "./lang";
import { useSuite } from "./session";
import { useSuiteT } from "./strings";
import { Button, IconButton, useDismiss } from "./ui";

type Notice = { id: number; kind: string; change: "added" | "changed" | "done"; label: string; title: string; note?: string; by: string; when: string; age: number; unseen: boolean; url: string };
type Feed = { items: Notice[]; unseen: number };

const EVERY = 60_000;
const POPUPS = 3;
/** Pop-ups close by themselves: on a phone they cover the main button. The bell keeps the count. */
const POPUP_TIME = 12_000;

/** Kept while the bar is drawn again (Mail to Calendar, loading to ready), so that the count and the pop-ups stay. */
let kept: { user: number; feed: Feed; popups: Notice[] } | null = null;

/** Notices not shown yet as a pop-up in this browser. Shared by its tabs, so that each one appears once. */
function claim(user: number, items: Notice[]) {
  const key = `psi_suite_notice_${user}`;
  try {
    const last = Number(localStorage.getItem(key)) || 0;
    if (items[0] && items[0].id > last) localStorage.setItem(key, String(items[0].id));
    return items.filter((n) => n.unseen && n.id > last).slice(0, POPUPS);
  } catch {
    return [];
  }
}

function ago(seconds: number, locale: string, now: string) {
  if (seconds < 60) return now;
  const f = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (seconds < 3600) return f.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86400) return f.format(-Math.floor(seconds / 3600), "hour");
  return f.format(-Math.floor(seconds / 86400), "day");
}

/** Bell of the top bar: what colleagues and clients added to the calendar or changed, in Mail and in Calendar. */
export function NoticeBell() {
  const t = useSuiteT();
  const lang = useLang();
  const { user, call, toast } = useSuite();
  const navigate = useNavigate();
  const [feed, setFeed] = useState<Feed>(() => (kept?.user === user.id ? kept.feed : { items: [], unseen: 0 }));
  const [popups, setPopups] = useState<Notice[]>(() => (kept?.user === user.id ? kept.popups : []));
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const opened = useRef(false);
  opened.current = open;

  useEffect(() => {
    kept = { user: user.id, feed, popups };
  }, [user.id, feed, popups]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      // The open list stays as it is while it is being read.
      if (document.visibilityState !== "visible" || opened.current) return;
      call<Feed>("calendar/notices")
        .then((r) => {
          if (!alive || opened.current) return;
          setFeed(r);
          setNotices(r.items);
          const fresh = claim(user.id, r.items);
          if (!fresh.length) return;
          const show = (x: Notice[]) => [...fresh, ...x.filter((n) => !fresh.some((f) => f.id === n.id))].slice(0, POPUPS);
          // Kept at once: this bar may be replaced before it is drawn again, and a claimed notice is not offered twice.
          kept = { user: user.id, feed: r, popups: show(kept?.user === user.id ? kept.popups : []) };
          setPopups(show);
        })
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, EVERY);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [call, user.id, lang]);

  useEffect(() => {
    if (!popups.length) return;
    const id = window.setTimeout(() => setPopups([]), POPUP_TIME);
    return () => window.clearTimeout(id);
  }, [popups]);

  const seen = (id: number) => void call("calendar/notices/seen", { method: "POST", json: { id } }).catch(() => {});

  const toggle = () => {
    setOpen(!open);
    if (open) return;
    setPopups([]);
    if (pushSupported() && Notification.permission !== "denied") pushEnabled().then((on) => setOffer(!on), () => {});
    if (!feed.unseen) return;
    setFeed({ ...feed, unseen: 0 });
    setNotices(feed.items.map((n) => ({ ...n, unseen: false })));
    seen(feed.items[0].id);
  };

  const turnOn = () =>
    enablePush().then(
      () => (setOffer(false), toast(t("Notifications are on for this browser."))),
      () => toast(t("Notifications could not be turned on. Check the settings of this browser."), "err"),
    );

  const go = (n: Notice) => {
    setOpen(false);
    setPopups((x) => x.filter((y) => y.id !== n.id));
    // Opened from its pop-up: this one and the older ones are read.
    if (!open && n.unseen) {
      const items = feed.items.map((x) => (x.id <= n.id ? { ...x, unseen: false } : x));
      setFeed({ items, unseen: items.filter((x) => x.unseen).length });
      seen(n.id);
    }
    void navigate(n.url);
  };

  const line = (n: Notice) => (
    <>
      <span className="block text-xs font-semibold text-brand-600">{n.label}</span>
      <span className="block truncate text-sm font-medium text-fg">{n.title}</span>
      {n.note && <span className="block text-xs font-medium text-fg/80">{n.note}</span>}
      <span className="block text-xs text-fg/65">{n.when}</span>
      <span className="block text-xs text-fg/55">
        {n.by && `${t(n.change === "done" ? "Done by {name}" : n.change === "changed" ? "Changed by {name}" : "Added by {name}", { name: n.by })} · `}
        {ago(n.age, LOCALES[lang], t("just now"))}
      </span>
    </>
  );

  return (
    <div ref={ref} className="relative">
      <IconButton icon="bell" label={t("Notifications")} aria-expanded={open} onClick={toggle} className={cn("h-10 w-10 lg:rounded-xl lg:border lg:border-fg/10 lg:bg-surface", open && "text-fg")} />
      {feed.unseen > 0 && <span className="pointer-events-none absolute end-0 top-0 grid lg:-end-0.5 lg:-top-0.5 h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-bold tabular-nums text-white">{feed.unseen}</span>}
      {open && (
        <div className="pop-in fixed inset-x-3 top-16 z-50 flex max-h-[min(32rem,calc(100dvh-5rem))] flex-col rounded-xl border border-fg/10 bg-surface p-1.5 shadow-xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-96">
          <p className="px-3 pb-1.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg/50">{t("Notifications")}</p>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {feed.items.map((n) => (
              <button key={n.id} type="button" onClick={() => go(n)} className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start hover:bg-fg/[0.05]">
                <I n="calendar" className="mt-0.5 h-[18px] w-[18px] text-fg/60" />
                <span className="min-w-0 flex-1">{line(n)}</span>
                {n.unseen && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" />}
              </button>
            ))}
            {!feed.items.length && <p className="px-3 py-6 text-center text-sm text-fg/60">{t("What your colleagues add to the calendar or change appears here.")}</p>}
          </div>
          {offer && (
            <div className="border-t border-fg/[0.06] p-2">
              <Button onClick={() => void turnOn()} className="w-full">
                {t("Also notify me when the app is closed")}
              </Button>
            </div>
          )}
        </div>
      )}
      {popups.length > 0 && !open && (
        <div className="fixed end-4 top-[4.5rem] z-[55] w-[min(22rem,calc(100vw-2rem))] space-y-2" role="status">
          {popups.map((n) => (
            <div key={n.id} {...swipeAway(() => setPopups((x) => x.filter((y) => y.id !== n.id)))} className="flex items-start gap-2 rounded-2xl border border-fg/[0.14] bg-raised p-3 shadow-2xl">
              <button type="button" onClick={() => go(n)} className="flex min-w-0 flex-1 items-start gap-3 text-start">
                <I n="bell" className="mt-0.5 h-5 w-5 text-brand-600" />
                <span className="min-w-0 flex-1">{line(n)}</span>
              </button>
              <IconButton icon="x" label={t("Dismiss")} onClick={() => setPopups((x) => x.filter((y) => y.id !== n.id))} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
