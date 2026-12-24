import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import type { Job } from "../../lib/types";
import { isPhone } from "../../lib/phone";
import { cn } from "../../lib/utils";
import { ArrowUpRight, Star } from "../Icons";
import { Magnetic } from "../Magnetic";
import { PHONE_FIELD, PhoneInput } from "../PhoneInput";
import { DISCIPLINES } from "./studio";

const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPT = ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Upload = { file: File; progress: number; token?: string; status: "uploading" | "done" | "error"; error?: string };
type Status = "idle" | "sending" | "sent" | "error";

/** Upload one file with progress (fetch has no upload progress). Resolves with the file token. */
function uploadFile(file: File, kind: "cv" | "letter", onProgress: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/careers/upload");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-Kind", kind);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300 && typeof data.token === "string") resolve(data.token);
      else reject(new ApiError(xhr.status, data));
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(file);
  });
}

function fileSize(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Where the visit came from (utm_source, or the referring site). */
function trafficSource() {
  try {
    const utm = new URLSearchParams(window.location.search).get("utm_source") || sessionStorage.getItem("psi_utm_source");
    if (utm) return utm.slice(0, 60);
    const ref = document.referrer ? new URL(document.referrer).hostname : "";
    return ref && ref !== window.location.hostname ? ref.slice(0, 60) : "website";
  } catch {
    return "website";
  }
}

function DropZone({
  label,
  required,
  upload,
  onFile,
  onRemove,
  error,
}: {
  label: string;
  required?: boolean;
  upload: Upload | null;
  onFile: (f: File) => void;
  onRemove: () => void;
  error?: string;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };
  return (
    <div>
      <p className="mb-3 text-sm text-white/50">
        {label}
        {required && <Star className="ms-1 inline h-2 w-2 align-super text-brand" />}
      </p>
      {upload ? (
        <div className={cn("relative overflow-hidden rounded-2xl border p-4 sm:p-5", upload.status === "error" ? "border-brand/60" : "border-white/15")}>
          <div className="flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-xs font-bold uppercase text-white/80" dir="ltr">
              {upload.file.name.split(".").pop()?.slice(0, 4)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium" dir="auto">
                {upload.file.name}
              </p>
              <p className={cn("mt-0.5 text-sm", upload.status === "error" ? "text-brand-300" : "text-white/45")} role={upload.status === "error" ? "alert" : undefined}>
                {upload.status === "uploading" ? `${t("careers.form.uploading")} ${Math.round(upload.progress * 100)}%` : upload.status === "error" ? upload.error : fileSize(upload.file.size)}
              </p>
            </div>
            {upload.status === "done" && (
              <span className="grid h-8 w-8 place-items-center rounded-full bg-green-500/15 text-green-400" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none"><path d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
            )}
            <button type="button" onClick={onRemove} className="rounded-full px-3 py-1.5 text-sm text-white/60 transition-colors hover:bg-white/10 hover:text-white">
              {t("careers.form.remove")}
            </button>
          </div>
          {upload.status === "uploading" && (
            <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
              <div className="h-full bg-brand transition-[width] duration-200" style={{ width: `${upload.progress * 100}%` }} />
            </div>
          )}
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-9 text-center transition-colors",
            over ? "border-brand bg-brand/10" : error ? "border-brand/70" : "border-white/20 hover:border-white/50 hover:bg-white/[0.03]",
          )}
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7 text-brand" fill="none" aria-hidden="true">
            <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="text-white/80">
            {t("careers.form.drop")} <span className="font-semibold text-white underline decoration-brand decoration-2 underline-offset-4">{t("careers.form.browse")}</span>
          </p>
          <p className="text-sm text-white/40">{t("careers.form.file_hint")}</p>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      {error && !upload && <p className="mt-2 text-sm text-brand-300">{error}</p>}
    </div>
  );
}

function Input({ name, label, type = "text", required, error, autoComplete, dir }: { name: string; label: string; type?: string; required?: boolean; error?: string; autoComplete?: string; dir?: "ltr" }) {
  return (
    <label className="relative block">
      <span className="text-sm text-white/50">
        {label}
        {required && <Star className="ms-1 inline h-2 w-2 align-super text-brand" />}
      </span>
      <input name={name} type={type} className={cn("field peer", error && "field-error", dir && "rtl:text-right")} required={required} autoComplete={autoComplete} aria-invalid={!!error} dir={dir} />
      {error && <span className="mt-2 block text-sm text-brand-300">{error}</span>}
    </label>
  );
}

function Chips({ legend, options, value, onChange }: { legend: ReactNode; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-4 text-sm text-white/50">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(value === o.value ? "" : o.value)}
            aria-pressed={value === o.value}
            className={cn("rounded-full border px-5 py-2.5 text-sm transition-colors", value === o.value ? "border-brand bg-brand text-white" : "border-white/20 text-white/75 hover:border-white")}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Job application form: CV (required) + optional cover-letter file and text. job = null for a spontaneous application. */
export function ApplyForm({ job }: { job: Job | null }) {
  const { t, tf, lang } = useI18n();
  const [phone, setPhone] = useState("");
  const [cv, setCv] = useState<Upload | null>(null);
  const [letter, setLetter] = useState<Upload | null>(null);
  const [experience, setExperience] = useState("");
  const [area, setArea] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [errorText, setErrorText] = useState("");
  const [sentName, setSentName] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const experiences = t("careers.form.experience_options").split("|").map((s) => s.trim()).filter(Boolean);

  useEffect(() => {
    if (status === "sent") top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [status]);

  const fileError = (e: unknown) => {
    if (e instanceof ApiError) {
      if (e.status === 413) return t("careers.form.file_size");
      if (e.status === 415) return t("careers.form.file_type");
      if (e.status === 429) return t("careers.form.too_many");
    }
    return t("careers.form.upload_error");
  };

  const pick = (kind: "cv" | "letter", file: File) => {
    const set = kind === "cv" ? setCv : setLetter;
    if (!/\.(pdf|docx?)$/i.test(file.name)) {
      set({ file, progress: 0, status: "error", error: t("careers.form.file_type") });
      return;
    }
    if (file.size > MAX_BYTES) {
      set({ file, progress: 0, status: "error", error: t("careers.form.file_size") });
      return;
    }
    setErrors((e) => ({ ...e, [kind]: "" }));
    set({ file, progress: 0, status: "uploading" });
    uploadFile(file, kind, (p) => set((u) => (u && u.file === file ? { ...u, progress: p } : u)))
      .then((token) => set((u) => (u && u.file === file ? { ...u, progress: 1, token, status: "done" } : u)))
      .catch((e) => set((u) => (u && u.file === file ? { ...u, status: "error", error: fileError(e) } : u)));
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    const errs: Record<string, string> = {};
    const invalid = t("careers.form.invalid");
    if ((data.name || "").trim().length < 2) errs.name = invalid;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((data.email || "").trim())) errs.email = invalid;
    if (!isPhone(phone)) errs.phone = invalid;
    if (!cv || cv.status === "error") errs.cv = t("careers.form.cv_required");
    if (!data.consent) errs.consent = t("careers.form.consent_required");
    setErrors(errs);
    if (Object.keys(errs).length) {
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid='true'], [data-error='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    if (!cv?.token || (letter && letter.status === "uploading")) {
      setErrorText(t("careers.form.wait_upload"));
      return;
    }
    setStatus("sending");
    setErrorText("");
    try {
      await api("careers/apply", {
        method: "POST",
        json: {
          job_id: job?.id ?? null,
          name: data.name,
          email: data.email,
          phone,
          city: data.city,
          linkedin: data.linkedin,
          portfolio: data.portfolio,
          availability: data.availability,
          salary_expectation: data.salary_expectation,
          cover_letter: data.cover_letter,
          experience,
          area: area ? t(`team.dept.${area}`) : "",
          cv_token: cv.token,
          letter_token: letter?.status === "done" ? letter.token : undefined,
          consent: true,
          lang,
          source: trafficSource(),
          website: data.website,
        },
      });
      setSentName(data.name.trim().split(/\s+/)[0] || "");
      setStatus("sent");
      // Conversion for the marketing tags (GA4, Meta…) when the visitor accepted them; the API records its own.
      window.psiTrack?.("apply", { job: job?.slug || "spontaneous" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const fields = (err.data.fields || {}) as Record<string, string>;
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(fields)) {
          if (k === "cv") {
            next.cv = t("careers.form.cv_required");
            setCv(null);
          } else if (k === "job") setErrorText(t("careers.form.closed"));
          else next[k] = t("careers.form.invalid");
          void v;
        }
        setErrors(next);
        setStatus("idle");
      } else {
        setErrorText(err instanceof ApiError && err.status === 429 ? t("careers.form.too_many") : t("careers.form.error"));
        setStatus("error");
      }
    }
  }

  return (
    <div ref={top} className="scroll-mt-32">
      <AnimatePresence mode="wait" initial={false}>
        {status === "sent" ? (
          <motion.div key="sent" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} className="rounded-[28px] border border-white/10 bg-ink-2 p-8 sm:p-12" role="status">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-brand text-white">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none"><path d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            <h3 className="mt-8 text-3xl font-semibold tracking-tight sm:text-4xl">{t("careers.form.success.title").replace("{name}", sentName)}</h3>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/65">{t("careers.form.success.text")}</p>
            {job && <p className="mt-6 text-sm text-white/40">{tf(job, "title")}</p>}
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} noValidate className="relative" exit={{ opacity: 0, y: -16 }}>
            <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
              <Input name="name" label={t("careers.form.name")} required error={errors.name} autoComplete="name" />
              <Input name="email" type="email" label={t("careers.form.email")} required error={errors.email} autoComplete="email" dir="ltr" />
              <div>
                <label htmlFor="apply-phone" className="text-sm text-white/50">
                  {t("careers.form.phone")}
                  <Star className="ms-1 inline h-2 w-2 align-super text-brand" />
                </label>
                <PhoneInput id="apply-phone" country="auto" lang={lang} required value={phone} onChange={setPhone} invalid={!!errors.phone} className={cn(PHONE_FIELD, errors.phone && "field-error")} inputClassName="text-lg" />
                {errors.phone && <span className="mt-2 block text-sm text-brand-300">{errors.phone}</span>}
              </div>
              <Input name="city" label={t("careers.form.city")} autoComplete="address-level2" />
              <Input name="linkedin" type="url" label={t("careers.form.linkedin")} dir="ltr" />
              <Input name="portfolio" type="url" label={t("careers.form.portfolio")} dir="ltr" />
            </div>

            {!job && (
              <div className="mt-12">
                <Chips legend={t("careers.form.area")} options={DISCIPLINES.map((d) => ({ value: d.id, label: t(`team.dept.${d.id}`) }))} value={area} onChange={setArea} />
              </div>
            )}
            {experiences.length > 0 && (
              <div className="mt-10">
                <Chips legend={t("careers.form.experience")} options={experiences.map((x) => ({ value: x, label: x }))} value={experience} onChange={setExperience} />
              </div>
            )}

            <div className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              <Input name="availability" label={t("careers.form.availability")} />
              <Input name="salary_expectation" label={t("careers.form.salary")} />
            </div>

            <div className="mt-12 grid gap-8 lg:grid-cols-2" data-error={errors.cv ? "true" : undefined}>
              <DropZone label={t("careers.form.cv")} required upload={cv} onFile={(f) => pick("cv", f)} onRemove={() => setCv(null)} error={errors.cv} />
              <DropZone label={t("careers.form.letter_file")} upload={letter} onFile={(f) => pick("letter", f)} onRemove={() => setLetter(null)} />
            </div>

            <label className="mt-10 block">
              <span className="text-sm text-white/50">{t("careers.form.letter")}</span>
              <textarea name="cover_letter" rows={6} maxLength={8000} className="field resize-y" placeholder={t("careers.form.letter_hint")} />
            </label>

            <label className="mt-10 flex cursor-pointer items-start gap-4" data-error={errors.consent ? "true" : undefined}>
              <input type="checkbox" name="consent" value="1" className="peer sr-only" onChange={() => errors.consent && setErrors((e) => ({ ...e, consent: "" }))} />
              <span
                className={cn(
                  "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border text-transparent transition-colors peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand",
                  errors.consent ? "border-brand" : "border-white/30",
                )}
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none"><path d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
              <span className="text-sm leading-relaxed text-white/60">
                {t("careers.form.consent")}
                {errors.consent && <span className="mt-1 block text-brand-300">{errors.consent}</span>}
              </span>
            </label>

            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="absolute -start-[9999px] h-0 w-0 opacity-0" aria-hidden="true" />

            <div className="mt-12 flex flex-wrap items-center gap-6">
              <Magnetic>
                <button type="submit" disabled={status === "sending" || cv?.status === "uploading"} className="btn btn-primary group !px-9 !py-5 text-base disabled:opacity-60">
                  {status === "sending" ? t("careers.form.sending") : t("careers.form.submit")}
                  <ArrowUpRight className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45" />
                </button>
              </Magnetic>
              {errorText && (
                <p className="max-w-sm text-brand-300" role="alert">
                  {errorText}
                </p>
              )}
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
