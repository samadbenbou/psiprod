import { useEffect, useState } from "react";
import { Icon } from "../admin/icons";
import { tr } from "../admin/i18n";
import { disablePush, enablePush, pushEnabled, pushSupport, testPush } from "../lib/push";

type State = "on" | "off" | "install" | "no";

/** Turns the notifications of this phone on and off. In the settings of the app. */
export function NotificationsCard() {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tested, setTested] = useState(false);

  useEffect(() => {
    void (async () => {
      const support = await pushSupport();
      setState(support === "yes" ? ((await pushEnabled()) ? "on" : "off") : support);
    })().catch(() => setState("no"));
  }, []);

  const test = async () => {
    setBusy(true);
    setError("");
    setTested(false);
    const sent = await testPush().catch(() => false);
    setTested(sent);
    if (!sent) setError(tr("Le test n'a pas pu être envoyé. Désactivez puis réactivez les notifications, et réessayez."));
    setBusy(false);
  };

  const change = async (next: "on" | "off") => {
    setBusy(true);
    setTested(false);
    setError("");
    try {
      await (next === "on" ? enablePush() : disablePush());
      setState(next);
    } catch (e) {
      const denied = e instanceof Error && e.message === "denied";
      setError(tr(denied ? "Les notifications sont bloquées. Autorisez PSIPROD dans les réglages du téléphone, puis réessayez." : "Les notifications n'ont pas pu être modifiées. Vérifiez votre connexion et réessayez."));
    } finally {
      setBusy(false);
    }
  };

  if (!state) return null;
  const on = state === "on";
  return (
    <section className="rounded-2xl border border-fg/[0.07] bg-surface p-4">
      <div className="flex items-start gap-3">
        <Icon name="bell" className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{tr(on ? "Notifications activées sur ce téléphone" : "Notifications")}</h2>
          <p className="mt-1 text-[13px] text-fg/55">
            {tr(state === "no" ? "Cet appareil ne peut pas recevoir de notifications." : state === "install" ? "Sur iPhone, ajoutez d'abord cette page à l'écran d'accueil (Partager > Sur l'écran d'accueil), puis ouvrez PSIPROD depuis son icône." : "Demandes de devis, réservations, live chat, messages du site, candidatures, nouveaux e-mails et calendrier.")}
          </p>
          {on && (
            <button type="button" disabled={busy} onClick={() => void test()} className="me-2 mt-3 inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60">
              {tr("Envoyer un test")}
            </button>
          )}
          {(state === "on" || state === "off") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void change(on ? "off" : "on")}
              className={`mt-3 inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold disabled:opacity-60 ${on ? "border border-fg/10" : "bg-brand text-white"}`}
            >
              {tr(on ? "Désactiver" : "Activer les notifications")}
            </button>
          )}
          {tested && (
            <p role="status" className="mt-3 text-[13px] text-fg/70">
              {tr("Test envoyé. Il doit apparaître dans quelques secondes. Sinon, autorisez PSIPROD dans les réglages de notifications du téléphone.")}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-[13px] text-brand-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
