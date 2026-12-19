/**
 * Extra field types for the resource editor (admin/resources.tsx):
 *   "seo"      meta title + description of the current language, with counters and a Google preview
 *   "captions" one caption per gallery image, in EN / FR / AR
 *   "trtext"   an optional translated text (edits <name>_<lang>; not counted as a missing translation)
 */
import { useState, type ReactNode } from "react";
import type { Lang } from "../../lib/types";
import { cn } from "../../lib/utils";
import { AiAssist } from "../ai";
import { MediaField, MediaThumb } from "../media";
import { ADMIN_LANGS, Field, Icon, Input, Textarea, Toggle } from "../ui";
import { tr, trNode } from "../i18n";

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
      <p className="mt-2 line-clamp-1 text-[19px] leading-snug text-[#1a0dab] dark:text-[#99c3ff]">{title || <span className="text-fg/30 italic">{tr("No title yet")}</span>}</p>
      <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-fg/65">{description || <span className="text-fg/30 italic">{tr("No description yet: Google will pick some text from the page.")}</span>}</p>
    </div>
  );
}

export function SeoField({ resource, form, lang, set, context }: { resource: string; form: Form; lang: Lang; set: Setter; context?: () => Record<string, unknown> }) {
  const src = SEO_SOURCES[resource] || { desc: "summary", section: resource };
  const isAr = lang === "ar";
  const titleKey = `seo_title_${lang}`;
  const descKey = `seo_description_${lang}`;
  const kwKey = `seo_keywords_${lang}`;
  const title = String(form[titleKey] ?? "");
  const desc = String(form[descKey] ?? "");
  const keywords = String(form[kwKey] ?? "");
  const kwList = keywords.split(",").map((k) => k.trim()).filter(Boolean);
  const advancedSet = !!(form.og_image || form.canonical_url || form.noindex);
  const [advanced, setAdvanced] = useState(advancedSet);
  const fallbackTitle = `${clean(form[`title_${lang}`] || form.title_en) || "Untitled"} — PSIPROD`;
  const fallbackDesc = clean(form[`${trNode(src.desc)}_${lang}`] || form[`${trNode(src.desc)}_en`]).slice(0, 300);
  const slug = String(form.slug || "your-page");
  const effectiveTitle = clean(title) || fallbackTitle;
  const effectiveDesc = clean(desc) || fallbackDesc;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-brand/25 bg-brand/[0.03] px-3.5 py-2.5">
        <p className="min-w-0 flex-1 text-xs leading-snug text-fg/60">{tr("Titre, description et mots-clés optimisés pour Google, rédigés à partir du contenu de la page.")}</p>
        <AiAssist
          mode="seo"
          field="seo"
          label={tr("SEO")}
          lang={lang}
          value={[title, desc].filter(Boolean).join("\n")}
          resource={resource}
          context={context}
          onSeo={(r) => {
            if (r.title) set(titleKey, r.title);
            if (r.description) set(descKey, r.description);
            if (r.keywords) set(kwKey, r.keywords);
          }}
        />
      </div>
      <Field
        label={
          <span className="flex items-center justify-between gap-3">
            <span>
              {tr("Meta title")} <span className="ms-1 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
            </span>
            <Counter value={effectiveTitle} max={TITLE_MAX} />
          </span>
        }
        hint={tr("Shown in Google and in the browser tab. Leave empty to use the title. Aim for 50–60 characters with the main keyword first.")}
      >
        <Input value={title} onChange={(e) => set(titleKey, e.target.value)} placeholder={fallbackTitle} dir={isAr ? "rtl" : "ltr"} maxLength={190} />
      </Field>
      <Field
        label={
          <span className="flex items-center justify-between gap-3">
            <span>
              {tr("Meta description")} <span className="ms-1 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
            </span>
            <Counter value={effectiveDesc} max={DESC_MAX} min={DESC_MIN} />
          </span>
        }
        hint={tr(src.desc === "excerpt" ? "Leave empty to use the excerpt. 120–160 characters that make people want to click." : "Leave empty to use the short summary. 120–160 characters that make people want to click.")}
      >
        <Textarea value={desc} onChange={(e) => set(descKey, e.target.value)} placeholder={fallbackDesc} rows={3} dir={isAr ? "rtl" : "ltr"} />
      </Field>
      <Field
        label={
          <span className="flex items-center justify-between gap-3">
            <span>
              {tr("Meta keywords")} <span className="ms-1 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
            </span>
            <span className={cn("text-[11px] font-medium tabular-nums", kwList.length > 12 ? "text-amber-700" : "text-fg/40")}>{kwList.length} / 12</span>
          </span>
        }
        hint={tr("Separated by commas, most important first. Added to the site-wide keywords (Marketing → SEO).")}
      >
        <Input value={keywords} onChange={(e) => set(kwKey, e.target.value)} placeholder={isAr ? tr("إنتاج فيديو، الدار البيضاء…") : tr("production vidéo casablanca, film d'entreprise…")} dir={isAr ? "rtl" : "ltr"} maxLength={255} />
        {kwList.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5" dir={isAr ? "rtl" : "ltr"}>
            {kwList.slice(0, 20).map((k, i) => (
              <span key={`${k}-${i}`} className="rounded-full bg-fg/[0.06] px-2 py-0.5 text-[11px] text-fg/65">
                {k}
              </span>
            ))}
          </div>
        )}
      </Field>
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-fg/75">{tr("Google preview")}</p>
        <SerpPreview title={effectiveTitle} description={effectiveDesc} url={`www.psiprod.com/${lang}/${src.section}/${slug}`} dir={isAr ? "rtl" : "ltr"} />
      </div>
      <div className="rounded-xl border border-fg/[0.08]">
        <button type="button" onClick={() => setAdvanced((a) => !a)} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-start text-[13px] font-medium text-fg/75 hover:text-fg" aria-expanded={advanced}>
          <span className="flex-1">
            {tr("Social sharing & indexing")} <span className="font-normal text-fg/40">{tr("(all languages)")}</span>
          </span>
          {advancedSet && !advanced && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}
          <Icon name="chevronDown" className={cn("h-4 w-4 text-fg/40 transition-transform", advanced && "rotate-180")} />
        </button>
        {advanced && (
          <div className="space-y-5 border-t border-fg/[0.06] p-3.5">
            <MediaField
              label={tr("Share image (og:image)")}
              value={String(form.og_image ?? "")}
              onChange={(v) => set("og_image", v)}
              hint={tr("Shown on Facebook, LinkedIn, WhatsApp and X. 1200 × 630 px. Leave empty to use the cover image.")}
              aspect="aspect-[1200/630]"
            />
            <Field label={tr("Canonical URL")} hint={tr("Only if this content is published first elsewhere. Leave empty: the page's own address is used.")}>
              <Input type="url" value={String(form.canonical_url ?? "")} onChange={(e) => set("canonical_url", e.target.value)} placeholder="https://…" maxLength={500} dir="ltr" />
            </Field>
            <Toggle
              checked={!!form.noindex}
              onChange={(v) => set("noindex", v)}
              label={tr("Hide from search engines (noindex)")}
              hint={tr("The page stays visible on the site but Google, Bing… won't list it, and it leaves the sitemap.")}
            />
          </div>
        )}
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
        <p className="rounded-lg border border-dashed border-fg/10 px-4 py-6 text-center text-sm text-fg/45">{tr("Add images to the gallery first.")}</p>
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
                      dir={l.code === "ar" ? "rtl" : "ltr"}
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
export function TrTextField({ name, label, hint, placeholder, rows, lang, form, set, action }: { name: string; label: string; hint?: string; placeholder?: string; rows?: number; lang: Lang; form: Form; set: Setter; action?: ReactNode }) {
  const key = `${name}_${lang}`;
  const isAr = lang === "ar";
  const l = (
    <>
      {label}
      <span className="ms-1.5 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span>
    </>
  );
  return (
    <Field label={l} hint={hint} action={action}>
      {rows ? (
        <Textarea value={String(form[key] ?? "")} onChange={(e) => set(key, e.target.value)} rows={rows} placeholder={placeholder} dir={isAr ? "rtl" : "ltr"} />
      ) : (
        <Input value={String(form[key] ?? "")} onChange={(e) => set(key, e.target.value)} placeholder={placeholder} dir={isAr ? "rtl" : "ltr"} />
      )}
    </Field>
  );
}
