/**
 * Extra field types for the resource editor (admin/resources.tsx):
 *   "seo"      meta title + description of the current language, with counters and a Google preview
 *   "captions" one caption per gallery image, in EN / FR / AR
 *   "trtext"   an optional translated text (edits <name>_<lang>; not counted as a missing translation)
 */
import type { Lang } from "../../lib/types";
import { cn } from "../../lib/utils";
import { MediaThumb } from "../media";
import { ADMIN_LANGS, Field, Input, Textarea } from "../ui";

type Form = Record<string, unknown>;
type Setter = (key: string, value: unknown) => void;

export const TITLE_MAX = 60;
export const DESC_MAX = 160;
export const DESC_MIN = 50;

/** Fallback title/description fields and URL section of each resource. */
const SEO_SOURCES: Record<string, { desc: string; section: string }> = {
  projects: { desc: "summary", section: "works" },
  posts: { desc: "excerpt", section: "blog" },
  services: { desc: "summary", section: "services" },
  productions: { desc: "summary", section: "productions" },
  jobs: { desc: "summary", section: "careers" },
};

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const chars = (s: string) => [...s].length;

/** "18 / 60" counter, amber when too long (or too short for descriptions). */
export function Counter({ value, max, min = 0 }: { value: string; max: number; min?: number }) {
  const n = chars(value);
  const bad = n > max || (n > 0 && n < min);
  return (
    <span className={cn("text-[11px] font-medium tabular-nums", n === 0 ? "text-fg/35" : bad ? "text-amber-700" : "text-emerald-700")}>
      {n} / {max}
    </span>
  );
}

