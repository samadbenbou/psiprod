import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import { cn } from "../../lib/utils";
import { SocialIcon } from "../Icons";

/** Share links (LinkedIn, X, Facebook, WhatsApp), copy link, and the native share sheet on phones. */
export function ShareButtons({ title, className = "", label }: { title: string; className?: string; label?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";
  const u = encodeURIComponent(url);
  const links = [
    { name: "linkedin", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { name: "x", href: `https://twitter.com/intent/tweet?url=${u}&text=${encodeURIComponent(title)}` },
    { name: "facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { name: "whatsapp", href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}` },
  ];
  const canNative = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      /* clipboard blocked */
    }
  };

  const btn = "grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-brand hover:bg-brand hover:text-white";
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {label !== "" && <span className="me-2 text-sm font-semibold uppercase tracking-[0.18em] text-white/40">{label ?? t("blog.share")}</span>}
      {links.map((l) => (
        <a key={l.name} href={l.href} target="_blank" rel="noopener noreferrer" className={btn} aria-label={`${t("blog.share")} — ${l.name === "x" ? "X" : l.name[0].toUpperCase() + l.name.slice(1)}`}>
          <SocialIcon name={l.name} className="h-4 w-4" />
        </a>
      ))}
      <button type="button" onClick={() => void copy()} className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 px-4 text-sm font-medium text-white/80 transition-colors hover:border-brand hover:bg-brand hover:text-white" aria-live="polite">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          {copied ? <path d="M5 12.5 10 17 19 7" /> : <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />}
        </svg>
        {copied ? t("blog.copied") : t("blog.copy_link")}
      </button>
      {canNative && (
        <button type="button" onClick={() => void navigator.share({ title, url }).catch(() => {})} className={cn(btn, "sm:hidden")} aria-label={t("blog.share")}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
