import { useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { LogoMark } from "../components/Logo";
import type { SuiteApp, SuiteUser } from "./session";
import { useSuiteT } from "./strings";
import type { Theme } from "./theme";
import { Button, Field, IconButton, Input, Notice } from "./ui";

/** Sign-in screen of Mail and Calendar: password, then the 2FA code when the account uses it. */
export function Login({ app, expired, theme, onTheme, onLogin }: { app: SuiteApp; expired: boolean; theme: Theme; onTheme: (t: Theme) => void; onLogin: (u: SuiteUser) => Promise<void> }) {
  const t = useSuiteT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [ticket, setTicket] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ user?: SuiteUser; token?: string }>(ticket ? "mail/login/2fa" : "mail/login", {
        method: "POST",
        json: ticket ? { token: ticket, code } : { email: email.trim(), password },
      });
      if (r.user) await onLogin(r.user);
      else if (r.token) setTicket(r.token);
    } catch (err) {
      const reason = err instanceof ApiError ? String(err.data?.error) : "network";
      if (reason === "two_factor_expired") {
        setTicket("");
        setCode("");
      }
      setError(
        t(
          {
            invalid_credentials: "Incorrect email address or password.",
            too_many_attempts: "Too many attempts. Please wait a few minutes and try again.",
            invalid_code: "This code is not valid.",
            two_factor_expired: "The code has expired. Please sign in again.",
            network: "Network error. Check your connection and try again.",
          }[reason] || "Sign-in failed. Please try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const dark = document.documentElement.classList.contains("admin-dark");
  return (
    <div className="relative grid min-h-dvh place-items-center bg-canvas px-4 py-10 text-fg">
      <IconButton icon={dark ? "sun" : "moon"} label={`${t("Theme")}: ${t(theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System")}`} onClick={() => onTheme(dark ? "light" : "dark")} className="absolute end-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <LogoMark className="h-12 w-12" />
          <div>
            <h1 className="text-xl font-semibold">{ticket ? t("Two-factor authentication") : `PSIPROD ${t(app === "mail" ? "Mail" : "Calendar")}`}</h1>
            <p className="mt-1 text-sm text-fg/60">
              {ticket ? t("Enter the 6-digit code from your authenticator app, or one of your recovery codes.") : t("Sign in with your @psiprod.com address")}
            </p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-fg/[0.1] bg-surface p-6" noValidate>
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
                <IconButton icon={show ? "eyeOff" : "eye"} label={t(show ? "Hide password" : "Show password")} onClick={() => setShow(!show)} className="absolute bottom-1 end-1" />
              </div>
            </>
          )}
          {error && <Notice>{error}</Notice>}
          <Button type="submit" variant="primary" className="h-11 w-full" disabled={busy || (ticket ? !code.trim() : !email.trim() || !password)}>
            {busy ? t("Signing in…") : t(ticket ? "Verify" : "Sign in")}
          </Button>
          {ticket && (
            <Button variant="ghost" className="w-full" onClick={() => (setTicket(""), setCode(""), setError(""))}>
              {t("Back")}
            </Button>
          )}
        </form>
        {!ticket && <p className="mt-5 text-center text-xs text-fg/55">{t("Forgot your password? Contact a PSIPROD administrator.")}</p>}
      </div>
    </div>
  );
}
