import { useEffect, useState } from "react";
import { Icon } from "../admin/icons";
import { tr } from "../admin/i18n";
import { addPasskey, passkeyCancelled, passkeyHere, passkeysNeedUpdate, passkeysSupported, platformAuthenticator, type SignInTo } from "../admin/webauthn";
import { DOWNLOAD_PAGE } from "./release";
import { openUpdate, useUpdate } from "./update";

const NAMES: Record<SignInTo, string> = { mail: "Mail et calendrier", admin: "Administration" };

/** Turns on Face ID / fingerprint for the accounts signed in on this phone, or says why it cannot be used yet. Hidden once done. */
export function FaceIdCard({ accounts }: { accounts: SignInTo[] }) {
  const [sensor, setSensor] = useState<boolean | null>(null);
  const update = useUpdate();
  const [, setDone] = useState(0);
  const [busy, setBusy] = useState<SignInTo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => void platformAuthenticator().then(setSensor), []);

  const turnOn = async (to: SignInTo) => {
    setBusy(to);
    setError("");
    try {
      await addPasskey(to);
      setDone((n) => n + 1);
    } catch (e) {
      setError(tr(passkeyCancelled(e) ? "Activation annulée. Vérifiez que le verrouillage de l'écran est activé sur ce téléphone, puis réessayez." : "L'activation n'a pas fonctionné. Vérifiez votre connexion et réessayez."));
    } finally {
      setBusy(null);
    }
  };

  const outdated = passkeysNeedUpdate();
  if ((!outdated && sensor === null) || (accounts.length > 0 && accounts.every(passkeyHere))) return null;
  const text = outdated
    ? "Mettez à jour l'application PSIPROD pour utiliser Face ID ou l'empreinte."
    : !passkeysSupported()
      ? "Ce navigateur ne permet pas Face ID ou l'empreinte. Ouvrez PSIPROD dans Safari ou Chrome."
      : !sensor
        ? "Activez d'abord Face ID, l'empreinte ou un code dans les réglages de ce téléphone, puis rouvrez l'application."
        : accounts.length === 0
          ? "Connectez-vous une fois avec votre mot de passe, puis activez-le ici."
          : "La prochaine fois, connectez-vous sans mot de passe.";
  return (
    <section className="rounded-2xl border border-fg/[0.07] bg-surface p-4">
      <div className="flex items-start gap-3">
        <Icon name="faceid" className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{tr("Face ID ou empreinte")}</h2>
          <p className="mt-1 text-[13px] text-fg/55">{tr(text)}</p>
          {outdated && (
            <button type="button" onClick={() => (update ? openUpdate() : window.open(DOWNLOAD_PAGE, "_blank"))} className="mt-3 h-9 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white">
              {tr("Mettre à jour")}
            </button>
          )}
          {!outdated && sensor && accounts.length > 0 && (
            <ul className="mt-2 divide-y divide-fg/[0.06]">
              {accounts.map((to) => (
                <li key={to} className="flex min-h-12 items-center justify-between gap-3 text-sm">
                  {tr(NAMES[to])}
                  {passkeyHere(to) ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-fg/55">
                      <Icon name="check" className="h-4 w-4" /> {tr("Activé")}
                    </span>
                  ) : (
                    <button type="button" disabled={!!busy} onClick={() => void turnOn(to)} className="h-9 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-60">
                      {tr("Activer")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-brand-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
