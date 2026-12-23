import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../../lib/api";
import type { Lang, MarketingSettings } from "../../lib/types";
import { cn } from "../../lib/utils";
import { AiAssist } from "../ai";
import { AiFix, type Patch } from "../AiFix";
import { type Job, type PageText, MANUAL_ISSUES, canFix, issueJob, pageJob } from "../ai-complete";
import { useAdmin } from "../context";
import { MediaField } from "../media";
import { Badge, Button, Card, Field, Icon, Input, LangTabs, Loading, PageHeader, SaveBar, Select, Textarea, Toggle, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { RESOURCES } from "../resources";
import { Counter, DESC_MAX, DESC_MIN, SerpPreview, TITLE_MAX } from "./fields";
import { tr, trNode } from "../i18n";

type Issue = { level: "error" | "warning"; code: string; lang?: string; detail?: string };
type AuditItem = { type: string; id: number | string; title: string; edit: string; view: string; issues: Issue[]; checks: number };
type Audit = { score: number; checks: number; errors: number; warnings: number; items: AuditItem[] };
type TextRow = { key: string; en: string; fr: string; ar: string };

const ISSUE_TEXT: Record<string, string> = {
  missing_title: "Missing title",
  missing_description: "Missing description",
  title_too_long: "Title too long",
  description_too_long: "Description too long",
  description_too_short: "Description too short",
  missing_image: "No image (used when shared on social media)",
  missing_translation: "Text not translated",
  thin_content: "No text on the page",
  missing_gallery: "No gallery images",
  noindex_on: "The whole website is hidden from Google (noindex is on)",
  no_search_console: "Google Search Console is not verified",
  no_analytics_tag: "No Google Analytics or Tag Manager ID",
  no_socials: "No social media profiles in Settings",
};
const TYPE_LABEL: Record<string, string> = { site: "Website", page: "Page", custom_page: "Page", project: "Project", post: "Article", service: "Service", production: "Production", job: "Job opening" };

/** Content type of each kind of line in the health check. */
const RESOURCE_OF: Record<string, string> = { project: "projects", post: "posts", service: "services", production: "productions", job: "jobs", custom_page: "pages" };

export const SEO_PAGES = [
  { key: "home", label: "Home", path: "" },
  { key: "about", label: "About", path: "/about" },
  { key: "team", label: "Team", path: "/team" },
  { key: "services", label: "Services", path: "/services" },
  { key: "works", label: "Works", path: "/works" },
  { key: "productions", label: "Productions", path: "/productions" },
  { key: "artists", label: "Artists", path: "/artists" },
  { key: "blog", label: "Blog", path: "/blog" },
  { key: "careers", label: "Careers", path: "/careers" },
  { key: "clients", label: "Clients", path: "/clients" },
  { key: "contact", label: "Contact", path: "/contact" },
];

const SUFFIX = " — PSIPROD";

function ScoreRing({ score }: { score: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const color = score >= 85 ? "var(--color-series-3)" : score >= 60 ? "var(--color-series-4)" : "var(--color-brand)";
  return (
    <div className="relative h-[120px] w-[120px] shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label={`SEO score ${score} out of 100`}>
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-grid)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} className="transition-[stroke-dasharray] duration-700" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-3xl font-bold tabular-nums">{score}</p>
          <p className="text-[11px] text-fg/50">/ 100</p>
        </div>
      </div>
    </div>
  );
}

