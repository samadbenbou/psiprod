import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { passkeyCancelled, passkeySignIn, passkeysNeedUpdate, passkeysSupported } from "../admin/webauthn";
import { ApiError, takeCode, type Account } from "../lib/api";
import { useMyAdmin } from "../lib/my-admin";
import { pairAccounts, sendCode, signIn, type Step } from "../lib/sign-in";
import { openUpdate } from "../mobile/update";
import { Logo, LogoMark } from "../components/Logo";
import type { SuiteApp, SuiteUser } from "./session";
import { useSuiteT } from "./strings";
import type { Theme } from "./theme";
import { I } from "./icons";
import { Button, Field, IconButton, Input, Notice } from "./ui";

/** Sign-in screen of Mail and Calendar: password, then the 2FA code when the account uses it. */
export function Login({ app, expired, theme, onTheme, onLogin }: { app: SuiteApp; expired: boolean; theme: Theme; onTheme: (t: Theme) => void; onLogin: (u: SuiteUser) => Promise<void> }) {
  const t = useSuiteT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const navigate = useNavigate();
  // The admin is open on this device, and the mailbox of the same person only asks for its code.
  const [ticket, setTicket] = useState(() => takeCode("mail"));
  /** The account whose code is asked. */
  const [codeOf, setCodeOf] = useState<Account>("mail");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // The admin already open in this browser.
  const admin = useMyAdmin()?.user.email;
  const [together, setTogether] = useState(true);
  const enter = async (user: SuiteUser) => {
    if (admin && together) await pairAccounts();
    return onLogin(user);
  };
  const [error, setError] = useState("");

  const attempt = async (signIn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await signIn();
    } catch (err) {
      if (passkeyCancelled(err)) {
        setError(t("Face ID or fingerprint did not go through. If it is not turned on for this device yet, sign in with your password, then turn it on."));
        return;
      }
      const reason = err instanceof ApiError ? String(err.data?.error) : "network";
      if (reason === "two_factor_expired" || reason === "mfa_expired") {
        setTicket("");
        setCode("");
      }
      setError(
        t(
          {
            invalid_credentials: "Incorrect email address or password.",
            too_many_attempts: "Too many attempts. Please wait a few minutes and try again.",
            invalid_code: "This code is not valid.",
            mfa_expired: "The code has expired. Please sign in again.",
            two_factor_expired: "The code has expired. Please sign in again.",
            passkey_unknown: "No mailbox matches this Face ID or fingerprint. Sign in with your password, then turn it on.",
            network: "Network error. Check your connection and try again.",
          }[reason] || "Sign-in failed. Please try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const faceId = () => {
    if (passkeysNeedUpdate()) {
      setError(t("Update the PSIPROD app to use Face ID or fingerprint."));
      openUpdate();
      return;
    }
    void attempt(async () => enter((await passkeySignIn<{ user: SuiteUser }>("mail")).user));
  };

  const go = async (step: Step<"mail">) => {
    if ("done" in step) return enter(step.done.user);
    if ("elsewhere" in step) return void navigate("/admin", { replace: true });
    setCodeOf(step.of);
    setTicket(step.code);
    setCode("");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => go(ticket ? await sendCode("mail", codeOf, ticket, code) : await signIn("mail", email.trim(), password, true)));
  };

  const dark = document.documentElement.classList.contains("admin-dark");
  return (
    <div className="grid min-h-dvh bg-surface text-fg lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-[#0b0b0c] text-white lg:block">
        <div className="absolute -bottom-40 -start-40 h-[640px] w-[640px] rounded-full bg-brand/30 blur-[140px]" />
        <LogoMark className="absolute -end-28 -top-28 h-[460px] w-[460px] opacity-90" />
        <div className="relative flex h-full flex-col items-start justify-between p-12">
          <Logo className="h-10 w-auto" />
          <div>
            <p className="max-w-md text-4xl font-bold leading-tight tracking-tight">
              {t("We create visual stories that")} <span className="text-brand">{t("make brands grow.")}</span>
            </p>
            <p className="mt-4 text-sm text-white/60">PSIPROD {t(app === "mail" ? "Mail" : "Calendar")}</p>
          </div>
        </div>
      </div>
      <div className="relative flex flex-col items-center justify-center px-6 py-12">
        <IconButton icon={dark ? "sun" : "moon"} label={`${t("Theme")}: ${t(theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System")}`} onClick={() => onTheme(dark ? "light" : "dark")} className="absolute end-4 top-4 sm:end-6 sm:top-6" />
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo className="h-9 w-auto text-fg" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{ticket ? t("Two-factor authentication") : `PSIPROD ${t(app === "mail" ? "Mail" : "Calendar")}`}</h1>
          <p className="mt-1.5 text-sm text-fg/60">
            {ticket ? t("Enter the 6-digit code from your authenticator app, or one of your recovery codes.") : t("Sign in with your @psiprod.com address")}
          </p>
          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
            {expired && !error && !ticket && <Notice tone="info">{t("Your session has ended. Please sign in again.")}</Notice>}
            {ticket ? (
              <Field label={t("Code")}>
                <Input key="code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} autoFocus dir="ltr" className="text-center text-lg tracking-widest" />
              </Field>
            ) : (
              <>
                <Field label={t("Email address")}>
                  <Input key="email" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@psiprod.com" dir="ltr" />
                </Field>
                <div className="relative">
                  <Field label={t("Password")}>
                    <Input type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" className="pe-11" />
                  </Field>
                  <IconButton icon={show ? "eyeOff" : "eye"} label={t(show ? "Hide password" : "Show password")} onClick={() => setShow(!show)} className="absolute bottom-0.5 end-0.5" />
                </div>
              </>
            )}
            {admin && !ticket && (
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-fg/70">
                <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--color-brand)]" />
                <span>{t("From now on, open Mail and the admin with one sign-in. Untick on a shared computer.")}</span>
              </label>
            )}
            {error && <Notice>{error}</Notice>}
            <Button type="submit" variant="primary" className="h-11 w-full" disabled={busy || (ticket ? !code.trim() : !email.trim() || !password)}>
              {busy ? t("Signing in…") : t(ticket ? "Verify" : "Sign in")}
            </Button>
            {!ticket && (passkeysSupported() || passkeysNeedUpdate()) && (
              <Button className="h-11 w-full" disabled={busy} onClick={faceId}>
                <I n="faceid" className="h-5 w-5" /> {t("Face ID or fingerprint")}
              </Button>
            )}
            {ticket && (
              <Button variant="ghost" className="w-full" onClick={() => (setTicket(""), setCode(""), setError(""))}>
                {t("Back")}
              </Button>
            )}
          </form>
          {!ticket && <p className="mt-8 text-xs text-fg/60">{t("Forgot your password? Contact a PSIPROD administrator.")}</p>}
        </div>
      </div>
    </div>
  );
}
