import { useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "../lib/utils";
import { tr } from "./i18n";

/* ---------------------------------------------------------------- avatar */

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

/** Profile picture, or initials on the brand colour. */
export function Avatar({ name, src, size = 32, className, rounded = "full" }: { name: string; src?: string | null; size?: number; className?: string; rounded?: "full" | "lg" }) {
  const [broken, setBroken] = useState<string | null>(null);
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  const radius = rounded === "full" ? "rounded-full" : "rounded-lg";
  if (src && broken !== src) {
    return <img src={src} alt="" loading="lazy" style={style} onError={() => setBroken(src)} className={cn("max-w-none shrink-0 bg-fg/[0.06] object-cover", radius, className)} />;
  }
  return (
    <span aria-hidden="true" style={style} className={cn("grid shrink-0 place-items-center bg-brand font-semibold uppercase leading-none text-white", radius, className)}>
      {initialsOf(name)}
    </span>
  );
}

/* ------------------------------------------------------- password helpers */

/** 0–4 strength score with a French label. */
export function passwordScore(pw: string) {
  if (!pw) return { score: 0, label: "" };
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length < 8) s = Math.min(s, 1);
  if (/^(.)\1+$/.test(pw) || /^(password|motdepasse|azerty|qwerty|123456)/i.test(pw)) s = 0;
  const score = Math.min(4, s);
  return { score, label: ["Très faible", "Faible", "Moyen", "Bon", "Excellent"][score] };
}

export function PasswordStrength({ value }: { value: string }) {
  const { score, label } = passwordScore(value);
  if (!value) return null;
  const tone = score <= 1 ? "bg-brand" : score === 2 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="mt-2 flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors", i < Math.max(1, score) ? tone : "bg-fg/10")} />
        ))}
      </div>
      <span className="w-20 text-end text-xs text-fg/55">{label}</span>
    </div>
  );
}

/** A strong random password (no look-alike characters). */
export function generatePassword(length = 16) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";
  const out: string[] = [];
  const rnd = new Uint32Array(length);
  crypto.getRandomValues(rnd);
  for (let i = 0; i < length; i++) out.push(chars[rnd[i] % chars.length]);
  // make sure every class is present
  out[0] = "ABCDEFGHJKLMNPQRSTUVWXYZ"[rnd[0] % 24];
  out[1] = "abcdefghijkmnopqrstuvwxyz"[rnd[1] % 25];
  out[2] = "23456789"[rnd[2] % 8];
  out[3] = "!@#$%&*?"[rnd[3] % 8];
  return out.sort(() => (crypto.getRandomValues(new Uint8Array(1))[0] > 127 ? 1 : -1)).join("");
}

/* ------------------------------------------------------------ code input */

/** Six boxes for an authenticator code; calls onComplete when all digits are typed or pasted. */
export function CodeInput({ value, onChange, onComplete, disabled, autoFocus, length = 6 }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; autoFocus?: boolean; length?: number }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = useMemo(() => Array.from({ length }, (_, i) => value[i] ?? ""), [value, length]);

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
    return clean;
  };

  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      e.preventDefault();
      set(value.slice(0, i - 1));
      refs.current[i - 1]?.focus();
    } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === "ArrowRight" && i < length - 1) refs.current[i + 1]?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const clean = set(e.clipboardData.getData("text"));
    refs.current[Math.min(clean.length, length - 1)]?.focus();
  };

  return (
    <div className="flex justify-between gap-2" dir="ltr" role="group" aria-label={tr("Code à 6 chiffres")}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Chiffre ${i + 1}`}
          maxLength={length}
          onKeyDown={(e) => onKey(i, e)}
          onPaste={onPaste}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            if (!typed) {
              set(value.slice(0, i) + value.slice(i + 1));
              return;
            }
            // typing in a box replaces from that position (also handles iOS one-time-code autofill)
            const clean = set(value.slice(0, i) + typed);
            refs.current[Math.min(clean.length, length - 1)]?.focus();
          }}
          onFocus={(e) => e.target.select()}
          className="h-14 w-full min-w-0 rounded-xl border border-fg/15 bg-surface text-center text-2xl font-semibold tabular-nums outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:opacity-50"
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------ remembered account */

export type LastAccount = { name: string; email: string; avatar?: string; passkey?: boolean };
const LAST_KEY = "psi_admin_last_account";

export function readLastAccount(): LastAccount | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) || "null");
    return v && typeof v.email === "string" ? v : null;
  } catch {
    return null;
  }
}

export function writeLastAccount(v: LastAccount | null) {
  try {
    if (v) localStorage.setItem(LAST_KEY, JSON.stringify(v));
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* private mode */
  }
}

/** Human labels for sign-in history. */
export const LOGIN_METHOD: Record<string, string> = {
  password: "Mot de passe",
  "2fa": "Mot de passe + code",
  recovery: "Code de secours",
  passkey: "Face ID / clé d'accès",
  reset: "Mot de passe réinitialisé",
};
