import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Photo } from "../components/Photo";
import { PhoneInput, type PhoneInputProps } from "../components/PhoneInput";
import { Spokes } from "../components/Spokes";
import { GRIP, useDragDown } from "../lib/drag-down";
import { useMove } from "../lib/motion";
import { cn } from "../lib/utils";
import { I } from "./icons";
import { useLang } from "./lang";
import { usePhotoOf } from "./photos";
import { useSuiteT } from "./strings";

export const fieldCls =
  "h-10 w-full rounded-lg border border-fg/[0.12] bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] placeholder:text-fg/40 focus:border-brand focus:shadow-[0_0_0_3px_rgba(237,33,35,0.12)] disabled:bg-fg/[0.03] disabled:text-fg/60";

/** `cn` does not merge Tailwind classes: drop the default size, padding or width that `className` sets again. */
const merge = (base: string, className = "") =>
  cn(base.split(" ").filter((c) => !["h-", "w-", "px-"].some((p) => c.startsWith(p) && new RegExp(`(^|\\s)${p}`).test(className))).join(" "), className);

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={merge(fieldCls, className)} />;
}

/** Phone number with the country prefix. In a Field, give both the same `htmlFor` and `id`. */
export function PhoneField(p: Omit<PhoneInputProps, "lang" | "className">) {
  return <PhoneInput {...p} lang={useLang()} className={cn(fieldCls, "focus-within:border-brand focus-within:shadow-[0_0_0_3px_rgba(237,33,35,0.12)]")} />;
}

export function Button({ variant = "outline", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" }) {
  return (
    <button
      type="button"
      {...p}
      className={merge(
        cn(
          "inline-flex h-10 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          variant === "primary" && "bg-brand text-white hover:bg-brand-600",
          variant === "outline" && "border border-fg/10 bg-surface text-fg hover:border-brand/30 hover:bg-brand/10",
          variant === "ghost" && "text-fg/70 hover:bg-brand/10 hover:text-fg",
          variant === "danger" && "border border-brand/20 bg-surface text-brand-600 hover:bg-brand hover:text-white",
        ),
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
      className={merge(
        cn("h-9 w-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-brand/10 hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent", !/(^|\s)hidden(\s|$)/.test(className ?? "") && "grid", active ? "text-brand-600" : !/(^|\s)text-/.test(className ?? "") && "text-fg/60"),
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
      className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-brand" : "bg-fg/20")}
    >
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start]", checked ? "start-[18px]" : "start-0.5")} />
    </button>
  );
}

/** The label wraps its field, or points to it with `htmlFor` when the field has several controls. */
export function Field({ label, hint, error, htmlFor, children }: { label: string; hint?: ReactNode; error?: string; htmlFor?: string; children: ReactNode }) {
  const Box = htmlFor ? "div" : "label";
  const Title = htmlFor ? "label" : "span";
  return (
    <Box className="block">
      <Title htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-fg/75">{label}</Title>
      {children}
      {error ? <span className="mt-1.5 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1.5 block text-xs text-fg/55">{hint}</span> : null}
    </Box>
  );
}

export function Notice({ tone = "error", children }: { tone?: "error" | "info"; children: ReactNode }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-sm", tone === "error" ? "bg-danger/10 text-danger" : "bg-brand/10 text-fg/85")}>
      <I n="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function Spinner({ className }: { className?: string }) {
  const t = useSuiteT();
  return (
    <span className={merge("inline-block h-6 w-6 text-fg/50", className)} role="status" aria-label={t("Loading")}>
      <Spokes className="h-full w-full" />
    </span>
  );
}

const AVATAR_COLORS = ["bg-[#c8161a]", "bg-[#257de0]", "bg-[#0c8574]", "bg-[#b45309]", "bg-[#8a4a9e]", "bg-[#3a57b0]"];

/** Photo of a colleague, or the first letter. `plain`: always the letter, for a message whose sender may be forged. */
export function Avatar({ email, name, className, plain }: { email: string; name?: string; className?: string; plain?: boolean }) {
  const photo = usePhotoOf(email);
  const key = (email || "?").trim().toLowerCase();
  const idx = [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length;
  const letter = (
    <span className={cn("grid shrink-0 place-items-center rounded-full font-semibold text-white", AVATAR_COLORS[idx], className)} aria-hidden="true">
      {(name?.trim()[0] || key[0] || "?").toUpperCase()}
    </span>
  );
  return <Photo src={plain ? "" : photo} className={cn("shrink-0 rounded-full bg-fg/[0.06] object-cover", className)} fallback={letter} />;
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

/** White (or dark) panel with a thin border: every block of a page sits on one, like in the admin. */
export const cardCls = "rounded-2xl border border-fg/[0.07] bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

/** Page title of the admin: large title, optional description, buttons at the end. */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-fg/60">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Dialog on large screens, bottom sheet on phones. */
export function Modal({ title, onClose, children, footer, wide, center }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; /** In the middle of the screen on phones too: a question, not a form. */ center?: boolean }) {
  const t = useSuiteT();
  const root = useMove<HTMLDivElement>();
  const panel = useRef<HTMLDivElement>(null);
  const cb = useRef(onClose);
  cb.current = onClose;
  useDragDown(panel, onClose, !center);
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
    <div ref={root} data-fit="" className={cn("fixed inset-0 z-[100] flex justify-center sm:items-center sm:p-6", center ? "items-center p-5" : "items-end")}>
      <div data-move="fade" className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={panel} data-move="up" data-dialog={center ? "center" : ""} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={cn("relative flex max-h-[94dvh] w-full flex-col overflow-hidden bg-surface text-fg shadow-2xl outline-none", center ? "rounded-2xl" : "rounded-t-2xl sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-xl")}>
        <header className={cn("flex shrink-0 items-center justify-between gap-3 border-b border-fg/[0.06] py-3.5 pe-4 ps-5", !center && GRIP)}>
          <h2 className="truncate font-semibold">{title}</h2>
          <IconButton icon="x" label={t("Close")} onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-5">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-fg/[0.06] bg-fg/[0.015] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
