import { AnimatePresence, motion } from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Link } from "react-router";
import { api, ApiError } from "../lib/api";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";

export const ADMIN_LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "fr", label: "Français", short: "FR" },
  { code: "ar", label: "العربية", short: "AR" },
];

/* ------------------------------------------------------------------ icons */

const ICON_PATHS: Record<string, string> = {
  dashboard: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  texts: "M4 7V4h16v3M9 20h6M12 4v16",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  services: "M12 2 3 7l9 5 9-5-9-5ZM3 17l9 5 9-5M3 12l9 5 9-5",
  projects: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
  clients: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  milestones: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  team: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  testimonials: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5",
  messages: "M3 5h18v14H3zM3 7l9 6 9-6",
  media: "M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM21 15l-5-5L5 21",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6",
  account: "M12 2l8 3.5v6c0 5-3.4 9.3-8 10.5-4.6-1.2-8-5.5-8-10.5v-6L12 2Z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  external: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3",
  plus: "M12 5v14M5 12h14",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z",
  grip: "M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
  upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  x: "M18 6 6 18M6 6l12 12",
  check: "M20 6 9 17l-5-5",
  menu: "M3 6h18M3 12h18M3 18h18",
  copy: "M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  star: "M12 2.5l2.9 6.2 6.6.6-5 4.5 1.5 6.6L12 17l-6 3.4 1.5-6.6-5-4.5 6.6-.6L12 2.5Z",
  back: "M19 12H5M12 19l-7-7 7-7",
  video: "M23 7l-7 5 7 5V7zM1 5h15v14H1z",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  reply: "M9 17l-5-5 5-5M4 12h11a5 5 0 0 1 5 5v2",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M17.9 17.9A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2M1 1l22 22M14.1 14.1a3 3 0 1 1-4.2-4.2",
  up: "M18 15l-6-6-6 6",
  down: "M6 9l6 6 6-6",
  globe: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10Z",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7l3.5-7Z",
};

export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d={ICON_PATHS[name] || ICON_PATHS.file}
        stroke="currentColor"
        strokeWidth={name === "grip" ? 3 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ---------------------------------------------------------------- buttons */

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dark";

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean; icon?: string }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        variant === "primary" && "bg-brand text-white hover:bg-brand-600",
        variant === "dark" && "bg-ink text-white hover:bg-ink-4",
        variant === "secondary" && "border border-black/10 bg-white text-ink hover:bg-black/[0.03]",
        variant === "ghost" && "text-ink/70 hover:bg-black/5 hover:text-ink",
        variant === "danger" && "border border-brand/20 bg-white text-brand-600 hover:bg-brand hover:text-white",
        className,
      )}
    >
      {loading ? <Spinner className="h-4 w-4" /> : icon ? <Icon name={icon} className={size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]"} /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...rest}
      className={cn("grid h-8 w-8 place-items-center rounded-lg text-ink/55 transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-30", className)}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("animate-spin", className)} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-sm text-ink/50">
      <Spinner /> {label}
    </div>
  );
}

