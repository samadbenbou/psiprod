import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { AdminUser } from "../admin/context";
import { applyUiLang, tr } from "../admin/i18n";
import { Button, Field, Input, PasswordInput, errorMessage } from "../admin/ui";
import { passkeyCancelled, passkeyHere, passkeySignIn, passkeysNeedUpdate, passkeysSupported } from "../admin/webauthn";
import { Logo } from "../components/Logo";
import { phoneBarCls } from "../components/PhoneBar";
import { ApiError, api, takeCode, type Account } from "../lib/api";
import { setMyAdmin } from "../lib/my-admin";
import { syncPush } from "../lib/push";
import { openOnly, pairAccounts, sendCode, signIn, type Step } from "../lib/sign-in";
import { useSplash } from "../lib/splash";
import { cn } from "../lib/utils";
import "./ionic";
import { Onboarding, onboardingSeen } from "./Onboarding";
import { openUpdate } from "./update";

/** `null`: signed out. `"error"`: the server could not be reached. */
type Session = "in" | null | "error" | undefined;

const failed = (e: unknown): Session => (e instanceof ApiError && e.status === 401 ? null : "error");

/** The person has no such account, or does not want it on this device: not asked again at each opening. */
const SKIPPED = (a: Account) => `psi_without_${a}`;
const skipped = (a: Account) => {
  try {
    return localStorage.getItem(SKIPPED(a)) !== null;
  } catch {
    return false;
  }
};

/**
 * Where the app opens, and the only place where it signs in (lib/sign-in.ts, appSignIn). It goes on to Mail, or to the page
 * that was asked; only the introduction, the sign-in and a missing network are shown here.
 */
export default function Home() {
  const [admin, setAdmin] = useState<Session>();
  const [mail, setMail] = useState<Session>();
  const [intro, setIntro] = useState(() => !onboardingSeen());
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [params] = useSearchParams();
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
      ]).then(() => {
        for (const to of ["admin", "mail"] as const) {
          const token = takeCode(to);
          if (token) setTicket({ to, of: to, token });
        }
      }),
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

  // Only one of the two accounts is open: the other one is asked for, once.
  const missing: Account | null = mail === "in" && admin === null ? "admin" : admin === "in" && mail === null ? "mail" : null;
  const asking = missing && !leaving && (params.get("connect") === missing || !skipped(missing)) ? missing : null;
  const to = params.get("to");
  const next = mail === "in" && admin === "in" ? (to?.startsWith("/") ? to : "/mail") : missing && !asking ? (missing === "admin" ? "/mail" : "/admin") : mail === "in" && admin === "error" ? "/mail" : null;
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
          <main className="mx-auto flex max-w-md flex-col gap-5 px-5 pb-24 pt-6">
            {(admin === "error" || mail === "error") && (
              <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-4 text-sm">
                {tr("Connexion impossible. Vérifiez votre réseau.")}
                <button type="button" onClick={() => void load()} className="shrink-0 font-semibold text-brand-600">
                  {tr("Réessayer")}
                </button>
              </div>
            )}
            {mail === null && admin === null && <SignIn onDone={load} />}
            {asking && (
              <Connect
                key={asking + (ticket?.token ?? "")}
                to={asking}
                ticket={ticket?.to === asking ? ticket : null}
                onDone={load}
                onSkip={() => {
                  try {
                    localStorage.setItem(SKIPPED(asking), "1");
                  } catch {}
                  setLeaving(true);
                }}
              />
            )}
          </main>
        )}
      </ion-content>
      {intro && <Onboarding onDone={() => setIntro(false)} />}
    </div>
  );
}

type Ticket = { to: Account; of: Account; token: string };

/** One sign-in for Mail, the chat, the calendar, the tasks and the admin. */
function SignIn({ onDone }: { onDone: () => Promise<unknown> }) {
  // The account whose Face ID was already used on this phone.
  const account: Account = passkeyHere("admin") && !passkeyHere("mail") ? "admin" : "mail";
  return (
    <AccountForm
      title={tr("Connexion")}
      text={tr("Une seule connexion ouvre Mail, le chat, le calendrier, les tâches et l'administration.")}
      submit={(email, password) => signIn(account, email, password, true)}
      faceId={account}
      onDone={onDone}
    />
  );
}

