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
  type ComponentProps,
} from "react";
import { Link } from "react-router";
import { api, ApiError } from "../lib/api";
import type { Lang } from "../lib/types";
import { GRIP, useDragDown } from "../lib/drag-down";
import { useMove } from "../lib/motion";
import { swipeAway } from "../lib/swipe-away";
import { cn } from "../lib/utils";
import { PhoneInput, type PhoneInputProps } from "../components/PhoneInput";
import { ClearSearch } from "../components/ClearSearch";
import { Spokes } from "../components/Spokes";
import { tr, trNode, uiLang, uiLocale } from "./i18n";
import { Icon } from "./icons";

export const ADMIN_LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "fr", label: "Français", short: "FR" },
  { code: "ar", label: "العربية", short: "AR" },
];

/* ------------------------------------------------------------------ icons */

export { Icon } from "./icons";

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
        variant === "secondary" && "border border-fg/10 bg-surface text-fg hover:border-brand/30 hover:bg-brand/10",
        variant === "ghost" && "text-fg/70 hover:bg-brand/10 hover:text-fg",
        variant === "danger" && "border border-brand/20 bg-surface text-brand-600 hover:bg-brand hover:text-white",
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
      title={tr(label)}
      aria-label={tr(label)}
      {...rest}
      className={cn("grid h-8 w-8 place-items-center rounded-full text-fg/55 transition-colors hover:bg-brand/10 hover:text-fg disabled:opacity-30", className)}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return <Spokes className={className} />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-sm text-fg/50">
      <Spinner /> {tr(label)}
    </div>
  );
}

export function Empty({ icon = "inbox", title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-fg/10 px-6 py-16 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-fg/[0.04] text-fg/40">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <p className="font-semibold">{tr(title)}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-fg/50">{tr(text)}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "red" | "green" | "amber" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tone === "neutral" && "bg-fg/[0.06] text-fg/60",
        tone === "red" && "bg-brand/10 text-brand-600",
        tone === "green" && "bg-emerald-500/10 text-emerald-700",
        tone === "amber" && "bg-amber-500/15 text-amber-700",
      )}
    >
      {trNode(children)}
    </span>
  );
}

/* ------------------------------------------------------------------ layout */

