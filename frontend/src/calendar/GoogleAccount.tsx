import { useEffect, useState } from "react";
import { I } from "../suite/icons";
import { useSuite } from "../suite/session";
import { Button, Notice, Spinner } from "../suite/ui";
import { Check, errorText } from "./form";
import { useT } from "./strings";
import type { Calendar, Me } from "./types";

type Listed = { id: string; name: string; primary: boolean; shown: boolean };

/** Connection of the team's Google account: Google Meet links and the Google calendars shown here (administrators). */
export function GoogleAccount({ me, onChange }: { me: Me; onChange: (p: { google?: Me["google"]; calendars?: Calendar[] }) => void }) {
  const t = useT();
  const { call } = useSuite();
  const { configured, connected, email, error } = me.google;
  const [list, setList] = useState<Listed[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [bad, setBad] = useState("");
  useEffect(() => {
    if (!connected || error) return;
    call<{ items: Listed[] }>("calendar/google/calendars").then((r) => setList(r.items), (e) => setBad(errorText(e, t)));
  }, [call, connected, error, t]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setBad("");
    try {
      await fn();
    } catch (e) {
      setBad(errorText(e, t));
    }
    setBusy(false);
  };
  const connect = () => run(async () => window.location.assign((await call<{ url: string }>("calendar/google/connect", { method: "POST" })).url));
  const show = (id: string, on: boolean) =>
    run(async () => {
      const next = list!.map((c) => (c.id === id ? { ...c, shown: on } : c));
      const r = await call<{ calendars: Calendar[] }>("calendar/google/calendars", { method: "PUT", json: { ids: next.filter((c) => c.shown).map((c) => c.id) } });
      setList(next);
      onChange({ calendars: r.calendars });
    });
  const disconnect = () =>
    run(async () => {
      const r = await call<{ calendars: Calendar[] }>("calendar/google", { method: "DELETE" });
      onChange({ calendars: r.calendars, google: { configured, connected: false } });
      setRemoving(false);
    });

  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{t("PSIPROD Google account")}</h3>
      <p className="text-sm text-fg/70">{t("Google Meet links are created from this account when you ask for one, and its Google Calendar is shown here.")}</p>
      {bad && <Notice>{bad}</Notice>}
      {!configured ? (
        <Notice tone="info">{t("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel first. The steps are in docs/VERCEL-SETUP.md.")}</Notice>
      ) : !connected ? (
        <Button variant="primary" disabled={busy} onClick={() => void connect()}>
          <I n="link" className="h-4 w-4" />
          {t("Connect Google")}
        </Button>
      ) : (
        <>
          {error && <Notice>{t("Google no longer accepts this connection. Connect the account again.")}</Notice>}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-fg/[0.07] py-2 pe-2 ps-3">
            <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="ltr">{email}</span>
            {error && (
              <Button variant="primary" disabled={busy} onClick={() => void connect()}>
                {t("Connect again")}
              </Button>
            )}
            <Button variant="danger" disabled={busy} onClick={() => (removing ? void disconnect() : setRemoving(true))}>
              {removing ? t("Yes, disconnect") : t("Disconnect")}
            </Button>
          </div>
          {!error && !bad && !list && <Spinner />}
          {list && (
            <fieldset disabled={busy} className="space-y-1">
              <legend className="mb-1 text-[13px] font-medium text-fg/75">{t("Google calendars shown here")}</legend>
              {list.map((c) => (
                <Check key={c.id} checked={c.shown} disabled={busy} onChange={(on) => void show(c.id, on)}>
                  {c.name || c.id}
                </Check>
              ))}
              <p className="text-xs text-fg/60">{t("Only you see them until you share them from the calendar's options. They are changed in Google Calendar.")}</p>
            </fieldset>
          )}
        </>
      )}
    </section>
  );
}
