import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../admin/icons";
import { tr } from "../admin/i18n";
import { LogoMark } from "../components/Logo";
import { onboardingSeen } from "./Onboarding";
import { installUpdate, onOpenUpdate, useUpdate } from "./update";

const LATER = "psi_update_later";
const DAY = 24 * 3600_000;

/** "Later" hides the popup for a day, or until a newer version. The home page keeps its notice. */
function postponed(version: string) {
  try {
    const [v, at] = (localStorage.getItem(LATER) ?? "").split(" ");
    return v === version && Date.now() - Number(at) < DAY;
  } catch {
    return false;
  }
}

const ERRORS: Record<string, string> = {
  permission: "Autorisez PSIPROD à installer des applications dans l'écran qui s'est ouvert, puis réessayez.",
  cancelled: "Mise à jour annulée. Vous pouvez la reprendre quand vous voulez.",
  download: "Le téléchargement n'a pas abouti. Vérifiez votre connexion et réessayez.",
};

/** New version of the installed app: downloaded and installed without leaving it. */
export function UpdatePopup() {
  const update = useUpdate();
  const [open, setOpen] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (update && onboardingSeen() && !postponed(update.version)) setOpen(true);
  }, [update]);
  useEffect(() => onOpenUpdate(() => setOpen(true)), []);

  if (!update || !open) return null;
  const busy = percent !== null;

  const later = () => {
    try {
      localStorage.setItem(LATER, `${update.version} ${Date.now()}`);
    } catch {}
    setError("");
    setOpen(false);
  };
  const start = async () => {
    setError("");
    setPercent(0);
    try {
      await installUpdate(update, setPercent);
      setOpen(false);
    } catch (e) {
      setError(tr(ERRORS[e instanceof Error ? e.message : ""] ?? "L'installation n'a pas fonctionné. Réessayez."));
    } finally {
      setPercent(null);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-title"
      onKeyDown={(e) => e.key === "Escape" && !busy && later()}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-3 text-fg sm:items-center"
    >
      <div className="w-full max-w-sm rounded-3xl bg-surface p-6 text-center shadow-2xl">
        <span className="relative mx-auto grid h-18 w-18 place-items-center rounded-[20px] bg-[#0b0b0c]">
          <LogoMark className="h-12 w-12" />
          <span className="absolute -bottom-2 -end-2 grid h-8 w-8 place-items-center rounded-full border-[3px] border-surface bg-brand text-white">
            <Icon name="download" className="h-3.5 w-3.5" />
          </span>
        </span>
        <h2 id="update-title" className="mt-5 text-xl font-bold tracking-tight">
          {tr("Nouvelle version {v} disponible", { v: update.version })}
        </h2>
        {busy ? (
          <div role="status" className="mt-5">
            <div className="h-2 overflow-hidden rounded-full bg-fg/10">
              <div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-3 text-sm text-fg/65">
              {percent < 100 ? tr("Téléchargement… {n} %", { n: percent }) : tr("Installation… L'application va se fermer : rouvrez-la ensuite.")}
            </p>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-fg/65">
              {tr(update.platform === "ios" ? "TestFlight va s'ouvrir : touchez Mettre à jour à côté de PSIPROD. Vous restez connecté." : update.inApp ? "Elle s'installe depuis l'application. Vous restez connecté." : "Une dernière fois, la page de téléchargement va s'ouvrir. Ensuite, les mises à jour s'installeront depuis l'application.")}
            </p>
            {error && (
              <p role="alert" className="mt-3 text-sm text-brand-600">
                {error}
              </p>
            )}
            <button type="button" autoFocus onClick={() => void start()} className="mt-6 h-12 w-full rounded-xl bg-brand font-semibold text-white active:bg-brand-600">
              {tr(error ? "Réessayer" : "Mettre à jour")}
            </button>
            <button type="button" onClick={later} className="mt-1 h-11 w-full rounded-xl text-sm font-semibold text-fg/60">
              {tr("Plus tard")}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