/** Asked once: the password of the other account, then this device opens both together. */
function Connect({ to, ticket, onDone, onSkip }: { to: Account; ticket: Ticket | null; onDone: () => Promise<unknown>; onSkip: () => void }) {
  const admin = to === "admin";
  return (
    <AccountForm
      title={tr(admin ? "Ajoutez l'administration" : "Ajoutez votre boîte mail")}
      text={tr(admin ? "Tapez une seule fois l'adresse et le mot de passe de l'admin. Ensuite, une seule connexion ouvrira tout sur cet appareil." : "Tapez une seule fois l'adresse et le mot de passe de la boîte mail. Ensuite, une seule connexion ouvrira tout sur cet appareil.")}
      ticket={ticket}
      submit={(email, password) => openOnly(to, email, password)}
      onDone={async () => {
        await pairAccounts();
        await onDone();
      }}
      forgot={admin}
    >
      <button type="button" onClick={onSkip} className="h-11 w-full text-sm font-semibold text-fg/65">
        {tr(admin ? "Continuer sans l'administration" : "Continuer sans boîte mail")}
      </button>
    </AccountForm>
  );
}

function AccountForm({ title, text, submit, onDone, ticket: first = null, faceId, forgot, children }: { title: string; text: string; submit: (email: string, password: string) => Promise<Step<Account>>; onDone: () => Promise<unknown>; ticket?: Ticket | null; faceId?: Account; forgot?: boolean; children?: ReactNode }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ticket, setTicket] = useState(first);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const attempt = async (run: () => Promise<Step<Account> | void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const step = await run();
      if (step && "code" in step) {
        setTicket({ to: step.of, of: step.of, token: step.code });
        setCode("");
        return;
      }
      void syncPush().catch(() => {});
      await onDone();
    } catch (e) {
      if (passkeyCancelled(e)) {
        setError(tr("Face ID ou l'empreinte n'a pas abouti. Si vous ne l'avez pas encore activé sur cet appareil, connectez-vous avec votre mot de passe puis activez-le."));
        return;
      }
      if (e instanceof ApiError && /_expired$/.test(String(e.data.error))) setTicket(null);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    void attempt(() => (ticket ? sendCode(ticket.to, ticket.of, ticket.token, code.trim()) : submit(email.trim(), password)));
  };
  const face = () => {
    if (passkeysNeedUpdate()) {
      setError(tr("Mettez à jour l'application PSIPROD pour utiliser Face ID ou l'empreinte."));
      openUpdate();
      return;
    }
    void attempt(async () => void (await passkeySignIn(faceId!)));
  };

  return (
    <form onSubmit={send} className="space-y-4">
      <div>
        <h1 className="text-[32px] font-bold leading-10 tracking-tight">{ticket ? tr("Vérification en deux étapes") : title}</h1>
        <p className="mt-2 text-[15px] text-fg/65">{ticket ? tr("Saisissez le code à 6 chiffres de votre application d'authentification, ou un code de secours.") : text}</p>
      </div>
      {ticket ? (
        <Input key="code" aria-label={tr("Code")} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} autoFocus dir="ltr" className="h-12 text-center text-lg tabular-nums" />
      ) : (
        <>
          <Field label={tr("E-mail")} htmlFor="app-email">
            <Input id="app-email" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" className="h-12" />
          </Field>
          <Field label={tr("Mot de passe")} htmlFor="app-password">
            <PasswordInput id="app-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" />
          </Field>
        </>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-brand/10 px-3 py-2.5 text-sm text-brand-600">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" loading={busy} disabled={ticket ? !code.trim() : !email.trim() || !password} className="h-12 w-full">
        {tr(ticket ? "Vérifier" : "Se connecter")}
      </Button>
      {ticket && (
        <button type="button" onClick={() => (setTicket(null), setError(""))} className="h-11 w-full text-sm font-semibold text-fg/65">
          {tr("Retour")}
        </button>
      )}
      {!ticket && faceId && (passkeysSupported() || passkeysNeedUpdate()) && (
        <Button type="button" icon="faceid" disabled={busy} onClick={face} className="h-12 w-full">
          {tr("Face ID ou empreinte")}
        </Button>
      )}
      {!ticket && (forgot || faceId) && (
        <Link to="/admin?forgot=1" className="grid h-11 place-items-center text-sm font-semibold text-brand-600">
          {tr("Mot de passe de l'admin oublié ?")}
        </Link>
      )}
      {children}
    </form>
  );
}
