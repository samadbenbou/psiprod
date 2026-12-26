import { useEffect, useState } from "react";
import { Icon } from "../admin/icons";
import { tr } from "../admin/i18n";
import { PUSH_CHANGED, disablePush, enablePush, pushEnabled, pushSupport, testPush } from "../lib/push";

type State = "on" | "off" | "install" | "no";

const readState = async (): Promise<State> => {
  const support = await pushSupport();
  return support === "yes" ? ((await pushEnabled()) ? "on" : "off") : support;
};

function usePushState() {
  const [state, setState] = useState<State>();
  useEffect(() => {
    const read = () => void readState().then(setState, () => setState("no"));
    read();
    window.addEventListener(PUSH_CHANGED, read);
    return () => window.removeEventListener(PUSH_CHANGED, read);
  }, []);
  return [state, setState] as const;
}

const turnOnError = (e: unknown) =>
  tr(e instanceof Error && e.message === "denied" ? "Les notifications sont bloquées. Autorisez PSIPROD dans les réglages du téléphone, puis réessayez." : "Les notifications n'ont pas pu être modifiées. Vérifiez votre connexion et réessayez.");

const LATER_KEY = "psi_push_later";
const LATER_MS = 7 * 86_400_000;

/** On the first pages of the app while this phone receives nothing: the button that turns notifications on. "Later" hides it for a week. */
export function NotificationsPrompt() {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [later, setLater] = useState(() => Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < LATER_MS);
  if (later || (state !== "off" && state !== "install")) return null;

  const turnOn = async () => {
    setBusy(true);
    setError("");
    try {
      await enablePush();
      setState("on");
    } catch (e) {
      setError(turnOnError(e));
    } finally {
      setBusy(false);
    }
  };
  const hide = () => {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setLater(true);
  };
  return (
    <section className="rounded-2xl border border-fg/[0.07] bg-surface p-4">
      <div className="flex items-start gap-3">
        <Icon name="bell" className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{tr("Les notifications ne sont pas activées sur ce téléphone")}</h2>
          <p className="mt-1 text-[13px] text-fg/55">
            {tr(state === "install" ? "Sur iPhone, ajoutez d'abord cette page à l'écran d'accueil (Partager > Sur l'écran d'accueil), puis ouvrez PSIPROD depuis son icône." : "Activez-les pour voir les e-mails, devis, réservations et chats sur l'écran verrouillé, même quand l'application est fermée.")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {state === "off" && (
              <button type="button" disabled={busy} onClick={() => void turnOn()} className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60">
                {tr("Activer les notifications")}
              </button>
            )}
            <button type="button" onClick={hide} className="inline-flex h-10 items-center rounded-lg border border-fg/10 px-4 text-sm font-semibold">
              {tr("Plus tard")}
            </button>
          </div>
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

/** Turns the notifications of this phone on and off. In the settings of the app. */
export function NotificationsCard() {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tested, setTested] = useState(false);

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
      setError(turnOnError(e));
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
