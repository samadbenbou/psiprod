import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useI18n } from "../lib/i18n";
import { useSiteData } from "../lib/site";
import { api, ApiError } from "../lib/api";
import { PageHero, SectionLabel, useTitle } from "../components/Common";
import { FadeUp } from "../components/Reveal";
import { ArrowUpRight, SOCIAL_ORDER, SocialIcon, socialLabel, Star } from "../components/Icons";
import { PHONE_FIELD, PhoneInput } from "../components/PhoneInput";
import { Magnetic } from "../components/Magnetic";
import { isPhone } from "../lib/phone";
import { cn } from "../lib/utils";

type Status = "idle" | "sending" | "sent" | "error";

export default function Contact() {
  const { t, tf, lang, path } = useI18n();
  const { settings, services } = useSiteData();
  useTitle(t("meta.contact.title"));
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [service, setService] = useState("");
  const [budget, setBudget] = useState("");
  const [phone, setPhone] = useState("");
  const budgets = t("contact.form.budget_options").split("|").map((b) => b.trim()).filter(Boolean);
  const socials = settings.socials || {};

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    const errs: Record<string, boolean> = {};
    if ((data.name || "").trim().length < 2) errs.name = true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || "")) errs.email = true;
    if (phone && !isPhone(phone)) errs.phone = true;
    if ((data.message || "").trim().length < 10) errs.message = true;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setStatus("sending");
    try {
      await api("contact", { method: "POST", json: { ...data, phone, service, budget, lang } });
      setStatus("sent");
      window.psiTrack?.("contact", { service });
      form.reset();
      setPhone("");
      setService("");
      setBudget("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const fields = (err.data.fields || {}) as Record<string, string>;
        setErrors(Object.fromEntries(Object.keys(fields).map((k) => [k, true])));
        setStatus("idle");
      } else setStatus("error");
    }
  }

  const mapSrc = settings.map_query ? `https://www.google.com/maps?q=${encodeURIComponent(settings.map_query)}&output=embed&hl=${lang}` : "";

  return (
    <>
      <PageHero label={t("contact.hero.label")} title={t("contact.hero.title")} text={t("contact.hero.text")} />

      <section className="container-x grid gap-20 pb-28 sm:pb-36 lg:grid-cols-[1.5fr_1fr] lg:gap-24">
        <FadeUp>
          <form onSubmit={submit} noValidate className="relative">
            <h2 className="mb-10 text-2xl font-semibold">{t("contact.form.title")}</h2>
            <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
              <Field name="name" label={t("contact.form.name")} error={errors.name ? t("contact.form.invalid") : ""} autoComplete="name" required />
              <Field name="email" type="email" label={t("contact.form.email")} error={errors.email ? t("contact.form.invalid") : ""} autoComplete="email" required />
              <div>
                <label htmlFor="contact-phone" className="text-sm text-white/50">
                  {t("contact.form.phone")}
                </label>
                <PhoneInput id="contact-phone" country="auto" lang={lang} value={phone} onChange={setPhone} invalid={errors.phone} className={cn(PHONE_FIELD, errors.phone && "field-error")} inputClassName="text-lg" />
                {errors.phone && <span className="mt-2 block text-sm text-brand-300">{t("contact.form.invalid")}</span>}
              </div>
              <Field name="company" label={t("contact.form.company")} autoComplete="organization" />
            </div>

            <fieldset className="mt-12">
              <legend className="mb-4 text-sm text-white/50">{t("contact.form.service")}</legend>
              <div className="flex flex-wrap gap-2">
                {services.map((s) => {
                  const label = tf(s, "title");
                  const on = service === label;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setService(on ? "" : label)}
                      aria-pressed={on}
                      className={cn("rounded-full border px-5 py-2.5 text-sm transition-colors", on ? "border-brand bg-brand text-white" : "border-white/20 text-white/75 hover:border-white")}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="mt-10">
              <legend className="mb-4 text-sm text-white/50">{t("contact.form.budget")}</legend>
              <div className="flex flex-wrap gap-2">
                {budgets.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBudget(budget === b ? "" : b)}
                    aria-pressed={budget === b}
                    className={cn("rounded-full border px-5 py-2.5 text-sm transition-colors", budget === b ? "border-white bg-white text-ink" : "border-white/20 text-white/75 hover:border-white")}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="mt-10">
              <Field name="message" label={t("contact.form.message")} error={errors.message ? t("contact.form.invalid") : ""} textarea required />
            </div>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="absolute -start-[9999px] h-0 w-0 opacity-0" aria-hidden="true" />

            <div className="mt-12 flex flex-wrap items-center gap-6">
              <Magnetic>
                <button type="submit" disabled={status === "sending"} className="btn btn-primary group !px-9 !py-5 text-base disabled:opacity-60">
                  {status === "sending" ? t("contact.form.sending") : t("contact.form.submit")}
                  <ArrowUpRight className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45" />
                </button>
              </Magnetic>
              <AnimatePresence mode="wait">
                {status === "sent" && (
                  <motion.p key="ok" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-sm text-green-400" role="status">
                    {t("contact.form.success")}
                  </motion.p>
                )}
                {status === "error" && (
                  <motion.p key="err" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-sm text-brand-300" role="alert">
                    {t("contact.form.error")}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </form>
        </FadeUp>

        <FadeUp delay={0.15} className="space-y-10 lg:pt-16">
          <InfoBlock label={t("contact.info.office")}>
            <p className="text-xl leading-relaxed">{settings.address?.[lang] || settings.address?.en}</p>
          </InfoBlock>
          <InfoBlock label={t("contact.info.phone")}>
            <div dir="ltr" className="space-y-1 rtl:text-right">
              {(settings.phones || []).map((p) => (
                <a key={p} href={`tel:${p.replace(/[^+\d]/g, "")}`} className="link-underline block w-fit text-xl rtl:ms-auto">
                  {p}
                </a>
              ))}
            </div>
            {settings.whatsapp && (
              <a href={`https://wa.me/${String(settings.whatsapp).replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-semibold text-ink">
                <SocialIcon name="whatsapp" className="h-4 w-4" />
                {t("contact.info.whatsapp")}
              </a>
            )}
          </InfoBlock>
          <InfoBlock label={t("contact.info.email")}>
            <a href={`mailto:${settings.contact_email}`} className="link-underline text-xl font-semibold">
              {settings.contact_email}
            </a>
          </InfoBlock>
          <InfoBlock label={t("nav.support")}>
            <p className="text-white/60">{t("contact.info.support")}</p>
            <Link to={path("/support")} className="link-underline mt-2 inline-block text-xl font-semibold">
              {t("support.submit")}
            </Link>
          </InfoBlock>
          <InfoBlock label={t("footer.follow")}>
            <div className="flex flex-wrap gap-2">
              {SOCIAL_ORDER.filter((s) => socials[s]).map((s) => (
                <a key={s} href={socials[s]} target="_blank" rel="noreferrer" aria-label={socialLabel(s)} className="grid h-11 w-11 place-items-center rounded-full border border-white/15 transition-colors hover:border-brand hover:bg-brand">
                  <SocialIcon name={s} className="h-4 w-4" />
                </a>
              ))}
            </div>
            {settings.social_handle && <p className="mt-3 text-sm italic text-white/45" dir="ltr">{settings.social_handle}</p>}
          </InfoBlock>
        </FadeUp>
      </section>

      {mapSrc && (
        <section className="container-x pb-28">
          <div className="overflow-hidden rounded-[28px] border border-white/10">
            <iframe title="Map" src={mapSrc} className="h-[420px] w-full grayscale invert-[0.92] hue-rotate-180" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          </div>
        </section>
      )}
    </>
  );
}

function InfoBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-white/12 pt-6">
      <SectionLabel>{label}</SectionLabel>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  error = "",
  textarea = false,
  required = false,
  autoComplete,
}: {
  name: string;
  label: string;
  type?: string;
  error?: string;
  textarea?: boolean;
  required?: boolean;
  autoComplete?: string;
}) {
  const cls = cn("field peer", error && "field-error");
  return (
    <label className="relative block">
      <span className="text-sm text-white/50">
        {label}
        {required && <Star className="ms-1 inline h-2 w-2 align-super text-brand" />}
      </span>
      {textarea ? (
        <textarea name={name} rows={5} className={cn(cls, "resize-none")} required={required} aria-invalid={!!error} />
      ) : (
        <input name={name} type={type} className={cls} required={required} autoComplete={autoComplete} aria-invalid={!!error} />
      )}
      {error && <span className="mt-2 block text-sm text-brand-300">{error}</span>}
    </label>
  );
}
