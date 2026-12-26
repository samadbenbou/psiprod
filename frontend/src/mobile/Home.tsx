import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { AdminUser } from "../admin/context";
import { Icon } from "../admin/icons";
import { applyUiLang, tr } from "../admin/i18n";
import { passkeyCancelled, passkeyHere, passkeySignIn, passkeysSupported, type SignInTo } from "../admin/webauthn";
import { Card } from "../admin/ui";
import { Logo } from "../components/Logo";
import { phoneBarCls } from "../components/PhoneBar";
import { ApiError, api } from "../lib/api";
import { setMyAdmin } from "../lib/my-admin";
import { syncPush } from "../lib/push";
import { useSplash } from "../lib/splash";
import { cn } from "../lib/utils";
import "./ionic";
import { Onboarding, onboardingSeen } from "./Onboarding";

/** `null`: signed out. `"error"`: the server could not be reached. */
type Session = "in" | null | "error" | undefined;

const failed = (e: unknown): Session => (e instanceof ApiError && e.status === 401 ? null : "error");

/**
 * Where the mobile app opens. It goes on to Mail, or to the admin for those who have no mailbox on this phone;
 * only the introduction, the sign-in and a missing network are shown here.
 */
export default function Home() {
  const [admin, setAdmin] = useState<Session>();
  const [mail, setMail] = useState<Session>();
  const [intro, setIntro] = useState(() => !onboardingSeen());
  const navigate = useNavigate();

  const load = useCallback(
    () =>
      Promise.all([
        api<{ user: AdminUser; features?: string[] }>("auth/me").then(
          ({ user, features = [] }) => {
            setMyAdmin({ user, features });
            setAdmin("in");
          },
          (e) => {
            const state = failed(e);
            if (state === null) setMyAdmin(null);
            setAdmin(state);
          },
        ),
        api("mail/me").then(
          () => setMail("in"),
          (e) => setMail(failed(e)),
        ),
      ]),
    [],
  );

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("admin-mode");
    applyUiLang();
    document.title = "PSIPROD";
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", again);
    return () => {
      html.classList.remove("admin-mode");
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  // The admin only once it is known that no mailbox is signed in.
  const next = mail === "in" && admin !== undefined ? "/mail" : mail === null && admin === "in" ? "/admin" : null;
  useEffect(() => {
    if (next && !intro) void navigate(next, { replace: true });
  }, [next, intro, navigate]);
  // Going on, the next page takes the opening logo away.
  const ready = mail !== undefined && admin !== undefined && !next;
  useSplash(intro || ready);

  return (
    <div className="app-home app-bar-space flex flex-col bg-canvas text-fg">
      <header className={cn(phoneBarCls, "relative z-30 shrink-0")}>
        <Logo className="ms-1 h-8 w-auto" />
      </header>
      <ion-content class="flex-1">
        <ion-refresher slot="fixed" onionRefresh={(e) => void load().finally(() => e.detail.complete())}>
          <ion-refresher-content />
        </ion-refresher>
        {ready && (
          <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pb-24 pt-4">
            <h1 className="text-[32px] font-bold leading-10 tracking-tight">{tr("Bienvenue")}</h1>
            {(admin === "error" || mail === "error") && (
              <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-4 text-sm">
                {tr("Connexion impossible. Vérifiez votre réseau.")}
                <button type="button" onClick={() => void load()} className="shrink-0 font-semibold text-brand-600">
                  {tr("Réessayer")}
                </button>
              </div>
            )}
            {mail === null && <SignIn to="/mail" account="mail" onDone={load} icon="mail" title="Boîte mail et calendrier" text="Connectez-vous avec votre adresse @psiprod.com pour voir vos e-mails et vos rendez-vous." />}
            {admin === null && <SignIn to="/admin" account="admin" onDone={load} icon="dashboard" title="Administration" text="Connectez-vous à l'admin pour voir les ventes, les messages et les candidatures." />}
          </main>
        )}
      </ion-content>
      {intro && <Onboarding onDone={() => setIntro(false)} />}
    </div>
  );
}

function SignIn({ to, account, icon, title, text, onDone }: { to: string; account: SignInTo; icon: string; title: string; text: string; onDone: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const faceId = async () => {
    setBusy(true);
    setError("");
    try {
      await passkeySignIn(account);
      void syncPush().catch(() => {});
      await onDone();
    } catch (e) {
      if (passkeyCancelled(e) && passkeyHere(account)) return;
      setError(tr(passkeyCancelled(e) ? "Face ID ou l'empreinte n'a pas abouti. Si vous ne l'avez pas encore activé sur cet appareil, connectez-vous avec votre mot de passe puis activez-le." : "La connexion n'a pas abouti. Réessayez ou utilisez votre mot de passe."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-600">
          <Icon name={icon} />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">{tr(title)}</h2>
          <p className="mt-1 text-sm text-fg/55">{tr(text)}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {passkeysSupported() && (
              <button type="button" disabled={busy} onClick={() => void faceId()} className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 ${passkeyHere(account) ? "bg-brand text-white" : "order-1 border border-fg/10"}`}>
                <Icon name="faceid" className="h-5 w-5" /> {tr("Face ID ou empreinte")}
              </button>
            )}
            <Link to={to} className={`inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold ${passkeyHere(account) ? "border border-fg/10" : "bg-brand text-white"}`}>
              {tr("Se connecter")}
            </Link>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-[13px] text-brand-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
