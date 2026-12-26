import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../lib/api";
import { useRefresh } from "../lib/refresh";
import { cn } from "../lib/utils";
import { I } from "../suite/icons";
import { LOCALES, useLang } from "../suite/lang";
import { useSuite } from "../suite/session";
import { Avatar, Button, Modal, Notice, Spinner, cardCls } from "../suite/ui";
import { errorText } from "./errors";
import { utcDate } from "./format";
import { useT } from "./strings";

type Subscription = {
  address: string;
  name: string;
  messages: number;
  last_at: string;
  category: string;
  /** How to leave: one click, an e-mail, a page of the sender, or nothing announced. */
  how: "click" | "mail" | "link" | "";
  url: string;
  unsubscribed_at: string | null;
  blocked: boolean;
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

/** Every newsletter and platform that writes to this mailbox, with a way to stop it. */
export function SubscriptionsPage({ query, onChanged }: { query: string; onChanged: () => void }) {
  const t = useT();
  const locale = LOCALES[useLang()];
  const { call, toast } = useSuite();
  const [items, setItems] = useState<Subscription[] | null>(null);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState<Subscription | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(
    () =>
      call<{ items: Subscription[] }>("mail/subscriptions").then(
        (r) => (setItems(r.items), setError("")),
        (e) => setError(errorText(e, t)),
      ),
    [call, t],
  );
  useEffect(() => void load(), [load]);
  useRefresh(load);

  const act = async (s: Subscription, action: "unsubscribe" | "block" | "unblock") => {
    setBusy(s.address);
    try {
      const r = await call<{ items: Subscription[]; open?: string }>("mail/subscriptions", { method: "POST", json: { address: s.address, action } });
      setItems(r.items);
      // The sender refused the automatic request: its own page is the only way left.
      if (r.open) return setLeaving({ ...s, how: "link", url: r.open });
      setLeaving(null);
      toast(t(action === "unsubscribe" ? "Unsubscribe request sent. The sender may take a few days." : action === "block" ? "Blocked. The next messages go to spam." : "Unblocked"));
      onChanged();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast(errorText(e, t), "err");
    } finally {
      setBusy("");
    }
  };

  if (error) return <div className="mx-4 lg:mx-10"><Notice>{error}</Notice><Button className="mt-3" onClick={() => void load()}>{t("Try again")}</Button></div>;
  if (!items) return <div className="flex justify-center py-14"><Spinner /></div>;
  const q = query.trim().toLowerCase();
  const list = items.filter((s) => !q || `${s.name} ${s.address}`.toLowerCase().includes(q));
  const day = (d: string) => utcDate(d).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="under-tabs under-tabs-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-24 lg:px-10">
      <p className="mb-4 max-w-2xl text-sm text-fg/65">{t("Newsletters and platforms that write to this address. Unsubscribe, or block a sender to send its next messages to spam.")}</p>
      {list.length === 0 && <p className="rounded-2xl border border-dashed border-fg/[0.15] p-8 text-center text-sm text-fg/65">{t(q ? "No subscriptions match" : "No subscriptions yet. They appear here when a newsletter or a platform writes to you.")}</p>}
      <ul className={cn(list.length > 0 && cardCls)}>
        {list.map((s) => (
          <li key={s.address} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-fg/[0.05] px-4 py-3 last:border-0 md:px-5">
            <Avatar email={s.address} className="h-9 w-9 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold"><bdi>{s.name || s.address}</bdi></p>
              <p className="truncate text-xs text-fg/60"><bdi dir="ltr">{s.address}</bdi></p>
              <p className="mt-0.5 text-xs text-fg/60">
                {s.messages === 1 ? t("1 message") : t("{n} messages", { n: s.messages })} · {day(s.last_at)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1 max-sm:w-full max-sm:ps-12">
              {s.unsubscribed_at ? (
                <span className="inline-flex items-center gap-1.5 px-2 text-[13px] text-emerald-700 dark:text-emerald-400"><I n="check" className="h-4 w-4" />{t("Requested on {date}", { date: day(s.unsubscribed_at) })}</span>
              ) : (
                s.how && <Button className="h-9 px-3 text-[13px]" disabled={!!busy} onClick={() => setLeaving(s)}>{t("Unsubscribe")}</Button>
              )}
              <Button variant="ghost" className="h-9 px-3 text-[13px]" disabled={!!busy} onClick={() => void act(s, s.blocked ? "unblock" : "block")}>
                {busy === s.address && !leaving ? <Spinner /> : t(s.blocked ? "Unblock" : "Block")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {leaving && (
        <Modal
          center
          title={t("Unsubscribe from {name}?", { name: leaving.name || leaving.address })}
          onClose={() => setLeaving(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setLeaving(null)}>{t("Cancel")}</Button>
              {leaving.how === "link" ? (
                <a href={leaving.url} target="_blank" rel="noopener noreferrer" onClick={() => setLeaving(null)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">{t("Open the page")}</a>
              ) : (
                <Button variant="primary" disabled={!!busy} onClick={() => void act(leaving, "unsubscribe")}>{busy ? <Spinner /> : t("Unsubscribe")}</Button>
              )}
            </>
          }
        >
          <p className="text-sm">
            {leaving.how === "link"
              ? t("This sender only accepts it on its own page. Finish there. The page opens on:")
              : t(leaving.how === "mail" ? "An unsubscribe e-mail is sent to the sender from your address." : "The request is sent to the sender now.")}
          </p>
          {leaving.how === "link" && <p className="mt-2 break-all text-sm font-semibold"><bdi dir="ltr">{hostOf(leaving.url)}</bdi></p>}
        </Modal>
      )}
    </div>
  );
}