/** Google result preview. */
export function SerpPreview({ title, description, url, dir }: { title: string; description: string; url: string; dir?: "rtl" | "ltr" }) {
  const crumbs = url.replace(/^https?:\/\//, "").split("/").filter(Boolean);
  return (
    <div className="rounded-xl border border-fg/[0.08] bg-surface p-4" dir={dir}>
      <div className="flex items-center gap-2.5" dir="ltr">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-fg/[0.06]">
          <img src="/favicon.svg" alt="" className="h-4 w-4" />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block text-[13px] text-fg/85">PSIPROD</span>
          <span className="block truncate text-xs text-fg/50">
            {crumbs[0]}
            {crumbs.length > 1 && ` › ${crumbs.slice(1).join(" › ")}`}
          </span>
        </span>
      </div>
      <p className="mt-2 line-clamp-1 text-[19px] leading-snug text-[#1a0dab] dark:text-[#99c3ff]">{title || <span className="text-fg/30 italic">No title yet</span>}</p>
      <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-fg/65">{description || <span className="text-fg/30 italic">No description yet: Google will pick some text from the page.</span>}</p>
    </div>
  );
}

export function SeoField({ resource, form, lang, set }: { resource: string; form: Form; lang: Lang; set: Setter }) {
  const src = SEO_SOURCES[resource] || { desc: "summary", section: resource };
  const isAr = lang === "ar";
  const titleKey = `seo_title_${lang}`;
  const descKey = `seo_description_${lang}`;
  const title = String(form[titleKey] ?? "");
  const desc = String(form[descKey] ?? "");
  const fallbackTitle = `${clean(form[`title_${lang}`] || form.title_en) || "Untitled"} — PSIPROD`;
  const fallbackDesc = clean(form[`${src.desc}_${lang}`] || form[`${src.desc}_en`]).slice(0, 300);
  const slug = String(form.slug || "your-page");
  const effectiveTitle = clean(title) || fallbackTitle;
  const effectiveDesc = clean(desc) || fallbackDesc;
  return (
    <div className="space-y-5">
      <Field
        label={
          <span className="flex items-center justify-between gap-3">
            <span>
              Meta title <span className="ms-1 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
            </span>
            <Counter value={effectiveTitle} max={TITLE_MAX} />
          </span>
        }
        hint="Shown in Google and in the browser tab. Leave empty to use the title. Aim for 50–60 characters with the main keyword first."
      >
        <Input value={title} onChange={(e) => set(titleKey, e.target.value)} placeholder={fallbackTitle} dir={isAr ? "rtl" : undefined} maxLength={190} />
      </Field>
      <Field
        label={
          <span className="flex items-center justify-between gap-3">
            <span>
              Meta description <span className="ms-1 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
            </span>
            <Counter value={effectiveDesc} max={DESC_MAX} min={DESC_MIN} />
          </span>
        }
        hint={`Leave empty to use the ${src.desc === "excerpt" ? "excerpt" : "short summary"}. 120–160 characters that make people want to click.`}
      >
        <Textarea value={desc} onChange={(e) => set(descKey, e.target.value)} placeholder={fallbackDesc} rows={3} dir={isAr ? "rtl" : undefined} />
      </Field>
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-fg/75">Google preview</p>
        <SerpPreview title={effectiveTitle} description={effectiveDesc} url={`www.psiprod.com/${lang}/${src.section}/${slug}`} dir={isAr ? "rtl" : "ltr"} />
      </div>
    </div>
  );
}

type Captions = Record<string, Partial<Record<Lang, string>> | string>;
const CAPTION_HINT: Record<Lang, string> = { en: "Caption (optional)", fr: "Légende (facultatif)", ar: "تعليق (اختياري)" };

export function CaptionsField({ label, hint, gallery, value, onChange }: { label: string; hint?: string; gallery: string[]; value: unknown; onChange: (v: Captions) => void }) {
  const captions: Captions = value && typeof value === "object" && !Array.isArray(value) ? (value as Captions) : {};
  const get = (src: string, l: Lang) => {
    const c = captions[src];
    return typeof c === "string" ? (l === "en" ? c : "") : c?.[l] || "";
  };
  const update = (src: string, l: Lang, text: string) => {
    const next: Captions = {};
    for (const g of gallery) {
      const c = captions[g];
      if (c) next[g] = typeof c === "string" ? { en: c } : { ...c };
    }
    const cur = (next[src] as Partial<Record<Lang, string>>) || {};
    next[src] = { ...cur, [l]: text };
    onChange(next);
  };
  return (
    <Field label={label} hint={hint}>
      {gallery.length === 0 ? (
        <p className="rounded-lg border border-dashed border-fg/10 px-4 py-6 text-center text-sm text-fg/45">Add images to the gallery first.</p>
      ) : (
        <ul className="divide-y divide-fg/[0.06] rounded-xl border border-fg/[0.08]">
          {gallery.map((src, i) => (
            <li key={src} className="flex gap-3 p-3">
              <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-fg/5">
                <MediaThumb path={src} className="h-full w-full" />
                <span className="absolute start-1 top-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold text-white">{i + 1}</span>
              </div>
              <div className="grid min-w-0 flex-1 gap-1.5">
                {ADMIN_LANGS.map((l) => (
                  <label key={l.code} className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-[10px] font-semibold uppercase text-fg/40">{l.short}</span>
                    <Input
                      value={get(src, l.code)}
                      onChange={(e) => update(src, l.code, e.target.value)}
                      dir={l.code === "ar" ? "rtl" : undefined}
                      placeholder={CAPTION_HINT[l.code]}
                      className="h-9! text-[13px]"
                      maxLength={300}
                    />
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}

/** Optional translated text: edits `<name>_<lang>` directly. */
export function TrTextField({ name, label, hint, placeholder, rows, lang, form, set }: { name: string; label: string; hint?: string; placeholder?: string; rows?: number; lang: Lang; form: Form; set: Setter }) {
  const key = `${name}_${lang}`;
  const isAr = lang === "ar";
  const l = (
    <>
      {label}
      <span className="ms-1.5 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
    </>
  );
  return (
    <Field label={l} hint={hint}>
      {rows ? (
        <Textarea value={String(form[key] ?? "")} onChange={(e) => set(key, e.target.value)} rows={rows} placeholder={placeholder} dir={isAr ? "rtl" : undefined} />
      ) : (
        <Input value={String(form[key] ?? "")} onChange={(e) => set(key, e.target.value)} placeholder={placeholder} dir={isAr ? "rtl" : undefined} />
      )}
    </Field>
  );
}