export default function SeoPage() {
  const fb = useFeedback();
  const location = useLocation();
  const audit = useLoad<Audit>("admin/marketing/audit");
  const texts = useLoad<{ items: TextRow[] }>("admin/texts");
  const settings = useLoad<{ marketing: MarketingSettings }>("admin/marketing/settings");
  const [lang, setLang] = useState<Lang>("en");
  const [level, setLevel] = useState<"all" | "error" | "warning">("all");
  const [type, setType] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [meta, setMeta] = useState<Record<string, TextRow>>({});
  const [savedMeta, setSavedMeta] = useState("");
  const [mk, setMk] = useState<MarketingSettings | null>(null);
  const [savedMk, setSavedMk] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!texts.data) return;
    const m = Object.fromEntries(texts.data.items.filter((t) => t.key.startsWith("meta.")).map((t) => [t.key, { key: t.key, en: t.en ?? "", fr: t.fr ?? "", ar: t.ar ?? "" }]));
    setMeta(m);
    setSavedMeta(JSON.stringify(m));
  }, [texts.data]);
  useEffect(() => {
    if (!settings.data) return;
    setMk(settings.data.marketing);
    setSavedMk(JSON.stringify(settings.data.marketing));
  }, [settings.data]);

  // Links from the audit (#meta-<page>) scroll to the editor.
  useEffect(() => {
    if (!location.hash.startsWith("#meta-") || !texts.data) return;
    const el = document.getElementById(location.hash.slice(1));
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("ring-2", "ring-brand/40");
    const t = window.setTimeout(() => el?.classList.remove("ring-2", "ring-brand/40"), 2000);
    return () => window.clearTimeout(t);
  }, [location.hash, texts.data]);

  const metaDirty = savedMeta !== "" && JSON.stringify(meta) !== savedMeta;
  const mkDirty = savedMk !== "" && JSON.stringify(mk) !== savedMk;
  const dirty = metaDirty || mkDirty;
  useUnsavedWarning(dirty);

  const save = async () => {
    setSaving(true);
    try {
      if (metaDirty) {
        const before = JSON.parse(savedMeta) as Record<string, TextRow>;
        const items = Object.values(meta).filter((r) => JSON.stringify(r) !== JSON.stringify(before[r.key]));
        await api("admin/texts", { method: "PUT", json: { items } });
        setSavedMeta(JSON.stringify(meta));
      }
      if (mkDirty && mk) {
        const r = await api<{ marketing: MarketingSettings }>("admin/marketing/settings", { method: "PUT", json: { marketing: mk } });
        setMk(r.marketing);
        setSavedMk(JSON.stringify(r.marketing));
      }
      fb.success("SEO settings saved — Google picks up changes at its next visit");
      void audit.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const setText = (key: string, value: string) => setMeta((m) => ({ ...m, [key]: { ...(m[key] ?? { key, en: "", fr: "", ar: "" }), [lang]: value } }));

  const items = useMemo(() => {
    const list = (audit.data?.items ?? [])
      .map((it) => ({ ...it, issues: it.issues.filter((i) => level === "all" || i.level === level) }))
      .filter((it) => it.issues.length && (!type || it.type === type || (type === "page" && it.type === "custom_page")));
    return list.sort((a, b) => b.issues.filter((i) => i.level === "error").length - a.issues.filter((i) => i.level === "error").length || b.issues.length - a.issues.length);
  }, [audit.data, level, type]);
  // One click for every warning the AI can clear; the others need an image, an account or a setting.
  const { has } = useAdmin();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const fixable = (audit.data?.items ?? []).filter((it) => canFix(it.issues) && (it.type === "page" || RESOURCES[RESOURCE_OF[it.type]]));
  const fixCount = fixable.reduce((n, it) => n + it.issues.filter((i) => !MANUAL_ISSUES.includes(i.code)).length, 0);
  const fixAll = () =>
    setJobs([
      ...fixable.map((it) => {
        const id = `${it.type}:${it.id}`;
        const page = it.type === "page" && SEO_PAGES.find((p) => p.key === it.id);
        if (page) return pageJob(id, tr(page.label), page, meta as Record<string, PageText>, mk?.keywords ?? {}, it.issues);
        const def = RESOURCES[RESOURCE_OF[it.type]];
        return issueJob(id, it.title, def.key, def.fields, it.id, it.issues);
      }),
      ...(audit.data?.items ?? [])
        .map((it): Job => ({ id: `manual:${it.type}:${it.id}`, title: tr(it.title), steps: 0, manual: it.issues.filter((i) => MANUAL_ISSUES.includes(i.code)).map((i) => ISSUE_TEXT[i.code]), run: async () => {} }))
        .filter((j) => j.manual.length),
    ]);
  const applyFix = async (id: string, patch: Patch) => {
    const [kind, rowId] = id.split(":");
    if (kind !== "page") return void (await api(`admin/${RESOURCE_OF[kind]}/${rowId}`, { method: "PUT", json: patch }));
    // Website texts are saved with their three languages: "meta.about.title:fr" → that text, French replaced.
    const items: Record<string, TextRow> = {};
    for (const [k, after] of Object.entries(patch)) {
      const [key, l] = k.split(":");
      items[key] = { ...(items[key] ?? meta[key] ?? { key, en: "", fr: "", ar: "" }), [l]: after };
    }
    await api("admin/texts", { method: "PUT", json: { items: Object.values(items) } });
  };
  const visible = showAll ? items : items.slice(0, 12);

  const site = typeof window !== "undefined" ? window.location.origin : "";
  const a = audit.data;

  return (
    <>
      <PageHeader
        title={tr("SEO")}
        description={tr("How the website appears in Google: health check, page titles & descriptions, and global search settings.")}
        actions={
          <>
            <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-3 text-sm hover:bg-fg/[0.03]">
              <Icon name="globe" className="h-4 w-4" /> {tr("sitemap.xml")}
            </a>
            <a href="/robots.txt" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 bg-surface px-3 text-sm hover:bg-fg/[0.03]">
              <Icon name="file" className="h-4 w-4" /> {tr("robots.txt")}
            </a>
            <a href={`https://search.google.com/search-console?resource_id=${encodeURIComponent(`${site}/`)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-3 text-sm font-medium text-white hover:bg-ink-4">
              <Icon name="external" className="h-4 w-4" /> {tr("Search Console")}
            </a>
          </>
        }
      />

      <div className="space-y-6">
        {/* ---- health check */}
        <Card
          title={tr("SEO health check")}
          description={tr("Automatic review of every published page, in English, French and Arabic.")}
          actions={
            <>
              <Button variant="ghost" size="sm" icon="refresh" loading={audit.loading} onClick={() => void audit.reload()}>{tr("Re-check")}</Button>
              {has("ai") && fixCount > 0 && (
                <Button variant="primary" size="sm" icon="sparkles" disabled={!texts.data || dirty} title={dirty ? tr("Enregistrez d'abord vos modifications.") : undefined} onClick={fixAll}>
                  {tr("Tout corriger avec l'IA")} ({fixCount})
                </Button>
              )}
            </>
          }
        >
          {!a ? (
            <Loading />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-6">
                <ScoreRing score={a.score} />
                <div className="grid flex-1 grid-cols-3 gap-3 sm:max-w-md">
                  <div className="rounded-xl bg-brand/[0.07] p-4">
                    <p className="text-2xl font-bold tabular-nums text-brand-600">{a.errors}</p>
                    <p className="text-xs text-fg/55">{tr("Errors")}</p>
                  </div>
                  <div className="rounded-xl bg-amber-500/10 p-4">
                    <p className="text-2xl font-bold tabular-nums text-amber-700">{a.warnings}</p>
                    <p className="text-xs text-fg/55">{tr("Warnings")}</p>
                  </div>
                  <div className="rounded-xl bg-fg/[0.04] p-4">
                    <p className="text-2xl font-bold tabular-nums">{a.checks}</p>
                    <p className="text-xs text-fg/55">{tr("Checks")}</p>
                  </div>
                </div>
                <p className="min-w-[220px] flex-1 text-sm text-fg/60">
                  {a.score >= 85 ? tr("Great shape. Keep titles under 60 characters and descriptions between 120 and 160.") : a.score >= 60 ? tr("Good, with room to improve: fix the errors first, then the warnings.") : tr("Several important issues: start with missing titles and descriptions.")}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-fg/[0.06] pt-5">
                {(["all", "error", "warning"] as const).map((l) => (
                  <button key={l} type="button" onClick={() => setLevel(l)} className={cn("h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors", level === l ? "bg-fg text-surface" : "bg-fg/[0.05] text-fg/65 hover:text-fg")}>
                    {l === "all" ? tr("All issues") : l === "error" ? `${tr("Errors")} (${a.errors})` : `${tr("Warnings")} (${a.warnings})`}
                  </button>
                ))}
                <Select value={type} onChange={(e) => setType(e.target.value)} className="ms-auto h-8 w-auto min-w-[160px] text-[13px]">
                  <option value="">{tr("All content")}</option>
                  {["site", "page", "project", "post", "service", "production", "job"].map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABEL[t]}s
                    </option>
                  ))}
                </Select>
              </div>

              {items.length === 0 ? (
                <p className="py-10 text-center text-sm text-fg/45">
                  <Icon name="check" className="mx-auto mb-2 h-6 w-6 text-emerald-700" />
                  {tr("Nothing to fix here.")}
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-fg/[0.06] overflow-hidden rounded-xl border border-fg/[0.07]">
                  {visible.map((it) => (
                    <li key={`${it.type}-${it.id}`} className="flex flex-wrap items-start gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2">
                          <Badge>{TYPE_LABEL[it.type] || it.type}</Badge>
                          <span className="truncate font-medium">{trNode(it.title)}</span>
                        </p>
                        <ul className="mt-2 flex flex-wrap gap-1.5">
                          {it.issues.map((i, k) => (
                            <li key={k} className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs", i.level === "error" ? "bg-brand/[0.08] text-brand-600" : "bg-amber-500/10 text-amber-700")}>
                              {i.lang && <span className="font-semibold uppercase">{i.lang}</span>}
                              {tr(ISSUE_TEXT[i.code] || i.code)}
                              {i.detail && <span className="tabular-nums opacity-75">({i.detail})</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {it.view && it.type !== "site" && (
                          <a href={it.view} target="_blank" rel="noreferrer" title={tr("View on the website")} className="grid h-8 w-8 place-items-center rounded-lg text-fg/50 hover:bg-fg/5 hover:text-fg">
                            <Icon name="external" className="h-4 w-4" />
                          </a>
                        )}
                        <Link to={it.edit} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-fg/10 px-3 text-[13px] font-medium hover:bg-fg/[0.03]">
                          <Icon name="edit" className="h-3.5 w-3.5" /> {tr("Fix")}
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {items.length > 12 && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-semibold text-brand">
                  {showAll ? tr("Show less") : `Show all ${items.length}`}
                </button>
              )}
            </>
          )}
        </Card>

        {/* ---- page titles & descriptions */}
        <Card title={tr("Page titles & descriptions")} description={tr("What Google shows for each main page. Projects, articles, services and jobs have their own SEO card in their editor.")} actions={<LangTabs value={lang} onChange={setLang} />}>
          {!texts.data ? (
            <Loading />
          ) : (
            <div className="space-y-4">
              {SEO_PAGES.map((pg) => {
                const tKey = `meta.${pg.key}.title`;
                const dKey = `meta.${pg.key}.description`;
                const title = meta[tKey]?.[lang] ?? "";
                const desc = meta[dKey]?.[lang] ?? "";
                const fullTitle = pg.key === "home" ? title : title ? `${title}${SUFFIX}` : "";
                const isAr = lang === "ar";
                return (
                  <section key={pg.key} id={`meta-${pg.key}`} className="grid gap-5 rounded-xl border border-fg/[0.07] p-4 transition-shadow lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
                    <div className="space-y-3">
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        {trNode(pg.label)}
                        <a href={`/${lang}${pg.path}`} target="_blank" rel="noreferrer" className="text-fg/35 hover:text-fg" title={tr("View page")}>
                          <Icon name="external" className="h-3.5 w-3.5" />
                        </a>
                        <span className="flex-1" />
                        <AiAssist
                          mode="seo"
                          field="seo"
                          label={`SEO — ${trNode(pg.label)}`}
                          lang={lang}
                          value={[title, desc].filter(Boolean).join("\n")}
                          resource="website_page"
                          context={() => ({ page: pg.label, url: `/${lang}${pg.path}`, site_keywords: mk?.keywords?.[lang] || "" })}
                          onSeo={(r) => {
                            // The site adds " — PSIPROD" itself to every page title but the home page.
                            if (r.title) setText(tKey, pg.key === "home" ? r.title : r.title.replace(/\s*[|—–-]\s*PSIPROD\s*$/i, ""));
                            if (r.description) setText(dKey, r.description);
                          }}
                        />
                      </p>
                      <Field label={<span className="flex items-center justify-between gap-3"><span>{tr("Title")}{pg.key !== "home" && <span className="ms-1 font-normal text-fg/40">(“{SUFFIX.trim()}{tr("” is added)")}</span>}</span><Counter value={fullTitle} max={TITLE_MAX} /></span>}>
                        <Input value={title} onChange={(e) => setText(tKey, e.target.value)} dir={isAr ? "rtl" : "ltr"} />
                      </Field>
                      <Field label={<span className="flex items-center justify-between gap-3"><span>{tr("Description")}</span><Counter value={desc} max={DESC_MAX} min={DESC_MIN} /></span>}>
                        <Textarea value={desc} onChange={(e) => setText(dKey, e.target.value)} rows={3} dir={isAr ? "rtl" : "ltr"} />
                      </Field>
                    </div>
                    <div className="self-center">
                      <SerpPreview title={fullTitle} description={desc} url={`www.psiprod.com/${lang}${pg.path}`} dir={isAr ? "rtl" : "ltr"} />
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </Card>

        {/* ---- global settings */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={tr("Social sharing")} description={tr("Default image and X (Twitter) account used when a page is shared.")}>
            {!mk ? (
              <Loading />
            ) : (
              <div className="space-y-5">
                <MediaField label={tr("Default share image")} value={mk.og_image || ""} onChange={(v) => setMk({ ...mk, og_image: v })} hint={tr("1200 × 630 px. Used for pages without their own image. Leave empty for the built-in image.")} aspect="aspect-[1200/630]" />
                <Field label={tr("X (Twitter) account")} hint={tr("Shown as the site's account on X cards.")}>
                  <Input value={mk.twitter_handle || ""} onChange={(e) => setMk({ ...mk, twitter_handle: e.target.value })} placeholder={tr("@psiprodofficial")} />
                </Field>
              </div>
            )}
          </Card>
          <Card title={tr("Keywords & indexing")} actions={<LangTabs value={lang} onChange={setLang} />}>
            {!mk ? (
              <Loading />
            ) : (
              <div className="space-y-5">
                <Field
                  label={<>{tr("Main keywords")} <span className="ms-1 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span></>}
                  action={
                    <AiAssist
                      field="seo_keywords"
                      label={tr("Main keywords")}
                      lang={lang}
                      value={mk.keywords?.[lang] || ""}
                      resource="website"
                      multiline
                      onApply={(t) => setMk({ ...mk, keywords: { ...(mk.keywords || {}), [lang]: t } })}
                      onTranslate={(t) => setMk({ ...mk, keywords: { ...(mk.keywords || {}), ...t } })}
                    />
                  }
                  hint={tr("Comma-separated. Use them in titles, descriptions and articles — Google reads the text, not this list (it is still added as a meta keywords tag for other engines).")}>
                  <Textarea value={mk.keywords?.[lang] || ""} onChange={(e) => setMk({ ...mk, keywords: { ...(mk.keywords || {}), [lang]: e.target.value } })} rows={4} dir={lang === "ar" ? "rtl" : "ltr"} />
                </Field>
                <div className={cn("rounded-xl border p-4", mk.noindex ? "border-brand/30 bg-brand/[0.05]" : "border-fg/[0.07]")}>
                  <Toggle checked={!!mk.noindex} onChange={(v) => setMk({ ...mk, noindex: v })} label={tr("Hide the whole website from search engines")} hint={tr("Only for a staging copy or maintenance. When on, Google removes the website from its results.")} />
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      {jobs && (
        <AiFix
          jobs={jobs}
          saves
          onApply={applyFix}
          onClose={() => {
            setJobs(null);
            void audit.reload();
            void texts.reload();
          }}
        />
      )}

      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={() => {
        if (savedMeta) setMeta(JSON.parse(savedMeta));
        if (savedMk) setMk(JSON.parse(savedMk));
      }} />
    </>
  );
}
