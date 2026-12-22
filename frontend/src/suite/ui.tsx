import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { I } from "./icons";
import { useSuiteT } from "./strings";

export const fieldCls =
  "h-11 w-full rounded-xl border border-fg/[0.14] bg-transparent px-3.5 text-sm text-fg outline-none transition-colors placeholder:text-fg/40 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:opacity-60";

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn(fieldCls, className)} />;
}

export function Button({ variant = "outline", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" }) {
  return (
    <button
      type="button"
      {...p}
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        variant === "primary" && "bg-brand text-white hover:bg-brand-600",
        variant === "outline" && "border border-fg/[0.14] text-fg hover:bg-fg/[0.06]",
        variant === "ghost" && "text-fg/75 hover:bg-fg/[0.06] hover:text-fg",
        variant === "danger" && "text-danger hover:bg-danger/10",
        className,
      )}
    />
  );
}

export function IconButton({ icon, label, active, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...p}
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-fg/[0.07] hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent",
        active ? "text-brand-600" : "text-fg/65",
        className,
      )}
    >
      <I n={icon} />
    </button>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-brand" : "bg-fg/25")}
    >
      <span className={cn("absolute top-1 h-4 w-4 rounded-full bg-white transition-[inset-inline-start]", checked ? "start-5" : "start-1")} />
    </button>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1.5 block text-xs text-fg/55">{hint}</span> : null}
    </label>
  );
}

export function Notice({ tone = "error", children }: { tone?: "error" | "info"; children: ReactNode }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", tone === "error" ? "bg-danger/10 text-danger" : "bg-brand/10 text-fg/85")}>
      <I n="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function Spinner() {
  const t = useSuiteT();
  return <span className="h-6 w-6 animate-spin rounded-full border-2 border-fg/15 border-t-brand" role="status" aria-label={t("Loading")} />;
}

const AVATAR_COLORS = ["bg-[#6d4fe0]", "bg-[#257de0]", "bg-[#0c8574]", "bg-[#b45309]", "bg-[#8a4a9e]", "bg-[#3a57b0]"];

export function Avatar({ email, className }: { email: string; className?: string }) {
  const key = (email || "?").trim().toLowerCase();
  const idx = [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length;
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full font-semibold text-white", AVATAR_COLORS[idx], className)} aria-hidden="true">
      {(key[0] || "?").toUpperCase()}
    </span>
  );
}

/** Calls `close` on Escape or on a press outside the returned element. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const cb = useRef(close);
  cb.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) cb.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cb.current();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return ref;
}

/** Dialog on large screens, bottom sheet on phones. */
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const t = useSuiteT();
  const panel = useRef<HTMLDivElement>(null);
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cb.current();
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select,textarea,[contenteditable="true"]')].filter((el) => el.offsetParent);
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || document.activeElement === panel.current) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={cn("relative flex max-h-[94dvh] w-full flex-col rounded-t-2xl border border-fg/10 bg-surface text-fg shadow-2xl outline-none sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-fg/[0.08] py-3 pe-3 ps-5">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <IconButton icon="x" label={t("Close")} onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-fg/[0.08] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
