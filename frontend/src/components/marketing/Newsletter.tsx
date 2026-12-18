import { useState, type FormEvent } from "react";
import { useLocation } from "react-router";
import { ApiError, api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import { cn } from "../../lib/utils";
import { ArrowUpRight } from "../Icons";

type State = "idle" | "sending" | "done" | "already" | "error";

/** Newsletter sign-up (footer). Hidden when turned off in Admin → Marketing tools. */
export function NewsletterBand({ className = "" }: { className?: string }) {
  const { t, lang } = useI18n();
  const { settings } = useSiteData();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [trap, setTrap] = useState("");
  const [state, setState] = useState<State>("idle");
  if (settings.marketing?.newsletter === false) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setState("error");
      return;
    }
    setState("sending");
    try {
      const r = await api<{ ok: boolean; already?: boolean }>("newsletter", { method: "POST", json: { email: email.trim(), lang, source: "footer", path: location.pathname, website: trap } });
      setState(r.already ? "already" : "done");
      if (!r.already) window.psiTrack?.("newsletter");
      setEmail("");
    } catch (err) {
      setState(err instanceof ApiError && err.status === 429 ? "already" : "error");
    }
  };

  const message = state === "done" ? t("newsletter.success") : state === "already" ? t("newsletter.already") : state === "error" ? t("newsletter.error") : "";

  return (
    <div className={cn("grid gap-8 rounded-[28px] border border-white/10 bg-white/[0.03] p-7 sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-16", className)}>
      <div>
        <h3 className="display text-[clamp(1.8rem,3.2vw,2.8rem)]">{t("newsletter.title")}</h3>
        <p className="mt-3 max-w-md text-white/60">{t("newsletter.text")}</p>
      </div>
      <form onSubmit={submit} noValidate>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="newsletter-email">
            {t("newsletter.placeholder")}
          </label>
          <input
            id="newsletter-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (state === "error") setState("idle");
            }}
            placeholder={t("newsletter.placeholder")}
            aria-invalid={state === "error"}
            aria-describedby="newsletter-msg"
            className={cn(
              "h-14 min-w-0 flex-1 rounded-full border bg-transparent px-6 text-white outline-none transition-colors placeholder:text-white/35 focus:border-white/60 rtl:text-right",
              state === "error" ? "border-brand" : "border-white/20",
            )}
          />
          {/* Honeypot: invisible to people, filled in by bots. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} className="hidden" aria-hidden="true" />
          <button type="submit" disabled={state === "sending"} className="btn btn-primary group h-14 justify-center px-7 disabled:opacity-60">
            {t("newsletter.button")}
            <ArrowUpRight className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45 rtl:-scale-x-100" />
          </button>
        </div>
        <p id="newsletter-msg" role="status" className={cn("mt-3 min-h-5 text-sm", state === "error" ? "text-brand-300" : state === "done" || state === "already" ? "text-emerald-400" : "text-white/40")}>
          {message || t("newsletter.consent")}
        </p>
      </form>
    </div>
  );
}
