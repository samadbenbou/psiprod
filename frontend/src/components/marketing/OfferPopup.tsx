import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { ApiError, api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { useSiteData } from "../../lib/site";
import type { PromoSettings } from "../../lib/types";
import { CopyField } from "./CopyField";
import { Dialog, inputClass } from "./Dialog";
import { closePopupForGood, copyOf, fill, isEmail, offText, popupClosed, readInvite } from "./offers";
import { readConsent } from "./tags";

type Popup = NonNullable<PromoSettings["popup"]>;

/** Offers a welcome discount for an e-mail address. Home page only, once per visitor, after the cookie choice. */
export function OfferPopup({ popup }: { popup: Popup }) {
  const { t, lang, path } = useI18n();
  const { settings } = useSiteData();
  const { pathname } = useLocation();
  const home = pathname.replace(/\/$/, "") === path();
  const cookies = !!settings.promo?.cookies.enabled;
  const [asked, setAsked] = useState(() => cookies && readConsent() === null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [trap, setTrap] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "invalid" | "failed" | "already">("idle");
  const [result, setResult] = useState<{ code: string; emailed: boolean } | null>(null);

  // Never on top of the cookie question.
  useEffect(() => {
    const done = () => setAsked(false);
    window.addEventListener("psi:consent-done", done);
    return () => window.removeEventListener("psi:consent-done", done);
  }, []);

  // A friend's invitation is a better offer, and only one discount applies to a booking.
  const waiting = home && !asked && !open;
  useEffect(() => {
    if (!waiting || popupClosed()) return;
    const show = () => {
      if (!popupClosed() && !readInvite()) setOpen(true);
    };
    // There is no pointer that leaves the page on a phone: the delay is used instead.
    const trigger = popup.trigger === "exit" && !window.matchMedia("(hover: hover)").matches ? "delay" : popup.trigger;
    if (trigger === "delay") {
      const timer = window.setTimeout(show, popup.delay_seconds * 1000);
      return () => window.clearTimeout(timer);
    }
    if (trigger === "exit") {
      const leave = (e: MouseEvent) => e.clientY <= 0 && !e.relatedTarget && show();
      document.addEventListener("mouseout", leave);
      return () => document.removeEventListener("mouseout", leave);
    }
    const scroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 0 && (window.scrollY / max) * 100 >= popup.scroll_percent) show();
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [waiting, popup]);

  const close = () => {
    closePopupForGood();
    setOpen(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    if (!isEmail(email)) return setState("invalid");
    setState("sending");
    try {
      const r = await api<{ code?: string; already?: boolean; emailed?: boolean }>("popup", { method: "POST", json: { email: email.trim(), consent, lang, website: trap } });
      closePopupForGood();
      if (r.already) return setState("already");
      setResult({ code: r.code || "", emailed: !!r.emailed });
      window.psiTrack?.("newsletter");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) return setState("already");
      setState(err instanceof ApiError && err.status === 422 ? "invalid" : "failed");
    }
  };

  const vars = { off: offText(popup.discount_type, popup.discount_value, lang) };
  const title = fill(copyOf(popup.copy, lang, "title", t("popup.title")), vars);
  return (
    <Dialog open={open} onClose={close} label={title}>
      {result ? (
        <div role="status">
          <h2 className="display pe-10 text-[2rem]">{t("popup.success")}</h2>
          <CopyField value={result.code} className="mt-6 text-xl font-bold tracking-wider" />
          <p className="mt-5 leading-relaxed text-white/65">
            {t("popup.success_text")} {result.emailed && t("popup.emailed")}
          </p>
          <Link to={`${path("/order")}?coupon=${encodeURIComponent(result.code)}`} onClick={() => setOpen(false)} className="btn btn-primary mt-7 w-full">
            {t("order.title")}
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <h2 className="display pe-10 text-[clamp(2rem,6vw,2.8rem)]">{title}</h2>
          <p className="mt-5 leading-relaxed text-white/65">{fill(copyOf(popup.copy, lang, "text", t("popup.text")), vars)}</p>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setState("idle");
            }}
            placeholder={t("newsletter.placeholder")}
            aria-label={t("newsletter.placeholder")}
            aria-invalid={state === "invalid"}
            className={`${inputClass} mt-7 rtl:text-right`}
          />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} className="hidden" aria-hidden="true" />
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-white/65">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
            {t("popup.consent")}
          </label>
          {(state === "invalid" || state === "failed" || state === "already") && (
            <p role="alert" className="mt-4 text-sm text-brand-300">
              {state === "invalid" ? t("newsletter.error") : state === "already" ? t("popup.already") : t("contact.form.error")}
            </p>
          )}
          <button type="submit" disabled={state === "sending"} className="btn btn-primary mt-6 w-full disabled:opacity-60">
            {fill(copyOf(popup.copy, lang, "button", t("popup.button")), vars)}
          </button>
          <button type="button" onClick={close} className="mt-3 w-full py-2 text-sm text-white/55 hover:text-white">
            {t("popup.dismiss")}
          </button>
        </form>
      )}
    </Dialog>
  );
}
