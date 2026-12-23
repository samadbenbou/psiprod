import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { PageHero, useTitle } from "../components/Common";
import { PHONE_FIELD, PhoneInput } from "../components/PhoneInput";
import { isEmail } from "../components/marketing/offers";
import { ApiError, api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { isPhone } from "../lib/phone";
import { cn } from "../lib/utils";

const TYPES = ["complaint", "technical", "billing", "other"] as const;
type Ticket = { ref: string; type: string; status: "new" | "in_progress" | "resolved"; subject: string; name: string; created_at: string; agent: string };
type Message = { id: number; sender: "client" | "agent"; agent_name: string; body: string; created_at: string };
type Detail = { ticket: Ticket; messages: Message[] };

/** Complaints: a client opens a ticket, then follows it on the same page with the private link (#t=<token>, never sent to analytics or logs). */
export default function Support() {
  const { t } = useI18n();
  const { hash } = useLocation();
  useTitle(t("meta.support.title"));
  const token = /^#t=([\w-]{32})$/.exec(hash)?.[1];
  return (
    <>
      <PageHero label={t("nav.support")} title={t(token ? "nav.support" : "support.title")} text={token ? undefined : t("support.text")} />
      {token ? <Follow key={token} token={token} /> : <NewTicket />}
    </>
  );
}

const errorKey = (e: unknown) => (e instanceof ApiError && e.status === 429 ? "support.many" : "contact.form.error");

function NewTicket() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ type: "complaint", name: "", email: "", phone: "", reference: "", subject: "", message: "", website: "" });
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState("");

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: false }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const bad = { name: form.name.trim().length < 2, email: !isEmail(form.email), phone: !!form.phone && !isPhone(form.phone), subject: form.subject.trim().length < 3, message: form.message.trim().length < 10 };
    setErrors(bad);
    setFailed("");
    if (Object.values(bad).some(Boolean)) return;
    setSending(true);
    try {
      const r = await api<{ token: string }>("tickets", { method: "POST", json: { ...form, lang } });
      void navigate({ hash: `t=${r.token}` }, { state: { created: true } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && err.data.fields) setErrors(err.data.fields as Record<string, string>);
      else setFailed(errorKey(err));
      setSending(false);
    }
  };

  const invalid = (k: string) => !!errors[k] && <span className="mt-2 block text-sm text-brand-300">{t("contact.form.invalid")}</span>;
  const field = (name: "name" | "email" | "reference" | "subject", label: string, type = "text", autoComplete = "off", required = true) => (
    <label className="block">
      <span className="text-sm text-white/50">
        {label}
        {required && <span className="text-brand"> *</span>}
      </span>
      <input name={name} type={type} dir={type === "text" ? "auto" : "ltr"} autoComplete={autoComplete} value={form[name]} onChange={(e) => set(name, e.target.value)} aria-invalid={!!errors[name]} className={cn("field rtl:text-right", !!errors[name] && "field-error")} />
      {invalid(name)}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="container-x pb-28 sm:pb-36">
      <div className="max-w-3xl">
        <fieldset className="min-w-0">
          <legend className="mb-4 text-sm text-white/50">{t("support.type")}</legend>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((k) => (
              <label key={k} className={cn("relative cursor-pointer rounded-full border px-5 py-2.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-brand", form.type === k ? "border-brand bg-brand text-white" : "border-white/20 text-white/75 hover:border-white")}>
                <input type="radio" name="type" checked={form.type === k} onChange={() => set("type", k)} className="sr-only" />
                {t(`support.type.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-12 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {field("name", t("contact.form.name"), "text", "name")}
          {field("email", t("contact.form.email"), "email", "email")}
          <div>
            <label htmlFor="support-phone" className="text-sm text-white/50">
              {t("contact.form.phone")}
            </label>
            <PhoneInput id="support-phone" country="auto" lang={lang} value={form.phone} onChange={(v) => set("phone", v)} invalid={!!errors.phone} className={cn(PHONE_FIELD, !!errors.phone && "field-error")} inputClassName="text-lg" />
            {invalid("phone")}
          </div>
          {field("reference", t("support.reference"), "text", "off", false)}
        </div>
        <div className="mt-6">{field("subject", t("support.subject"))}</div>
        <label className="mt-6 block">
          <span className="text-sm text-white/50">
            {t("support.message")}
            <span className="text-brand"> *</span>
          </span>
          <textarea rows={5} dir="auto" value={form.message} maxLength={5000} onChange={(e) => set("message", e.target.value)} aria-invalid={!!errors.message} className={cn("field resize-none rtl:text-right", !!errors.message && "field-error")} />
          {invalid("message")}
        </label>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set("website", e.target.value)} className="hidden" aria-hidden="true" />
        {failed && (
          <p role="alert" className="mt-6 text-sm text-brand-300">
            {t(failed)}
          </p>
        )}
        <button type="submit" disabled={sending} className="btn btn-primary mt-10 disabled:opacity-60">
          {sending ? t("contact.form.sending") : t("support.submit")}
        </button>
      </div>
    </form>
  );
}

function Follow({ token }: { token: string }) {
  const { t, lang, path } = useI18n();
  const navigate = useNavigate();
  const created = !!(useLocation().state as { created?: boolean } | null)?.created;
  const [data, setData] = useState<Detail | null>(null);
  const [failed, setFailed] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const top = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Detail>(`tickets/${token}`));
      setFailed("");
    } catch (e) {
      setFailed(e instanceof ApiError && e.status === 404 ? "support.not_found" : "contact.form.error");
    }
  }, [token]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => !document.hidden && void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);
  // The form was longer than this page: bring the new ticket into view.
  useEffect(() => {
    if (created) top.current?.scrollIntoView({ block: "start" });
  }, [created]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setFailed("");
    try {
      setData(await api<Detail>(`tickets/${token}`, { method: "POST", json: { body: text.trim() } }));
      setText("");
    } catch (err) {
      setFailed(errorKey(err));
    } finally {
      setSending(false);
    }
  };

  const date = (s: string) => new Intl.DateTimeFormat(lang === "ar" ? "ar-MA" : lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date(`${s.replace(" ", "T")}Z`));
  const alert = failed && (
    <p role="alert" className="mt-6 text-sm text-brand-300">
      {t(failed)}
    </p>
  );

  return (
    <section ref={top} className="container-x scroll-mt-28 pb-28 sm:pb-36">
      <div className="max-w-3xl">
        {created && (
          <p role="status" className="mb-6 rounded-[18px] border border-emerald-400/30 bg-emerald-400/10 px-5 py-4 text-emerald-200">
            {t("support.created")}
          </p>
        )}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm text-white/55">
              <span dir="ltr" className="font-semibold text-white">
                {data.ticket.ref}
              </span>
              <span className={cn("rounded-full px-3 py-1 font-medium", data.ticket.status === "resolved" ? "bg-emerald-400/15 text-emerald-300" : "bg-brand/20 text-brand-300")}>{t(`support.status.${data.ticket.status}`)}</span>
              <span>{t(`support.type.${data.ticket.type}`)}</span>
            </div>
            <h2 dir="auto" className="mt-4 text-2xl font-semibold break-words rtl:text-right">
              {data.ticket.subject}
            </h2>
            <ul className="mt-8 space-y-4">
              {data.messages.map((m) => (
                <li key={m.id} className={cn("rounded-[22px] border p-5 sm:p-6", m.sender === "agent" ? "border-brand/40 bg-brand/10" : "border-white/10 bg-ink-2")}>
                  <p className="flex flex-wrap justify-between gap-x-4 text-sm text-white/50">
                    <span className="font-semibold text-white">{m.sender === "agent" ? `${m.agent_name} · PSIPROD` : t("support.you")}</span>
                    {date(m.created_at)}
                  </p>
                  <p dir="auto" className="mt-3 leading-relaxed whitespace-pre-line break-words text-white/85">
                    {m.body}
                  </p>
                </li>
              ))}
            </ul>
            <form onSubmit={send} className="mt-10">
              <label className="block">
                <span className="text-sm text-white/50">{t("support.reply")}</span>
                <textarea rows={3} dir="auto" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} className="field resize-none rtl:text-right" />
              </label>
              {alert}
              <button type="submit" disabled={!text.trim() || sending} className="btn btn-primary mt-6 disabled:opacity-60">
                {sending ? t("contact.form.sending") : t("support.reply_send")}
              </button>
            </form>
          </>
        )}
        {!data && alert}
        <button type="button" onClick={() => void navigate(path("/support"))} className="link-underline mt-10 text-sm text-white/60 hover:text-white">
          {t("support.another")}
        </button>
      </div>
    </section>
  );
}
