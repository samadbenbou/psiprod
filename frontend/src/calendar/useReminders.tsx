import { useEffect, useRef, useState } from "react";
import { I } from "../suite/icons";
import { IconButton } from "../suite/ui";
import { swipeAway } from "../lib/swipe-away";
import { useSuite } from "../suite/session";
import { leadText } from "./form";
import { useT } from "./strings";
import { DAY, MINUTE, hm, toWall } from "./time";
import type { CalItem, Me } from "./types";

const KEY = "psi_calendar_reminded";
type Due = { id: string; title: string; text: string };

/** Pop-up reminders while the calendar is open, and system notifications when they are allowed. Emails are sent by the server. */
export function useReminders(me: Me, version: number) {
  const t = useT();
  const { call } = useSuite();
  const events = useRef<CalItem[]>([]);
  const [shown, setShown] = useState<Due[]>([]);
  const tz = me.settings.timezone;

  useEffect(() => {
    let alive = true;
    const load = () => {
      const now = Date.now();
      call<{ items: CalItem[] }>(`calendar/events?from=${new Date(now - DAY).toISOString()}&to=${new Date(now + 8 * DAY).toISOString()}`)
        .then((r) => {
          if (alive) events.current = r.items.filter((e) => e.reminders.some((x) => x.method === "popup") && e.my_status !== "declined" && !e.done);
        })
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, 5 * MINUTE);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [call, version]);

  useEffect(() => {
    const check = () => {
      const now = Date.now();
      let last = now;
      try {
        // Shared by the tabs of this browser, so that a reminder appears once.
        last = Math.max(Number(localStorage.getItem(KEY)) || now, now - 30 * MINUTE);
        localStorage.setItem(KEY, String(now));
      } catch {}
      const due: Due[] = [];
      for (const e of events.current) {
        const start = e.all_day ? Date.parse(`${e.start}T08:00:00Z`) : Date.parse(e.start);
        for (const r of e.reminders) {
          const at = start - r.minutes * MINUTE;
          if (r.method === "popup" && at > last && at <= now) due.push({ id: `${e.key}:${r.minutes}`, title: e.title || t("Busy"), text: e.all_day ? t("All day") : `${hm(toWall(start, tz))} · ${leadText(r.minutes, t)}` });
        }
      }
      if (!due.length) return;
      setShown((x) => [...x, ...due.filter((d) => !x.some((y) => y.id === d.id))]);
      if ("Notification" in window && Notification.permission === "granted") for (const d of due) new Notification(d.title, { body: d.text, tag: d.id });
    };
    check();
    const id = window.setInterval(check, 20_000);
    return () => window.clearInterval(id);
  }, [t, tz]);

  if (!shown.length) return null;
  return (
    <div className="fixed bottom-4 end-4 z-[55] w-[min(20rem,calc(100vw-2rem))] space-y-2" role="alert">
      {shown.map((d) => (
        <div key={d.id} {...swipeAway(() => setShown((x) => x.filter((y) => y.id !== d.id)), { down: true })} className="flex items-start gap-3 rounded-2xl border border-fg/[0.14] bg-raised p-3 text-sm text-fg shadow-2xl">
          <I n="bell" className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{d.title}</p>
            <p className="text-fg/65">{d.text}</p>
          </div>
          <IconButton icon="x" label={t("Dismiss")} onClick={() => setShown((x) => x.filter((y) => y.id !== d.id))} />
        </div>
      ))}
    </div>
  );
}
