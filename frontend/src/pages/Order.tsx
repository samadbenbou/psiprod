import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router";
import { PageHero, useTitle } from "../components/Common";
import { Countdown } from "../components/marketing/Countdown";
import { CouponBox, type CouponError } from "../components/marketing/CouponBox";
import { closePopupForGood, fill, forgetInvite, isEmail, moneyMad, offText, openReferral, readInvite } from "../components/marketing/offers";
import { PHONE_FIELD, PhoneInput } from "../components/PhoneInput";
import { ApiError, api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { isPhone } from "../lib/phone";
import { useSiteData } from "../lib/site";
import { cn } from "../lib/utils";

type Quote = {
  subtotal: number | null;
  discount: number;
  total: number | null;
  offer: { source: "coupon" | "referral"; type: string; value: number; code: string; /** Seconds before it expires; null = never. */ left?: number | null; /** The same moment on this device's clock. */ until?: number } | null;
};
const timed = (q: Quote): Quote => (q.offer?.left ? { ...q, offer: { ...q.offer, until: Date.now() + q.offer.left * 1000 } } : q);
type Booked = { id: number; service: string; total: number | null; /** The quote is being e-mailed. */ quoted?: boolean };

const COUPON_ERROR = /^(coupon_|offer_already_used)/;

/** Book a service online, with a promo code or a friend's invitation. Every price shown comes from the server. */
export default function Order() {
  const { t, tf, lang, path } = useI18n();
  const { services, settings } = useSiteData();
  const [params] = useSearchParams();
  useTitle(t("meta.order.title"));
  const [serviceId, setServiceId] = useState(() => services.find((s) => s.slug === params.get("service"))?.id ?? 0);
  const [form, setForm] = useState({ name: "", email: "", phone: "", company: "", preferred_date: "", message: "", website: "" });
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const [coupon, setCoupon] = useState(() => (params.get("coupon") || "").trim().toUpperCase());
  const [couponError, setCouponError] = useState<CouponError | null>(null);
  const [invite] = useState(() => readInvite()?.code ?? "");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "error" | "changed" | "many">("idle");
  const [booked, setBooked] = useState<Booked | null>(null);
  const top = useRef<HTMLDivElement>(null);

  // The offer depends on who books: check again once the address or the phone is complete.
  const email = isEmail(form.email) ? form.email.trim() : "";
  const phone = isPhone(form.phone) ? form.phone : "";
  useEffect(() => {
    if (!serviceId) return;
    let alive = true;
    setChecking(true);
    const timer = window.setTimeout(async () => {
      const check = (code: string) => api<Quote>("orders/check", { method: "POST", json: { service_id: serviceId, coupon: code, invite, email, phone } });
      try {
        const q = await check(coupon);
        if (!alive) return;
        setQuote(timed(q));
        if (coupon) setCouponError(null);
      } catch (e) {
        if (!alive) return;
        const code = e instanceof ApiError ? String(e.data.error) : "";
        if (code === "coupon_other_email" && !email) {
          // A personal code waits for the address it was sent to; until then the normal price is shown.
          setCouponError({ code: "needs_email" });
          const q = await check("").catch(() => null);
          if (alive && q) setQuote(q);
        } else if (coupon && (COUPON_ERROR.test(code) || code === "too_many_requests")) {
          // Without the code, the check runs again and shows the normal price.
          setCouponError({ code, min: e instanceof ApiError ? Number(e.data.min_order ?? 0) : 0 });
          setCoupon("");
        }
      } finally {
        if (alive) setChecking(false);
      }
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [serviceId, coupon, invite, email, phone]);

  if (!settings.promo?.orders) return <Navigate to={path("/contact")} replace />;

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: false }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === "sending" || checking) return;
    const bad = { service_id: !serviceId, name: form.name.trim().length < 2, email: !email, phone: !phone };
    setErrors(bad);
    if (Object.values(bad).some(Boolean) || !quote) {
      if (bad.service_id) top.current?.scrollIntoView({ block: "center" });
      return;
    }
    setStatus("sending");
    try {
      const r = await api<{ order: Booked }>("orders", { method: "POST", json: { ...form, service_id: serviceId, coupon, invite, lang, seen: { total: quote.total, source: quote.offer?.source ?? "" } } });
      window.psiTrack?.("order", { value: quote.total ?? undefined, currency: "MAD" });
      closePopupForGood();
      forgetInvite();
      setBooked(r.order);
      window.setTimeout(() => top.current?.scrollIntoView({ block: "center" }), 50);
    } catch (err) {
      const code = err instanceof ApiError ? String(err.data.error) : "";
      setStatus("error");
      if (!(err instanceof ApiError)) return;
      if (code === "price_changed") {
        setQuote(timed(err.data.quote as Quote));
        setStatus("changed");
      } else if (COUPON_ERROR.test(code) && coupon) {
        setCouponError({ code, min: Number(err.data.min_order ?? 0) });
        setCoupon("");
        setStatus("changed");
      } else if (err.status === 429) setStatus("many");
      else if (err.status === 422 && err.data.fields) {
        setErrors(err.data.fields as Record<string, string>);
        setStatus("idle");
      }
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const field = (name: "name" | "email" | "company", label: string, type: string, autoComplete: string, required = true) => (
    <label className="block">
      <span className="text-sm text-white/50">
        {label}
        {required && <span className="text-brand"> *</span>}
      </span>
      <input name={name} type={type} dir={type === "text" ? undefined : "ltr"} autoComplete={autoComplete} value={form[name]} onChange={(e) => set(name, e.target.value)} aria-invalid={!!errors[name]} className={cn("field rtl:text-right", !!errors[name] && "field-error")} />
      {!!errors[name] && <span className="mt-2 block text-sm text-brand-300">{t("contact.form.invalid")}</span>}
    </label>
  );
  const service = services.find((s) => s.id === serviceId);
  const offer = quote?.offer;
  const off = offer ? offText(offer.type, offer.value, lang) : "";

  return (
    <>
      <PageHero label={t("nav.services")} title={t("order.title")} text={t("order.text")} />
      <div ref={top} />
      {booked ? (
        <section className="container-x pb-28 sm:pb-36" role="status">
          <div className="max-w-2xl rounded-[28px] border border-white/10 bg-ink-2 p-8 sm:p-12">
            <h2 className="display text-[clamp(2rem,5vw,3.6rem)]">{t("order.success")}</h2>
            <p className="mt-6 text-lg leading-relaxed text-white/70">{booked.quoted ? fill(t("order.success_quote"), { email }) : t("order.success_text")}</p>
            <p className="mt-6 font-semibold">
              <span dir="ltr">#{booked.id}</span> · {booked.service} · {booked.total === null ? t("order.on_quote") : moneyMad(booked.total, lang)}
            </p>
            {settings.promo.referral && (
              <button type="button" onClick={openReferral} className="btn btn-primary mt-8 whitespace-normal">
                {fill(t("referral.title"), { reward: `${settings.promo.referral.reward_percent}%` })}
              </button>
            )}
          </div>
        </section>
      ) : (
        <form onSubmit={submit} noValidate className="container-x grid grid-cols-1 gap-14 pb-28 sm:pb-36 lg:grid-cols-[1.5fr_1fr] lg:gap-24">
          <div>
            <fieldset className="min-w-0">
              <legend className="mb-4 text-sm text-white/50">
                {t("order.service")}
                <span className="text-brand"> *</span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {services.map((s) => (
                  <label key={s.id} className={cn("relative flex cursor-pointer items-center justify-between gap-4 rounded-[18px] border px-5 py-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-brand", serviceId === s.id ? "border-brand bg-brand/15" : errors.service_id ? "border-brand/60" : "border-white/15 hover:border-white/50")}>
                    <input
                      type="radio"
                      name="service"
                      checked={serviceId === s.id}
                      onChange={() => {
                        setServiceId(s.id);
                        setCouponError(null);
                        setErrors((e) => ({ ...e, service_id: false }));
                      }}
                      className="sr-only"
                    />
                    <span className="min-w-0 font-medium">{tf(s, "title")}</span>
                    <span className="shrink-0 text-sm text-white/55">{s.online_price ? moneyMad(s.online_price, lang) : t("order.on_quote")}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-12 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              {field("name", t("contact.form.name"), "text", "name")}
              {field("email", t("contact.form.email"), "email", "email")}
              <div>
                <label htmlFor="order-phone" className="text-sm text-white/50">
                  {t("order.phone")}
                  <span className="text-brand"> *</span>
                </label>
                <PhoneInput id="order-phone" country="auto" lang={lang} required value={form.phone} onChange={(v) => set("phone", v)} invalid={!!errors.phone} className={cn(PHONE_FIELD, !!errors.phone && "field-error")} inputClassName="text-lg" />
                {!!errors.phone && <span className="mt-2 block text-sm text-brand-300">{t("contact.form.invalid")}</span>}
              </div>
              {field("company", t("contact.form.company"), "text", "organization", false)}
              <label className="block">
                <span className="text-sm text-white/50">{t("order.date")}</span>
                <input type="date" min={today} value={form.preferred_date} onChange={(e) => set("preferred_date", e.target.value)} className="field [color-scheme:dark]" />
              </label>
            </div>
            <label className="mt-6 block">
              <span className="text-sm text-white/50">{t("order.message")}</span>
              <textarea rows={4} value={form.message} maxLength={5000} onChange={(e) => set("message", e.target.value)} className="field resize-none" />
            </label>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set("website", e.target.value)} className="hidden" aria-hidden="true" />
          </div>

          <aside className="rounded-[26px] border border-white/10 bg-ink-2 p-7 sm:p-9 lg:sticky lg:top-32 lg:self-start">
            <h2 className="text-2xl font-semibold">{t("order.summary")}</h2>
            <dl className={cn("mt-6 space-y-3 transition-opacity", checking && "opacity-50")} aria-live="polite">
              <Row label={t("order.service")} value={service ? tf(service, "title") : "—"} />
              {quote && service && (
                <>
                  <Row label={t("order.price")} value={quote.subtotal === null ? t("order.on_quote") : moneyMad(quote.subtotal, lang)} />
                  {offer && <Row label={`${offer.source === "referral" ? t("referral.applied") : t("order.discount")} (${off})`} value={quote.subtotal === null ? off : `− ${moneyMad(quote.discount, lang)}`} green />}
                  {quote.total !== null && (
                    <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-4">
                      <dt className="font-semibold">{t("order.total")}</dt>
                      <dd className="text-2xl font-bold">{moneyMad(quote.total, lang)}</dd>
                    </div>
                  )}
                </>
              )}
            </dl>
            {!!offer?.until && <Countdown until={offer.until} className="mt-6" />}
            {offer && quote?.subtotal === null && <p className="mt-4 text-sm text-white/55">{t("order.on_quote_note")}</p>}
            {offer?.source === "coupon" && !!quote?.subtotal && <p className="mt-4 text-sm text-white/55">{t("order.quote_note")}</p>}
            <div className="mt-7 border-t border-white/10 pt-6">
              <CouponBox
                initial={coupon}
                applied={offer?.source === "coupon" && !checking ? offer.code : ""}
                busy={checking || !serviceId}
                error={couponError}
                replaces={offer?.source === "referral"}
                onApply={(c) => {
                  setCouponError(null);
                  setCoupon(c);
                }}
                onRemove={() => setCoupon("")}
              />
            </div>
            {(status === "error" || status === "changed" || status === "many") && (
              <p role="alert" className="mt-5 text-sm text-brand-300">
                {t(status === "changed" ? "order.price_changed" : status === "many" ? "coupon.error.many" : "contact.form.error")}
              </p>
            )}
            <button type="submit" disabled={status === "sending" || checking} className="btn btn-primary mt-7 w-full disabled:opacity-60">
              {status === "sending" ? t("contact.form.sending") : t("order.submit")}
            </button>
          </aside>
        </form>
      )}
    </>
  );
}

function Row({ label, value, green = false }: { label: string; value: string; green?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", green && "text-emerald-400")}>
      <dt className={green ? "" : "text-white/50"}>{label}</dt>
      <dd className="text-end font-medium">{value}</dd>
    </div>
  );
}