export function Empty({ icon = "inbox", title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/10 px-6 py-16 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-black/[0.04] text-ink/40">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-ink/50">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "red" | "green" | "amber" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tone === "neutral" && "bg-black/[0.06] text-ink/60",
        tone === "red" && "bg-brand/10 text-brand-600",
        tone === "green" && "bg-emerald-500/10 text-emerald-700",
        tone === "amber" && "bg-amber-500/15 text-amber-700",
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ layout */

export function PageHeader({ title, description, actions, back }: { title: string; description?: string; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link to={back} className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink/50 hover:text-ink">
            <Icon name="back" className="h-4 w-4" /> Back
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-ink/55">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, actions, children, className, padded = true }: { title?: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn("rounded-2xl border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.06] px-5 py-4 sm:px-6">
          <div>
            {title && <h2 className="font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-ink/50">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? "p-5 sm:p-6" : ""}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ fields */

export function Field({ label, hint, required, children, className, htmlFor }: { label?: ReactNode; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      {label && (
        <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-ink/75">
          {label}
          {required && <span className="ms-0.5 text-brand">*</span>}
        </label>
      )}
      {children}
      {hint && <p className="mt-1.5 text-xs text-ink/45">{hint}</p>}
    </div>
  );
}

const inputBase =
  "w-full rounded-lg border border-black/[0.12] bg-white px-3 text-sm text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink/30 focus:border-brand focus:shadow-[0_0_0_3px_rgba(237,33,35,0.12)] disabled:bg-black/[0.03]";

export function Input({ className, dir, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} dir={dir} className={cn(inputBase, "h-10", dir === "rtl" && "font-arabic", className)} />;
}

export function Textarea({ className, dir, rows = 4, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} dir={dir} rows={rows} className={cn(inputBase, "resize-y py-2.5 leading-relaxed", dir === "rtl" && "font-arabic", className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn(inputBase, "h-10 appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pe-9", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")" }}>
      {children}
    </select>
  );
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pe-10" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 end-0 grid w-10 place-items-center text-ink/40 hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
        <Icon name={show ? "eyeOff" : "eye"} className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-black/15")}
      >
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start]", checked ? "start-[18px]" : "start-0.5")} />
      </button>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-ink/45">{hint}</span>}
      </span>
    </label>
  );
}

/** Language tabs used by every translated form. `missing` shows how many fields are empty per language. */
export function LangTabs({ value, onChange, missing }: { value: Lang; onChange: (l: Lang) => void; missing?: Partial<Record<Lang, number>> }) {
  return (
    <div className="inline-flex rounded-xl bg-black/[0.05] p-1" role="tablist">
      {ADMIN_LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="tab"
          aria-selected={value === l.code}
          onClick={() => onChange(l.code)}
          className={cn(
            "relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors",
            value === l.code ? "bg-white text-ink shadow-sm" : "text-ink/55 hover:text-ink",
          )}
        >
          <span className={l.code === "ar" ? "font-arabic" : ""}>{l.label}</span>
          {!!missing?.[l.code] && (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber-400/25 px-1 text-[10px] font-bold text-amber-800" title={`${missing[l.code]} empty field(s)`}>
              {missing[l.code]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ modal */

export function Modal({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ y: 24, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              "relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl",
              size === "sm" && "sm:max-w-md",
              size === "md" && "sm:max-w-xl",
              size === "lg" && "sm:max-w-3xl",
              size === "xl" && "sm:max-w-6xl",
            )}
          >
            <header className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-5 py-4">
              <h3 className="font-semibold">{title}</h3>
              <IconButton icon="x" label="Close" onClick={onClose} />
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
            {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------------------------------------------------- toasts + confirm */

type Toast = { id: number; tone: "success" | "error"; text: string };
type ConfirmState = { title: string; text?: string; confirmLabel?: string; danger?: boolean; resolve: (v: boolean) => void } | null;

const FeedbackCtx = createContext<{
  success: (text: string) => void;
  error: (e: unknown) => void;
  confirm: (o: { title: string; text?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
} | null>(null);

const ERRORS: Record<string, string> = {
  invalid_credentials: "Wrong e-mail or password.",
  too_many_attempts: "Too many attempts. Please wait 15 minutes and try again.",
  too_many_requests: "Too many requests. Please wait a moment.",
  unauthorized: "Your session has expired. Please sign in again.",
  csrf_check_failed: "Security check failed. Reload the page and try again.",
  validation: "Please fill in all required fields correctly.",
  email_taken: "This e-mail address is already used by another account.",
  password_too_short: "The password must contain at least 8 characters.",
  invalid_current_password: "Your current password is not correct.",
  cannot_delete_self: "You cannot delete your own account.",
  file_type_not_allowed: "This file type is not allowed. Use JPG, PNG, WEBP, GIF, AVIF, MP4, WEBM or PDF.",
  upload_failed: "The upload failed. The file may be larger than the server limit.",
  upload_dir_not_writable: "The uploads folder is not writable on the server.",
  database_unavailable: "The database is not reachable.",
  database_not_configured: "No database is connected yet. In Vercel, open the project → Storage → connect a Neon Postgres database, then redeploy.",
  setup_required: "No admin account exists yet. In Vercel → Settings → Environment Variables, add ADMIN_EMAIL and ADMIN_PASSWORD, then redeploy.",
  storage_not_configured: "File uploads are not set up. In Vercel, open the project → Storage → connect a Blob store, then redeploy.",
  file_too_large: "This file is too large.",
  not_found: "This item no longer exists.",
  server_error: "Server error. Please try again.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const code = String(e.data?.error || "");
    if (code === "validation" && e.data?.reason === "reserved") {
      return "This URL is already used by a section of the website. Choose another URL slug.";
    }
    const base = ERRORS[code] || (code ? code.replace(/_/g, " ") : `Request failed (HTTP ${e.status}).`);
    const field = e.data?.field ? ` (${String(e.data.field).replace(/_(en|fr|ar)$/, " – $1").replace(/_/g, " ")})` : "";
    return base + field;
  }
  if (e instanceof Error) return e.message === "Failed to fetch" ? "Network error. Check your connection." : e.message;
  return "Something went wrong.";
}

export function FeedbackProvider({ children, onUnauthorized }: { children: ReactNode; onUnauthorized?: () => void }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const seq = useRef(0);

  const push = useCallback((tone: Toast["tone"], text: string) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3200);
  }, []);

  const value = {
    success: (text: string) => push("success", text),
    error: (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) onUnauthorized?.();
      push("error", errorMessage(e));
    },
    confirm: (o: { title: string; text?: string; confirmLabel?: string; danger?: boolean }) => new Promise<boolean>((resolve) => setConfirmState({ ...o, resolve })),
  };

  const closeConfirm = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };

  return (
    <FeedbackCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[200] flex flex-col items-center gap-2 px-4 sm:items-end sm:pe-6">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={cn(
                "pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-xl",
                t.tone === "success" ? "bg-ink text-white" : "bg-brand text-white",
              )}
              role="status"
            >
              <Icon name={t.tone === "success" ? "check" : "x"} className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Modal
        open={!!confirmState}
        onClose={() => closeConfirm(false)}
        title={confirmState?.title}
        size="sm"
        footer={
          <>
            <Button onClick={() => closeConfirm(false)}>Cancel</Button>
            <Button variant={confirmState?.danger ? "primary" : "dark"} onClick={() => closeConfirm(true)} autoFocus>
              {confirmState?.confirmLabel || "Confirm"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink/65">{confirmState?.text}</p>
      </Modal>
    </FeedbackCtx.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("FeedbackProvider missing");
  return ctx;
}

/* ------------------------------------------------------------------ hooks */

/** Load JSON from the admin API with loading / error state. */
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState<unknown>(null);
  const fb = useFeedback();
  const fbRef = useRef(fb);
  fbRef.current = fb;

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError(e);
      fbRef.current.error(e);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, setData, loading, error, reload };
}

/** Warn before leaving the page with unsaved changes. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
}

/** Sticky bar shown at the bottom when a form has unsaved changes. */
export function SaveBar({ dirty, saving, onSave, onReset, label = "You have unsaved changes" }: { dirty: boolean; saving: boolean; onSave: () => void; onReset?: () => void; label?: string }) {
  return (
    <AnimatePresence>
      {dirty && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="sticky bottom-4 z-40 mt-8 flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl sm:px-5"
        >
          <span className="flex items-center gap-2 text-sm">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand" /> {label}
          </span>
          <div className="flex gap-2">
            {onReset && (
              <button type="button" onClick={onReset} className="h-9 rounded-lg px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white">
                Discard
              </button>
            )}
            <Button variant="primary" loading={saving} onClick={onSave} icon="check" className="h-9">
              Save changes
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function formatDate(s?: string | null, withTime = true) {
  if (!s) return "—";
  const d = new Date(s.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

export function formatBytes(n: number) {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