export function PageHeader({ title, description, actions, back }: { title: string; description?: string; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link to={back} className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg/50 hover:text-fg">
            <Icon name="back" className="h-4 w-4" /> {tr("Back")}
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{tr(title)}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-fg/55">{tr(description)}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, actions, children, className, padded = true }: { title?: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn("rounded-2xl border border-fg/[0.07] bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-fg/[0.06] px-5 py-4 sm:px-6">
          <div>
            {title && <h2 className="font-semibold">{tr(title)}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-fg/50">{tr(description)}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? "p-5 sm:p-6" : ""}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ fields */

export function Field({ label, hint, required, children, className, htmlFor, action }: { label?: ReactNode; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string; htmlFor?: string; action?: ReactNode }) {
  const labelEl = label && (
    <label htmlFor={htmlFor} className={cn("block text-[13px] font-medium text-fg/75", action ? "min-w-0 flex-1" : "mb-1.5")}>
      {trNode(label)}
      {required && <span className="ms-0.5 text-brand">*</span>}
    </label>
  );
  return (
    <div className={cn("min-w-0", className)}>
      {action ? (
        <div className="mb-1.5 flex min-h-[26px] items-center gap-2">
          {labelEl || <span className="flex-1" />}
          {action}
        </div>
      ) : (
        labelEl
      )}
      {children}
      {hint && <p className="mt-1.5 text-xs text-fg/45">{trNode(hint)}</p>}
    </div>
  );
}

const inputBase =
  "w-full rounded-lg border border-fg/[0.12] bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] placeholder:text-fg/30 focus:border-brand focus:shadow-[0_0_0_3px_rgba(237,33,35,0.12)] disabled:bg-fg/[0.03]";

/** `cn` does not merge Tailwind classes: drop the default `w-full` when the caller sets its own width. */
const sized = (className?: string) => (className && /(^|\s)w-/.test(className) ? inputBase.replace("w-full ", "") : inputBase);

export function Input({ className, dir, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} dir={dir} className={cn(sized(className), "h-10", dir === "rtl" && "font-arabic", className)} />;
}

/** Every search field of the admin: the magnifier, and a × that empties it. `className` is for the whole field, `inputClassName` for the input. */
export function SearchInput({ value, onChange, placeholder = "Rechercher…", className, inputClassName, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & { value: string; onChange: (v: string) => void; inputClassName?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg/35" />
      <Input {...rest} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={tr(placeholder)} className={cn("pe-10 ps-9", inputClassName)} />
      <ClearSearch value={value} onClear={() => onChange("")} lang={uiLang()} className="absolute inset-y-0 end-0 w-10" />
    </div>
  );
}

/** Phone number with the country prefix. The country is Morocco until another one is picked. */
export function PhoneField({ className, ...rest }: Omit<PhoneInputProps, "lang">) {
  return <PhoneInput autoComplete="off" {...rest} lang={uiLang()} className={cn(inputBase, "h-10 focus-within:border-brand focus-within:shadow-[0_0_0_3px_rgba(237,33,35,0.12)]", className)} />;
}

export function Textarea({ className, dir, rows = 4, ...rest }: ComponentProps<"textarea">) {
  return <textarea {...rest} dir={dir} rows={rows} className={cn(inputBase, "resize-y py-2.5 leading-relaxed", dir === "rtl" && "font-arabic", className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn(sized(className), "h-10 appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pe-9 rtl:bg-[left_10px_center]", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")" }}>
      {children}
    </select>
  );
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pe-10" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 end-0 grid w-10 place-items-center text-fg/40 hover:text-fg" aria-label={show ? tr("Hide password") : tr("Show password")}>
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
        className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-fg/15")}
      >
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[inset-inline-start]", checked ? "start-[18px]" : "start-0.5")} />
      </button>
      <span>
        <span className="block text-sm font-medium">{trNode(label)}</span>
        {hint && <span className="block text-xs text-fg/45">{trNode(hint)}</span>}
      </span>
    </label>
  );
}

/** Language tabs used by every translated form. `missing` shows how many fields are empty per language. */
/** `extra`: languages the website does not have (Darija, for the chat assistant). */
export function LangTabs<T extends string = Lang>({ value, onChange, missing, extra = [] }: { value: T; onChange: (l: T) => void; missing?: Partial<Record<T, number>>; extra?: { code: T; label: string }[] }) {
  const tabs = [...(ADMIN_LANGS as unknown as { code: T; label: string }[]), ...extra];
  return (
    <div className="inline-flex rounded-xl bg-fg/[0.05] p-1" role="tablist">
      {tabs.map((l) => (
        <button
          key={l.code}
          type="button"
          role="tab"
          aria-selected={value === l.code}
          onClick={() => onChange(l.code)}
          className={cn(
            "relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors",
            value === l.code ? "bg-surface text-fg shadow-sm" : "text-fg/55 hover:text-fg",
          )}
        >
          <span className={/^ar/.test(l.code) ? "font-arabic" : ""}>{l.label}</span>
          {!!missing?.[l.code] && (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber-400/25 px-1 text-[10px] font-bold text-amber-800" title={tr("{n} empty field(s)", { n: missing[l.code] ?? 0 })}>
              {missing[l.code]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ modal */

type ModalProps = { onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl"; /** In the middle of the screen on phones too: a question, not a form. */ center?: boolean };

export function Modal({ open, ...p }: ModalProps & { open: boolean }) {
  return open ? <ModalBox {...p} /> : null;
}

function ModalBox({ onClose, title, children, footer, size = "md", center }: ModalProps) {
  const root = useMove<HTMLDivElement>();
  const panel = useRef<HTMLDivElement>(null);
  useDragDown(panel, onClose, !center);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div ref={root} data-fit="" className={cn("fixed inset-0 z-[100] flex justify-center sm:items-center sm:p-6", center ? "items-center p-5" : "items-end p-0")}>
      <div data-move="fade" className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panel}
        data-move="up"
        data-dialog={center ? "center" : ""}
        role="dialog"
        aria-modal="true"
        className={cn(
          "relative flex max-h-[92vh] w-full flex-col overflow-hidden bg-surface shadow-2xl",
          center ? "rounded-2xl" : "rounded-t-2xl sm:rounded-2xl",
          size === "sm" && "sm:max-w-md",
          size === "md" && "sm:max-w-xl",
          size === "lg" && "sm:max-w-3xl",
          size === "xl" && "sm:max-w-6xl",
        )}
      >
        <header className={cn("flex items-center justify-between gap-4 border-b border-fg/[0.06] px-5 py-4", !center && GRIP)}>
          <h3 className="font-semibold">{trNode(title)}</h3>
          <IconButton icon="x" label={tr("Close")} onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-fg/[0.06] bg-fg/[0.015] px-5 py-3">{footer}</footer>}
      </div>
    </div>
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
  email_exists: "Cette boîte @psiprod.com existe déjà. Choisissez une autre adresse.",
  password_too_short: "The password must contain at least 8 characters.",
  invalid_current_password: "Your current password is not correct.",
  cannot_delete_self: "You cannot delete your own account.",
  file_type_not_allowed: "This file type is not allowed. Use JPG, PNG, WEBP, GIF, AVIF, MP4, WEBM or PDF.",
  upload_failed: "The upload failed. The file may be larger than the server limit.",
  upload_dir_not_writable: "The uploads folder is not writable on the server.",
  database_unavailable: "The database is not reachable.",
  database_not_configured: "No database is connected yet. In Vercel, open the project → Storage → connect a Neon Postgres database, then redeploy.",
  setup_required: "No admin account exists yet. In Vercel → Settings → Environment Variables, add ADMIN_EMAIL and ADMIN_PASSWORD, then redeploy.",
  storage_not_configured: "Aucun stockage de fichiers n'est connecté. Sur Vercel : projet → Storage → connectez un Blob store ou un stockage S3 compatible, puis redéployez. Le bouton « Tester le stockage » de la médiathèque indique ce qui manque.",
  storage_upload_failed: "Le stockage a refusé le fichier. Ouvrez « Tester le stockage » dans la médiathèque pour voir le détail.",
  storage_bucket_missing: "Aucun bucket n'est disponible dans le stockage S3. Créez-en un ou ajoutez la variable S3_BUCKET sur Vercel.",
  storage_cors: "Ce fichier dépasse 4 Mo et le stockage refuse l'envoi direct depuis le navigateur (CORS). Autorisez votre domaine dans la règle CORS du bucket ou réduisez le fichier.",
  file_too_large: "This file is too large.",
  not_found: "This item no longer exists.",
  forbidden: "Your role does not give access to this section.",
  last_admin: "At least one user must keep the Administrator role.",
  duplicate_number: "Ce numéro de document existe déjà. Choisissez-en un autre.",
  mail_not_configured: "L'envoi d'e-mails n'est pas configuré (variables SMTP_* sur Vercel).",
  client_required: "Choisissez un client.",
  supplier_required: "Choisissez un fournisseur.",
  invalid_lines: "Ajoutez au moins une ligne (article ou prestation).",
  amount_exceeds_balance: "Le montant dépasse le reste à payer.",
  invalid_amount: "Saisissez un montant supérieur à zéro.",
  not_payable: "Ce document ne peut pas recevoir de paiement (brouillon ou annulé).",
  has_payments: "Ce document a des paiements enregistrés. Supprimez-les d'abord.",
  in_use: "Ce document est lié à d'autres documents (avoirs…).",
  not_convertible: "Cette conversion n'est pas possible pour ce document.",
  already_invoiced: "Ce bon de livraison est déjà facturé.",
  mixed_clients: "Les bons de livraison sélectionnés doivent appartenir au même client.",
  mixed_currencies: "Les bons de livraison sélectionnés doivent être dans la même devise.",
  nothing_selected: "Sélectionnez au moins un élément.",
  invalid_email: "Adresse e-mail invalide.",
  invalid_attachment: "La pièce jointe PDF est invalide ou trop lourde.",
  invalid_quantity: "Quantité invalide.",
  field_required: "Champ obligatoire manquant",
  document_required: "Choisissez un document.",
  invalid_rate: "Taux invalide.",
  invalid_code: "Code incorrect. Vérifiez l'heure de votre téléphone et réessayez.",
  mfa_expired: "La vérification a expiré. Saisissez à nouveau votre mot de passe.",
  setup_expired: "La configuration a expiré. Recommencez.",
  passkey_invalid: "Face ID / clé d'accès non reconnue. Réessayez ou utilisez votre mot de passe.",
  passkey_unknown: "Aucun compte ne correspond à cette clé d'accès sur ce site.",
  passkey_exists: "Cette clé d'accès est déjà enregistrée.",
  challenge_expired: "La demande a expiré. Réessayez.",
  bad_origin: "Adresse du site non reconnue pour les clés d'accès.",
  passkeys_need_domain: "Face ID / clés d'accès nécessitent un nom de domaine (pas une adresse IP).",
  link_expired: "Ce lien a expiré ou a déjà été utilisé. Demandez un nouveau lien.",
  password_too_long: "Le mot de passe est trop long (200 caractères maximum).",
  cannot_change_own_role: "Vous ne pouvez pas modifier votre propre rôle.",
  "2fa_not_enabled": "La double authentification n'est pas activée.",
  ai_disabled: "L'IA gratuite n'est disponible que sur le site en ligne.",
  ai_disabled_messages: "L'assistant IA n'est pas configuré (clé ANTHROPIC_API_KEY manquante).",
  ai_no_photos: "Les photos ne sont pas lues par l’IA gratuite. Décrivez votre demande.",
  send_failed: "L’e-mail n’a pas pu être envoyé. Réessayez.",
  ai_model: "Le modèle d'IA n'est plus gratuit ou n'existe plus. Prévenez votre développeur.",
  ai_quota_day: "La limite gratuite du jour est atteinte. L'IA revient demain.",
  ai_key_invalid: "L'accès à l'IA est refusé. Prévenez votre développeur.",
  ai_busy: "L'assistant IA est très sollicité. Réessayez dans un instant.",
  ai_failed: "L'assistant IA n'a pas pu répondre. Réessayez.",
  ai_refused: "L'assistant IA a refusé cette demande. Reformulez-la.",
  ai_too_long: "Le texte demandé est trop long. Essayez sur une partie du texte.",
  ai_timeout: "L'assistant IA a mis trop de temps à répondre. Réessayez.",
  ai_unreachable: "Impossible de joindre l'assistant IA.",
  ai_empty: "Écrivez d'abord un texte dans ce champ.",
  invalid_iban: "IBAN invalide : vérifiez le format (MA + 26 chiffres) et la clé de contrôle.",
  invalid_swift: "Code SWIFT / BIC invalide (8 ou 11 caractères).",
  social_expired: "La connexion a pris trop de temps. Recommencez.",
  social_refused: "La connexion a été annulée sur le réseau social.",
  social_permissions: "Il manque une autorisation. Recommencez et cochez toutes les autorisations.",
  social_failed: "Le réseau social a refusé la connexion.",
  social_zernio_limit: "Zernio demande un paiement : les 2 comptes gratuits sont utilisés. Ajoutez une carte sur zernio.com (6 $ par compte et par mois) ou retirez un compte.",
  social_zernio_key: "Zernio n’accepte pas cette clé. Copiez-la à nouveau en entier, ou créez-en une autre.",
  social_not_removed: "Le compte n’a pas pu être fermé chez Zernio. Réessayez dans un instant.",
  social_nothing: "Aucun compte trouvé. Vérifiez que vous êtes administrateur de la page ou de la chaîne.",
  social_not_configured: "Ce réseau n’est pas encore configuré sur Vercel.",
  social_file: "Ce fichier n’est pas accepté. Choisissez une photo ou une vidéo MP4 de la médiathèque.",
  social_app_keys: "Ces clés ne sont pas acceptées. Copiez-les à nouveau en entier.",
  social_client_gone: "Ce client n’existe plus. Choisissez-en un autre.",
  social_client_exists: "Ce client existe déjà.",
  social_client_accounts: "Retirez d’abord les comptes de ce client, dans l’onglet Comptes.",
  social_client_busy: "Ce client a encore des publications programmées. Supprimez-les d’abord.",
  social_other_client: "Un des comptes choisis appartient à un autre client. Rien n’a été publié.",
  social_no_account: "Choisissez au moins un compte.",
  social_problems: "Un réseau n’accepte pas cette publication. Voyez les points signalés.",
  social_time: "Choisissez une date à venir, dans moins d’un an.",
  social_empty: "Écrivez un texte ou ajoutez une photo.",
  social_already_out: "Cette publication est déjà partie : elle ne peut plus être modifiée.",
  code_taken: "This code already exists. Choose another one.",
  coupon_in_use: "This coupon is used by a booking. Turn it off instead of deleting it.",
  coupon_invalid: "This coupon is not valid any more.",
  amount_required: "Set the price of the booking first.",
  quote_not_sent: "The quote is saved, but the e-mail could not be sent. Try again in a moment.",
  chat_taken: "A colleague already has this chat. Take it over to answer.",
  audio_not_supported: "This recording cannot be read. Try again, or use another browser.",
  order_closed: "This booking is closed: its price and status cannot change any more.",
  offer_already_used: "This offer has already been used.",
  too_many_recipients: "Too many recipients at once.",
  no_contact_mailbox: "The mailbox contact@psiprod.com does not exist or is turned off. Create it in Mail accounts first.",
  crm_contact_exists: "Un contact porte déjà cette adresse e-mail.",
  crm_stage_used: "Cette étape contient des affaires : déplacez-les d’abord.",
  crm_stage_needed: "Gardez au moins une étape en cours, ainsi que « Gagné » et « Perdu ».",
  acc_before_start: "Cette date est avant le début de la comptabilité.",
  acc_closed: "Ce mois est clôturé. Choisissez une date dans un mois ouvert.",
  acc_unknown_account: "Ce compte n’est pas dans le plan comptable.",
  acc_two_lines: "Une écriture a au moins deux lignes.",
  acc_unbalanced: "Le total des débits doit être égal au total des crédits.",
  acc_vat_entry: "Cette écriture vient d’une déclaration de TVA : annulez la déclaration.",
  acc_dates: "Dates invalides.",
  acc_vat_order: "Déclarez les périodes dans l’ordre.",
  acc_vat_early: "Cette période n’est pas terminée.",
  acc_vat_changed: "Les montants ont changé entre-temps. Vérifiez-les, puis recommencez.",
  acc_vat_paid: "Il n’y a rien à payer pour cette déclaration.",
  acc_vat_last: "Seule la dernière déclaration peut être annulée.",
  acc_tax_entry: "Cette écriture vient d’un paiement à l’État, du calcul de l’impôt ou de l’affectation du résultat : annulez-la à cet endroit.",
  acc_year_open: "L’année n’est pas terminée.",
  acc_meeting_date: "Indiquez la date d’approbation des comptes : après la fin de l’exercice et au plus tard aujourd’hui.",
  acc_no_allocation: "Rien à affecter : le résultat reste en report à nouveau.",
  acc_no_tax: "Aucun impôt à comptabiliser.",
  acc_payroll_off: "Activez d’abord « Comptabiliser les bulletins de paie » dans les réglages comptables.",
  acc_bds_file: "Ce fichier n’est pas le fichier préétabli de Damancom.",
  acc_bds_month: "Ce fichier préétabli concerne un autre mois.",
  acc_bds_company: "Ce fichier préétabli porte un autre numéro d’affiliation que celui de l’entreprise.",
  acc_bds_numbers: "Un salarié n’a pas de numéro CNSS à 9 chiffres sur son bulletin.",
  acc_month_open: "Ce mois n’est pas terminé ou pas clôturé.",
  server_error: "Server error. Please try again.",
};

/** Message of an API error code. */
export const errorText = (code: string) => (ERRORS[code] ? tr(ERRORS[code]) : code.replace(/_/g, " "));

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const code = String(e.data?.error || "");
    if (code === "validation" && e.data?.reason === "reserved") {
      return tr("This URL is already used by a section of the website. Choose another URL slug.");
    }
    const base = ERRORS[code] ? tr(ERRORS[code]) : code ? code.replace(/_/g, " ") : tr("Request failed (HTTP {status}).", { status: e.status });
    const field = e.data?.field ? ` (${String(e.data.field).replace(/_(en|fr|ar)$/, " – $1").replace(/_/g, " ")})` : "";
    // What the network itself said.
    const said = code === "social_failed" && e.data?.detail ? ` (${String(e.data.detail)})` : "";
    return base + field + said;
  }
  if (e instanceof Error) return e.message === "Failed to fetch" ? tr("Network error. Check your connection.") : tr(e.message);
  return tr("Something went wrong.");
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
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[200] flex flex-col items-center gap-2 px-4">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className={cn(
                "pointer-events-auto flex max-w-sm cursor-pointer items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-xl",
                t.tone === "success" ? "bg-ink text-white" : "bg-brand text-white",
              )}
              role="status"
              {...swipeAway(() => setToasts((all) => all.filter((x) => x.id !== t.id)), { tap: true })}
            >
              <Icon name={t.tone === "success" ? "check" : "x"} className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{tr(t.text)}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Modal
        open={!!confirmState}
        onClose={() => closeConfirm(false)}
        title={confirmState ? tr(confirmState.title) : ""}
        size="sm"
        center
        footer={
          <>
            <Button onClick={() => closeConfirm(false)}>{tr("Cancel")}</Button>
            <Button variant={confirmState?.danger ? "primary" : "dark"} onClick={() => closeConfirm(true)} autoFocus>
              {tr(confirmState?.confirmLabel || "Confirm")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg/65">{confirmState?.text ? tr(confirmState.text) : null}</p>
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

let unsavedForms = 0;
/** Is a form of the current page holding unsaved changes? (checked before switching the interface language) */
export const hasUnsavedChanges = () => unsavedForms > 0;

/** Warn before leaving the page with unsaved changes. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    unsavedForms++;
    const release = () => {
      unsavedForms = Math.max(0, unsavedForms - 1);
    };
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => {
      release();
      window.removeEventListener("beforeunload", h);
    };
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
          className="sticky bottom-4 z-40 mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl sm:px-5"
        >
          <span className="flex items-center gap-2 text-sm">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand" /> {tr(label)}
          </span>
          <div className="flex gap-2">
            {onReset && (
              <button type="button" onClick={onReset} className="h-9 rounded-lg px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white">
                {tr("Discard")}
              </button>
            )}
            <Button variant="primary" loading={saving} onClick={onSave} icon="check" className="h-9">
              {tr("Save changes")}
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
  return d.toLocaleString(uiLocale(), { day: "2-digit", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

export function formatBytes(n: number) {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
