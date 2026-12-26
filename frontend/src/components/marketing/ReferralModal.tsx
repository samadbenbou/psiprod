import { useEffect, useState, type FormEvent } from "react";
import { ApiError, api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { Countdown } from "./Countdown";
import { CopyField } from "./CopyField";
import { Dialog, inputClass } from "./Dialog";
import { fill, isEmail } from "./offers";

/** "Refer a friend": creates the visitor's personal link and shares it. Opened with openReferral(). */
export function ReferralModal({ friend, reward }: { friend: number; reward: number }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", website: "" });
  const [state, setState] = useState<"idle" | "sending" | "invalid" | "failed" | "many">("idle");
  const [url, setUrl] = useState("");
  const [valid, setValid] = useState({ until: 0, days: 0 });

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("psi:referral-open", show);
    return () => window.removeEventListener("psi:referral-open", show);
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    if (!isEmail(form.email)) return setState("invalid");
    setState("sending");
    try {
      const r = await api<{ url: string; left: number; days: number }>("referral", { method: "POST", json: { ...form, lang } });
      setValid({ until: Date.now() + r.left * 1000, days: r.days });
      setUrl(r.url);
      setState("idle");
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setState(status === 422 ? "invalid" : status === 429 ? "many" : "failed");
    }
  };

  const vars = { friend: `${friend}%`, reward: `${reward}%` };
  const title = fill(t("referral.title"), vars);
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-MA-u-nu-latn" : lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long" }).format(valid.until);
  const message = `${fill(t("referral.share_text"), vars)} ${url}\n${fill(t("referral.share_until"), { date })}`;
  const share = "flex h-12 flex-1 items-center justify-center rounded-full border border-white/20 px-4 text-sm font-semibold transition-colors hover:border-white hover:bg-white hover:text-ink";
  return (
    <Dialog open={open} onClose={() => setOpen(false)} label={title}>
      <h2 className="display pe-10 text-[clamp(1.8rem,5vw,2.4rem)]">{title}</h2>
      <p className="mt-5 leading-relaxed text-white/65">{fill(t("referral.text"), vars)}</p>
      {url ? (
        <div className="mt-7" role="status">
          <p className="mb-3 text-sm text-white/50">{t("referral.ready")}</p>
          <CopyField value={url} className="text-sm" />
          <Countdown until={valid.until} total={valid.days * 86_400_000} className="mt-5" />
          <p className="mt-3 text-sm text-white/60">{t("referral.hurry")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={share}>
              WhatsApp
            </a>
            <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer" className={share}>
              Facebook
            </a>
            <a href={`mailto:?subject=PSIPROD&body=${encodeURIComponent(message)}`} className={share}>
              E-mail
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-7 space-y-3">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" placeholder={t("referral.name")} aria-label={t("referral.name")} className={inputClass} />
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            value={form.email}
            onChange={(e) => {
              setForm({ ...form, email: e.target.value });
              setState("idle");
            }}
            placeholder={t("newsletter.placeholder")}
            aria-label={t("newsletter.placeholder")}
            aria-invalid={state === "invalid"}
            className={`${inputClass} rtl:text-right`}
          />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="hidden" aria-hidden="true" />
          {(state === "invalid" || state === "failed" || state === "many") && (
            <p role="alert" className="text-sm text-brand-300">
              {t(state === "invalid" ? "newsletter.error" : state === "many" ? "coupon.error.many" : "contact.form.error")}
            </p>
          )}
          <button type="submit" disabled={state === "sending"} className="btn btn-primary w-full disabled:opacity-60">
            {t("referral.button")}
          </button>
        </form>
      )}
    </Dialog>
  );
}
