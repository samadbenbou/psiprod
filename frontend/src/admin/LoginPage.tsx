import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { Logo, LogoMark } from "../components/Logo";
import { api, takeCode, type Account } from "../lib/api";
import { inApp } from "../lib/app-mode";
import { pairAccounts, sendCode, signIn, type Step } from "../lib/sign-in";
import type { AdminUser } from "./context";
import { Avatar, CodeInput, PasswordStrength, readLastAccount, writeLastAccount, type LastAccount } from "./security-ui";
import { Button, Field, Icon, Input, PasswordInput, Spinner, errorMessage } from "./ui";
import { openUpdate } from "../mobile/update";
import { passkeyCancelled, passkeySignIn, passkeysNeedUpdate, passkeysSupported } from "./webauthn";
import { tr } from "./i18n";
import { LangSwitch } from "./LangSwitch";

type Options = { forgot: boolean; mail: boolean; passkeys: boolean; remember: boolean };
type Mode = "signin" | "mailbox" | "mfa" | "forgot" | "forgot-sent" | "reset" | "reset-done" | "reset-invalid";
type LoginResult = { user?: AdminUser; features?: string[] };

const ease = [0.16, 1, 0.3, 1] as const;

function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "info" | "success" }) {
  const cls = tone === "error" ? "bg-brand/10 text-brand-600" : tone === "success" ? "bg-emerald-500/10 text-emerald-700" : "bg-fg/[0.05] text-fg/70";
  return (
    <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className={`mt-4 rounded-lg px-3 py-2.5 text-sm ${cls}`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </motion.p>
  );
}

function Heading({ title, text }: { title: string; text?: ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {text && <p className="mt-1.5 text-sm text-fg/55">{text}</p>}
    </>
  );
}

/** Admin sign-in: password (+ two-step code), Face ID / passkeys, forgot & reset password. */
export function LoginPage({ onLogin }: { onLogin: (u: AdminUser, features: string[]) => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const resetToken = /^\/admin\/reset-password\/?$/.test(location.pathname) ? new URLSearchParams(location.search).get("token") || "" : "";

  const [opts, setOpts] = useState<Options | null>(null);
  const [last, setLast] = useState<LastAccount | null>(readLastAccount);
  // The mailbox is open on this device, and the admin of the same person only asks for its code.
  const [mfaToken, setMfaToken] = useState(() => (resetToken ? "" : takeCode("admin")));
  /** The account whose code is asked. */
  const [codeOf, setCodeOf] = useState<Account>("admin");
  const [mode, setMode] = useState<Mode>(resetToken ? "reset" : mfaToken ? "mfa" : inApp ? "forgot" : "signin");
  /** The mailbox already open in this browser. */
  const [mailbox, setMailbox] = useState("");
  const [together, setTogether] = useState(true);
  const [email, setEmail] = useState(last?.email ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(!!last);
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [resetFor, setResetFor] = useState<{ name: string; email: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "password" | "passkey" | "code" | "forgot" | "reset">("");

  useEffect(() => {
    api<Options>("auth/options")
      .then(setOpts)
      .catch(() => setOpts({ forgot: false, mail: false, passkeys: false, remember: false })); // PHP back end: plain sign-in only
  }, []);

  useEffect(() => {
    api<{ user: { email: string } }>("mail/me").then(
      (r) => setMailbox(r.user.email),
      () => {},
    );
  }, []);

  useEffect(() => {
    if (!resetToken) return;
    api<{ name: string; email: string }>(`auth/reset?token=${encodeURIComponent(resetToken)}`)
      .then((r) => setResetFor(r))
      .catch(() => setMode("reset-invalid"));
  }, [resetToken]);

  const go = (m: Mode) => {
    setError("");
    setMode(m);
  };

  const finish = (r: LoginResult, viaPasskey = false) => {
    if (!r.user) return;
    if (remember || viaPasskey) writeLastAccount({ name: r.user.name, email: r.user.email, avatar: r.user.avatar || "", passkey: viaPasskey || last?.passkey });
    else writeLastAccount(null);
    if (/^\/admin\/reset-password/.test(location.pathname)) navigate("/admin", { replace: true });
    const { user, features = [] } = r;
    if (mailbox && together) void pairAccounts().then(() => onLogin(user, features));
    else onLogin(user, features);
  };

  const next = (step: Step<"admin">) => {
    if ("done" in step) return finish(step.done);
    if ("elsewhere" in step) {
      setMailbox(email);
      setPassword("");
      return go("mailbox");
    }
    setCodeOf(step.of);
    setMfaToken(step.code);
    setCode("");
    setUseRecovery(false);
    go("mfa");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("password");
    setError("");
    try {
      next(await signIn("admin", email, password, remember));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const verifyCode = async (value = code) => {
    if (!value || busy) return;
    setBusy("code");
    setError("");
    try {
      next(await sendCode("admin", codeOf, mfaToken, value));
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      setCode("");
      if (/expir/i.test(msg)) {
        setPassword("");
        go("signin");
        setError(msg);
      }
    } finally {
      setBusy("");
    }
  };

  const passkey = async () => {
    if (passkeysNeedUpdate()) {
      setError(tr("Mettez à jour l'application PSIPROD pour utiliser Face ID ou l'empreinte."));
      openUpdate();
      return;
    }
    setBusy("passkey");
    setError("");
    try {
      finish(await passkeySignIn<LoginResult>("admin"), true);
    } catch (err) {
      setError(passkeyCancelled(err) ? tr("Face ID ou l'empreinte n'a pas abouti. Si vous ne l'avez pas encore activé sur cet appareil, connectez-vous avec votre mot de passe puis activez-le.") : errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const forgot = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("forgot");
    setError("");
    try {
      await api("auth/forgot", { method: "POST", json: { email } });
      go("forgot-sent");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) return setError("Les deux mots de passe ne correspondent pas.");
    setBusy("reset");
    setError("");
    try {
      const r = await api<{ email: string }>("auth/reset", { method: "POST", json: { token: resetToken, password: newPw } });
      setEmail(r.email);
      setPassword("");
      go("reset-done");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const backToSignIn = () => {
    // The app has one sign-in for everything (mobile/Home.tsx).
    if (inApp) return void navigate("/app", { replace: true });
    if (resetToken) navigate("/admin", { replace: true });
    go("signin");
  };

  const showPasskey = !!opts?.passkeys && (passkeysSupported() || passkeysNeedUpdate());
  const lastActive = !!last && email === last.email && mode === "signin";

  let body: ReactNode;
  if (mode === "signin") {
    body = (
      <form onSubmit={submit}>
        <Heading title={tr("Connexion")} text={tr("Gérez psiprod.com, les ventes, le recrutement et le marketing.")} />
        {lastActive && last ? (
          <div className="mt-8 flex items-center gap-3 rounded-2xl border border-fg/10 bg-fg/[0.02] p-3">
            <Avatar name={last.name} src={last.avatar} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{last.name}</span>
              <span className="block truncate text-sm text-fg/55">{last.email}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                writeLastAccount(null);
                setLast(null);
                setEmail("");
                setRemember(false);
              }}
              className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-fg/55 hover:bg-fg/[0.05] hover:text-fg"
            >
              {tr("Changer de compte")}
            </button>
          </div>
        ) : null}
        <div className={lastActive ? "mt-4 space-y-4" : "mt-8 space-y-4"}>
          <Field label={tr("E-mail")} htmlFor="email" className={lastActive ? "sr-only" : undefined}>
            <Input id="email" type="email" autoComplete="username webauthn" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={!lastActive} className="h-11" />
          </Field>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="password" className="text-sm font-medium">
                {tr("Mot de passe")}
              </label>
              {opts?.forgot && (
                <button type="button" onClick={() => go("forgot")} className="text-xs font-semibold text-brand hover:underline">
                  {tr("Mot de passe oublié ?")}
                </button>
              )}
            </div>
            <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus={lastActive} className="h-11" />
          </div>
          {opts?.remember && (
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-fg/70">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded accent-[var(--color-brand)]" />
              {tr("Rester connecté et se souvenir de moi (30 jours)")}
            </label>
          )}
          {mailbox && (
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-fg/70">
              <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--color-brand)]" />
              <span>{tr("Ouvrir ensuite {email} et l'admin avec une seule connexion. Décochez sur un ordinateur partagé.", { email: mailbox })}</span>
            </label>
          )}
        </div>
        <AnimatePresence>{error && <Alert>{error}</Alert>}</AnimatePresence>
        <Button type="submit" variant="primary" loading={busy === "password"} disabled={!!busy && busy !== "password"} className="mt-6 h-11 w-full">
          {tr("Se connecter")}
        </Button>
        {showPasskey && (
          <>
            <div className="my-5 flex items-center gap-3 text-xs text-fg/40">
              <span className="h-px flex-1 bg-fg/10" /> {tr("ou")} <span className="h-px flex-1 bg-fg/10" />
            </div>
            <Button type="button" onClick={() => void passkey()} loading={busy === "passkey"} disabled={!!busy && busy !== "passkey"} icon="faceid" className="h-11 w-full">
              {tr("Face ID ou empreinte")}
            </Button>
            <p className="mt-2 text-center text-xs text-fg/45">{tr("Activez-le d'abord dans Mon compte → Sécurité.")}</p>
          </>
        )}
      </form>
    );
  } else if (mode === "mfa") {
    body = (
      <div>
        <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand">
          <Icon name="shield" className="h-6 w-6" />
        </span>
        <Heading
          title={tr("Vérification en deux étapes")}
          text={useRecovery ? tr("Saisissez l'un de vos codes de secours (format xxxx-xxxx). Chaque code ne sert qu'une fois.") : tr("Ouvrez votre application d'authentification (Google Authenticator, Microsoft Authenticator, 1Password…) et saisissez le code à 6 chiffres.")}
        />
        <form
          className="mt-8"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyCode();
          }}
        >
          {useRecovery ? (
            <Field label={tr("Code de secours")} htmlFor="recovery">
              <Input id="recovery" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" placeholder="xxxx-xxxx" className="h-11 font-mono tracking-wider" />
            </Field>
          ) : (
            <CodeInput value={code} onChange={setCode} onComplete={(v) => void verifyCode(v)} disabled={busy === "code"} autoFocus />
          )}
          <AnimatePresence>{error && <Alert>{error}</Alert>}</AnimatePresence>
          <Button type="submit" variant="primary" loading={busy === "code"} disabled={useRecovery ? code.trim().length < 8 : code.length < 6} className="mt-6 h-11 w-full">
            {tr("Vérifier")}
          </Button>
        </form>
        <div className="mt-5 flex items-center justify-between text-sm">
          <button type="button" onClick={backToSignIn} className="text-fg/55 hover:text-fg">
            {tr("← Retour")}
          </button>
          <button
            type="button"
            onClick={() => {
              setUseRecovery((v) => !v);
              setCode("");
              setError("");
            }}
            className="font-semibold text-brand hover:underline"
          >
            {useRecovery ? tr("Utiliser l'application") : tr("Utiliser un code de secours")}
          </button>
        </div>
      </div>
    );
  } else if (mode === "forgot") {
    body = (
      <div>
        <Heading title={tr("Mot de passe oublié")} text={tr("Saisissez l'e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe (valable 1 heure).")} />
        {opts && !opts.mail ? (
          <Alert tone="info">
            {tr("L'envoi d'e-mails n'est pas encore configuré sur ce site. Demandez à un administrateur de définir un nouveau mot de passe pour vous dans")} <strong>{tr("Utilisateurs & rôles")}</strong>.
          </Alert>
        ) : (
          <form onSubmit={forgot} className="mt-8">
            <Field label={tr("E-mail")} htmlFor="forgot-email">
              <Input id="forgot-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus className="h-11" />
            </Field>
            <AnimatePresence>{error && <Alert>{error}</Alert>}</AnimatePresence>
            <Button type="submit" variant="primary" loading={busy === "forgot"} className="mt-6 h-11 w-full">
              {tr("Envoyer le lien")}
            </Button>
          </form>
        )}
        <button type="button" onClick={backToSignIn} className="mt-6 text-sm text-fg/55 hover:text-fg">
          {tr("← Retour à la connexion")}
        </button>
      </div>
    );
  } else if (mode === "forgot-sent") {
    body = (
      <div>
        <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-700">
          <Icon name="mail" className="h-6 w-6" />
        </span>
        <Heading title={tr("Vérifiez votre boîte mail")} text={<>{tr("Si un compte existe pour")} <strong className="text-fg">{email}</strong>{tr(", un e-mail avec un lien de réinitialisation vient d'être envoyé. Le lien est valable 1 heure. Pensez à vérifier les spams.")}</>} />
        <Button type="button" onClick={backToSignIn} className="mt-8 h-11 w-full">
          {tr("Retour à la connexion")}
        </Button>
      </div>
    );
  } else if (mode === "mailbox") {
    body = (
      <div>
        <Heading title={tr("Votre boîte mail est ouverte")} text={tr("Ce mot de passe est celui de la boîte mail. L'admin en a un autre : tapez-le une fois, et une seule connexion ouvrira ensuite les deux sur cet appareil.")} />
        <Button type="button" variant="primary" onClick={() => go("signin")} className="mt-8 h-11 w-full">
          {tr("Se connecter à l'admin")}
        </Button>
        <Button type="button" onClick={() => navigate("/mail")} className="mt-3 h-11 w-full">
          {tr("Ouvrir la boîte mail")}
        </Button>
        <Button type="button" onClick={() => go("forgot")} className="mt-3 h-11 w-full">
          {tr("Mot de passe oublié ?")}
        </Button>
      </div>
    );
  } else if (mode === "reset") {
    const mismatch = !!confirmPw && newPw !== confirmPw;
    body = resetFor ? (
      <form onSubmit={reset}>
        <Heading title={tr("Nouveau mot de passe")} text={<>{tr("Pour")} <strong className="text-fg">{resetFor.email}</strong>{tr(". Choisissez au moins 8 caractères, idéalement une phrase facile à retenir.")}</>} />
        <div className="mt-8 space-y-4">
          <Field label={tr("Nouveau mot de passe")} htmlFor="new-password">
            <PasswordInput id="new-password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required minLength={8} autoFocus className="h-11" />
            <PasswordStrength value={newPw} />
          </Field>
          <Field label={tr("Confirmer le mot de passe")} htmlFor="confirm-password">
            <PasswordInput id="confirm-password" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required className="h-11" />
            {mismatch && <p className="mt-1 text-xs text-brand-600">{tr("Les deux mots de passe ne correspondent pas.")}</p>}
          </Field>
        </div>
        <AnimatePresence>{error && <Alert>{error}</Alert>}</AnimatePresence>
        <Button type="submit" variant="primary" loading={busy === "reset"} disabled={newPw.length < 8 || newPw !== confirmPw} className="mt-6 h-11 w-full">
          {tr("Enregistrer le mot de passe")}
        </Button>
      </form>
    ) : (
      <div className="grid place-items-center py-10 text-fg/40">
        <Spinner className="h-6 w-6" />
      </div>
    );
  } else if (mode === "reset-done") {
    body = (
      <div>
        <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-700">
          <Icon name="check" className="h-6 w-6" />
        </span>
        <Heading title={tr("Mot de passe modifié")} text={tr("Votre nouveau mot de passe est enregistré et vos autres sessions ont été fermées. Connectez-vous maintenant.")} />
        <Button type="button" variant="primary" onClick={backToSignIn} className="mt-8 h-11 w-full">
          {tr("Se connecter")}
        </Button>
      </div>
    );
  } else {
    body = (
      <div>
        <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand">
          <Icon name="alert" className="h-6 w-6" />
        </span>
        <Heading title={tr("Lien expiré")} text={tr("Ce lien de réinitialisation n'est plus valable : il a expiré (1 heure) ou a déjà été utilisé.")} />
        <Button
          type="button"
          variant="primary"
          onClick={() => {
            navigate("/admin", { replace: true });
            go("forgot");
          }}
          className="mt-8 h-11 w-full"
        >
          {tr("Demander un nouveau lien")}
        </Button>
        <button type="button" onClick={backToSignIn} className="mt-4 w-full text-sm text-fg/55 hover:text-fg">
          {tr("Retour à la connexion")}
        </button>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen bg-surface lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-[#0b0b0c] text-white lg:block">
        <div className="absolute -bottom-40 -start-40 h-[640px] w-[640px] rounded-full bg-brand/30 blur-[140px]" />
        <motion.div initial={{ opacity: 0, scale: 0.9, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 1.2, ease }} className="absolute -end-28 -top-28 opacity-90">
          <LogoMark className="h-[460px] w-[460px]" />
        </motion.div>
        <div className="relative flex h-full flex-col items-start justify-between p-12">
          <Logo className="h-10 w-auto" />
          <div>
            <p className="max-w-md text-4xl font-bold leading-tight tracking-tight">
              {tr("Nous créons des histoires visuelles qui")} <span className="text-brand">{tr("font grandir les marques.")}</span>
            </p>
            <p className="mt-4 text-sm text-white/50">{tr("PSIPROD — studio, gestion commerciale et contenus")}</p>
          </div>
        </div>
      </div>
      <div className="relative flex flex-col items-center justify-center px-6 py-12">
        <LangSwitch className="absolute end-4 top-4 sm:end-6 sm:top-6" />
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <span className="inline-flex rounded-xl bg-[#0b0b0c] px-4 py-3 text-white">
              <Logo className="h-8 w-auto" />
            </span>
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={mode} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease }}>
              {body}
            </motion.div>
          </AnimatePresence>
          <a href="/" className="mt-10 inline-flex items-center gap-1.5 text-sm text-fg/45 hover:text-fg">
            <Icon name="back" className="h-4 w-4" /> {tr("Retour au site")}
          </a>
        </div>
      </div>
    </div>
  );
}
