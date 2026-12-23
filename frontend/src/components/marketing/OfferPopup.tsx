import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import off3d from "../../assets/off-3d.webp";
import { ApiError, api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import type { PromoSettings } from "../../lib/types";
import { CopyField } from "./CopyField";
import { Dialog, inputClass } from "./Dialog";
import { closePopupForGood, closePopupIn, copyOf, fill, isEmail, offText, popupClosed, popupCode, readInvite, reopenPopup } from "./offers";

type Popup = NonNullable<PromoSettings["popup"]>;

/** The title keeps to two lines: long titles get smaller letters instead of a third line. */
function PopupTitle({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = 0;
    const fit = () => {
      width = el.clientWidth;
      for (let size = width > 420 ? 52 : 40; size >= 18; size--) {
        el.style.fontSize = `${size}px`;
        if (el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) * 2 + 1) break;
      }
    };
    fit();
    // The web font may arrive after the first measure.
    void document.fonts?.ready.then(fit);
    const seen = new ResizeObserver(() => el.clientWidth !== width && fit());
    seen.observe(el);
    return () => seen.disconnect();
  }, [children]);
  return (
    <h2 ref={ref} className="display text-balance !leading-[1.15]">
      {children}
    </h2>
  );
}

/** Offers a welcome discount for an e-mail address. Home page only, once per language. */
export function OfferPopup({ popup }: { popup: Popup }) {
  const { t, lang, dir, path } = useI18n();
  const { pathname } = useLocation();
  const home = pathname.replace(/\/$/, "") === path();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [trap, setTrap] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "invalid" | "failed" | "already" | "busy">("idle");
  const [result, setResult] = useState<{ code: string; emailed: boolean } | null>(null);

  // The team removed this person from the leads: the offer is open to them again.
  const [reopened, setReopened] = useState(false);
  useEffect(() => {
    const code = home && popupCode();
    if (!code) return;
    api<{ again: boolean }>(`popup?code=${encodeURIComponent(code)}`)
      .then((r) => {
        if (!r.again) return;
        reopenPopup();
        setReopened(true);
      })
      .catch(() => {
        /* asked again on the next visit */
      });
  }, [home]);

  // A friend's invitation is a better offer, and only one discount applies to a booking.
  // It does not wait for the cookie answer: many visitors never give one. The banner stays underneath until they do.
  const waiting = home && !open;
  useEffect(() => {
    if (!waiting || popupClosed(lang)) return;
    const show = () => {
      if (!popupClosed(lang) && !readInvite()) setOpen(true);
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
  }, [waiting, popup, lang, reopened]);

  const close = () => {
    closePopupIn(lang);
    setOpen(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    if (!isEmail(email)) return setState("invalid");
    setState("sending");
    try {
      const r = await api<{ code?: string; already?: boolean; emailed?: boolean }>("popup", { method: "POST", json: { email: email.trim(), consent, lang, website: trap } });
      if (r.already) return setState("already");
      closePopupForGood(r.code);
      setResult({ code: r.code || "", emailed: !!r.emailed });
      window.psiTrack?.("newsletter");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) return setState("already");
      if (err instanceof ApiError && err.status === 429) return setState("busy");
      setState(err instanceof ApiError && err.status === 422 ? "invalid" : "failed");
    }
  };

  const vars = { off: offText(popup.discount_type, popup.discount_value, lang) };
  const title = fill(copyOf(popup.copy, lang, "title", t("popup.title")), vars);
  return (
    <Dialog open={open} onClose={close} label={title} wide>
      {/* The picture stays on the left in every language. */}
      <div dir="ltr" className="grid bg-[radial-gradient(circle_at_20%_14%,rgba(237,33,35,0.3),transparent_45%)] md:min-h-full md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:bg-[radial-gradient(circle_at_22%_50%,rgba(237,33,35,0.32),transparent_42%)]">
        <div className="flex items-center px-7 pt-7 md:justify-center md:p-8">
          <img src={off3d} alt="" width={885} height={717} className="h-24 w-auto md:h-auto md:w-full md:max-w-[380px]" />
        </div>
        <div dir={dir} className="p-7 pt-5 md:my-auto md:py-8 md:pe-10 md:ps-4 rtl:md:pe-4 rtl:md:ps-14">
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
          <PopupTitle>{title}</PopupTitle>
          <p className="mt-3 text-[15px] leading-relaxed text-white/65">{fill(copyOf(popup.copy, lang, "text", t("popup.text")), vars)}</p>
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
            className={`${inputClass} mt-5 rtl:text-right`}
          />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} className="hidden" aria-hidden="true" />
          <label className="mt-3 flex cursor-pointer items-start gap-3 text-[13px] leading-relaxed text-white/65">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
            {t("popup.consent")}
          </label>
          {(state === "invalid" || state === "failed" || state === "already" || state === "busy") && (
            <p role="alert" className="mt-3 text-sm text-brand-300">
              {state === "invalid" ? t("newsletter.error") : state === "already" ? t("popup.already") : state === "busy" ? t("popup.too_many") : t("contact.form.error")}
            </p>
          )}
          <button type="submit" disabled={state === "sending"} className="btn btn-primary mt-4 w-full disabled:opacity-60">
            {fill(copyOf(popup.copy, lang, "button", t("popup.button")), vars)}
          </button>
          <button type="button" onClick={close} className="mt-1 w-full py-2 text-sm text-white/55 hover:text-white">
            {t("popup.dismiss")}
          </button>
        </form>
      )}
        </div>
      </div>
    </Dialog>
  );
}
