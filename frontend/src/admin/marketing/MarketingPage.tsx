import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { ApiError, api } from "../../lib/api";
import type { MarketingSettings } from "../../lib/types";
import { cn } from "../../lib/utils";
import { Badge, Button, Card, Field, Icon, Input, Loading, PageHeader, SaveBar, Select, Toggle, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { tr, trNode } from "../i18n";

type Key = keyof MarketingSettings;
type Tag = { key: Key; name: string; placeholder: string; hint: string; re: RegExp; where: string };

const TAGS: Tag[] = [
  { key: "ga4_id", name: "Google Analytics 4", placeholder: "G-XXXXXXXXXX", hint: "Measurement ID", re: /^(G|AW)-[A-Z0-9]{4,20}$/i, where: "Analytics → Admin → Data streams → Web" },
  { key: "gtm_id", name: "Google Tag Manager", placeholder: "GTM-XXXXXXX", hint: "Container ID", re: /^GTM-[A-Z0-9]{4,12}$/i, where: "Tag Manager → Workspace (top bar)" },
  { key: "meta_pixel_id", name: "Meta Pixel (Facebook & Instagram ads)", placeholder: "123456789012345", hint: "Pixel / dataset ID", re: /^\d{6,20}$/, where: "Meta Events Manager → Data sources" },
  { key: "linkedin_partner_id", name: "LinkedIn Insight Tag", placeholder: "1234567", hint: "Partner ID", re: /^\d{3,12}$/, where: "Campaign Manager → Analyze → Insight Tag" },
  { key: "tiktok_pixel_id", name: "TikTok Pixel", placeholder: "CXXXXXXXXXXXXXXXXXXX", hint: "Pixel ID", re: /^[A-Z0-9]{8,30}$/i, where: "TikTok Ads Manager → Tools → Events" },
  { key: "clarity_id", name: "Microsoft Clarity (heatmaps & recordings)", placeholder: "abcdefghij", hint: "Project ID", re: /^[a-z0-9]{6,20}$/i, where: "clarity.microsoft.com → Settings → Overview" },
  { key: "hotjar_id", name: "Hotjar", placeholder: "1234567", hint: "Site ID", re: /^\d{4,12}$/, where: "Hotjar → Sites & organizations" },
];

const VERIFICATIONS: Tag[] = [
  { key: "google_site_verification", name: "Google Search Console", placeholder: "Code from content=\"…\"", hint: "HTML tag method", re: /^[A-Za-z0-9_-]{10,100}$/, where: "Search Console → Add property → URL prefix → HTML tag" },
  { key: "bing_site_verification", name: "Bing Webmaster Tools", placeholder: "Code from msvalidate.01", hint: "Meta tag method", re: /^[A-Za-z0-9]{8,64}$/, where: "Bing Webmaster → Add site → HTML Meta Tag" },
  { key: "facebook_domain_verification", name: "Meta domain verification", placeholder: "Code from facebook-domain-verification", hint: "Meta tag method", re: /^[a-z0-9]{10,64}$/i, where: "Business Settings → Brand safety → Domains" },
  { key: "pinterest_verification", name: "Pinterest", placeholder: "Code from p:domain_verify", hint: "Meta tag method", re: /^[a-z0-9]{10,64}$/i, where: "Pinterest → Settings → Claimed accounts" },
];

/** Accept a full pasted <meta …content="…"> tag and keep the code only. */
const extractCode = (v: string) => v.match(/content=["']([^"']+)["']/i)?.[1] ?? v.trim();

const MEDIUMS = ["social", "cpc", "paid_social", "email", "referral", "display", "qr", "sms", "video", "print"];
const PRESETS = [
  { label: "Instagram bio", source: "instagram", medium: "social", campaign: "bio" },
  { label: "Facebook ad", source: "facebook", medium: "paid_social", campaign: "" },
  { label: "LinkedIn post", source: "linkedin", medium: "social", campaign: "" },
  { label: "Newsletter", source: "newsletter", medium: "email", campaign: "" },
  { label: "WhatsApp", source: "whatsapp", medium: "social", campaign: "" },
  { label: "QR code (print)", source: "print", medium: "qr", campaign: "" },
  { label: "Google Ads", source: "google", medium: "cpc", campaign: "" },
];

const QUICK_LINKS = [
  { name: "Google Search Console", href: "https://search.google.com/search-console", text: "Indexing, keywords, clicks" },
  { name: "Google Analytics", href: "https://analytics.google.com/", text: "Audiences & ad conversions" },
  { name: "Google Business Profile", href: "https://business.google.com/", text: "Maps listing & reviews" },
  { name: "Google Ads", href: "https://ads.google.com/", text: "Search & YouTube campaigns" },
  { name: "Meta Business Suite", href: "https://business.facebook.com/", text: "Facebook & Instagram posts, ads, inbox" },
  { name: "LinkedIn Campaign Manager", href: "https://www.linkedin.com/campaignmanager/", text: "B2B campaigns" },
  { name: "TikTok Ads Manager", href: "https://ads.tiktok.com/", text: "TikTok campaigns" },
  { name: "Bing Webmaster Tools", href: "https://www.bing.com/webmasters", text: "Bing & ChatGPT search indexing" },
];

function TagField({ tag, value, onChange, error }: { tag: Tag; value: string; onChange: (v: string) => void; error?: boolean }) {
  const valid = !value || tag.re.test(value);
  return (
    <div className="grid gap-2 border-b border-fg/[0.06] py-4 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_260px] sm:items-center sm:gap-6">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium">
          {tag.name}
          {value && valid && <Badge tone="green">{tr("Active")}</Badge>}
        </p>
        <p className="mt-0.5 text-xs text-fg/45">
          {trNode(tag.hint)} · {tag.where}
        </p>
      </div>
      <div>
        <Input value={value} onChange={(e) => onChange(extractCode(e.target.value))} placeholder={tag.placeholder} spellCheck={false} className={cn("font-mono text-[13px]", (!valid || error) && "!border-brand")} aria-invalid={!valid || error} />
        {(!valid || error) && <p className="mt-1 text-xs text-brand-600">{tr("This does not look like a valid")} {tag.hint.toLowerCase()}.</p>}
      </div>
    </div>
  );
}

function UtmBuilder() {
  const fb = useFeedback();
  const [base, setBase] = useState(() => `${window.location.origin}/fr`);
  const [source, setSource] = useState("instagram");
  const [medium, setMedium] = useState("social");
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const [term, setTerm] = useState("");
  const [copied, setCopied] = useState(false);
  const slug = (s: string) => s.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "");

  const url = useMemo(() => {
    try {
      const u = new URL(base.trim() || window.location.origin);
      const set = (k: string, v: string) => (v ? u.searchParams.set(k, slug(v)) : u.searchParams.delete(k));
      set("utm_source", source);
      set("utm_medium", medium);
      set("utm_campaign", campaign);
      set("utm_content", content);
      set("utm_term", term);
      return u.toString();
    } catch {
      return "";
    }
  }, [base, source, medium, campaign, content, term]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <Card title={tr("Campaign link builder (UTM)")} description={tr("Tag the links you share so Analytics shows which post, ad or QR code brought each visitor.")}>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={trNode(p.label)}
            type="button"
            onClick={() => {
              setSource(p.source);
              setMedium(p.medium);
              if (p.campaign) setCampaign(p.campaign);
            }}
            className={cn("h-8 rounded-full border px-3 text-[13px] transition-colors", source === p.source && medium === p.medium ? "border-brand bg-brand/[0.06] text-brand-600" : "border-fg/10 text-fg/65 hover:text-fg")}
          >
            {trNode(p.label)}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Page URL")} className="sm:col-span-2" required>
          <Input value={base} onChange={(e) => setBase(e.target.value)} placeholder="https://www.psiprod.com/fr/works" type="url" />
        </Field>
        <Field label={tr("Source")} hint={tr("Where the link is posted: instagram, facebook, newsletter…")} required>
          <Input value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <Field label={tr("Medium")} hint={tr("Type of channel")}>
          <Select value={MEDIUMS.includes(medium) ? medium : ""} onChange={(e) => setMedium(e.target.value)}>
            {!MEDIUMS.includes(medium) && <option value="">{medium || "—"}</option>}
            {MEDIUMS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Campaign")} hint={tr("e.g. ramadan-2026, rentree, salon-auto")} required>
          <Input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="spring-2026" />
        </Field>
        <Field label={tr("Content")} hint={tr("Optional: which visual or button (A/B tests)")}>
          <Input value={content} onChange={(e) => setContent(e.target.value)} placeholder="video-teaser" />
        </Field>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-fg/55 hover:text-fg">{tr("Keyword (paid search)")}</summary>
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={tr("agence video casablanca")} className="mt-2" />
      </details>
      <div className="mt-5 flex flex-col gap-2 rounded-xl bg-fg/[0.04] p-3 sm:flex-row sm:items-center">
        <code className="min-w-0 flex-1 break-all text-[13px] text-fg/80">{url || tr("Enter a valid URL")}</code>
        <Button variant={copied ? "secondary" : "primary"} icon={copied ? "check" : "copy"} onClick={() => void copy()} disabled={!url || !slug(source) || !slug(campaign)}>
          {copied ? tr("Copied") : tr("Copy link")}
        </Button>
      </div>
    </Card>
  );
}

export default function MarketingPage() {
  const fb = useFeedback();
  const { data } = useLoad<{ marketing: MarketingSettings }>("admin/marketing/settings");
  const [form, setForm] = useState<MarketingSettings | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data) return;
    setForm(data.marketing);
    setSaved(JSON.stringify(data.marketing));
  }, [data]);

  const dirty = !!form && JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);
  const set = (k: Key, v: unknown) => {
    setForm((f) => ({ ...(f ?? {}), [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: "" }));
  };

  const save = async () => {
    if (!form) return;
    const bad = [...TAGS, ...VERIFICATIONS].filter((t) => form[t.key] && !t.re.test(String(form[t.key])));
    if (bad.length) {
      setErrors(Object.fromEntries(bad.map((t) => [t.key, "invalid"])));
      fb.error(new Error(`Please check: ${bad.map((t) => t.name).join(", ")}.`));
      return;
    }
    setSaving(true);
    try {
      const r = await api<{ marketing: MarketingSettings }>("admin/marketing/settings", { method: "PUT", json: { marketing: form } });
      setForm(r.marketing);
      setSaved(JSON.stringify(r.marketing));
      fb.success("Saved — the website uses the new settings on the next page load");
    } catch (e) {
      if (e instanceof ApiError && e.data.fields) setErrors(e.data.fields as Record<string, string>);
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const active = form ? TAGS.filter((t) => form[t.key] && t.re.test(String(form[t.key]))).length : 0;

  return (
    <>
      <PageHeader title={tr("Marketing tools")} description={tr("Tracking tags, site verification, privacy banner, newsletter and campaign links.")} />
      {!form ? (
        <Loading />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-6">
            <Card title={tr("Analytics & advertising tags")} description={tr("Paste the IDs only — the website adds the official code. Tags load only after the visitor accepts cookies.")} actions={<Badge tone={active ? "green" : "neutral"}>{active} {tr("active")}</Badge>}>
              {TAGS.map((t) => (
                <TagField key={t.key} tag={t} value={String(form[t.key] ?? "")} onChange={(v) => set(t.key, v)} error={!!errors[t.key]} />
              ))}
            </Card>
            <Card title={tr("Site verification")} description={tr("Prove to Google, Bing, Meta and Pinterest that you own psiprod.com (you can paste the whole meta tag).")}>
              {VERIFICATIONS.map((t) => (
                <TagField key={t.key} tag={t} value={String(form[t.key] ?? "")} onChange={(v) => set(t.key, v)} error={!!errors[t.key]} />
              ))}
            </Card>
            <UtmBuilder />
          </div>
          <div className="space-y-6">
            <Card title={tr("Privacy & newsletter")}>
              <div className="space-y-5">
                <Toggle
                  checked={form.consent_banner !== false}
                  onChange={(v) => set("consent_banner", v)}
                  label={tr("Cookie consent banner")}
                  hint={tr("Recommended (Moroccan law 09-08, GDPR for European visitors). Shown only when at least one tag above is set. When off, the tags load without asking.")}
                />
                <Toggle checked={form.newsletter !== false} onChange={(v) => set("newsletter", v)} label={tr("Newsletter form in the footer")} hint={tr("Sign-ups appear in Marketing → Newsletter.")} />
              </div>
            </Card>
            <Card title={tr("Built-in statistics")} description={tr("Always on, without cookies.")}>
              <ul className="space-y-2.5 text-sm text-fg/70">
                {["Visitors, page views, bounce rate", "Sources, referrers and UTM campaigns", "Countries, devices, languages", "Conversions: contact, job applications, newsletter"].map((x) => (
                  <li key={x} className="flex gap-2">
                    <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    {x}
                  </li>
                ))}
              </ul>
              <Link to="/admin/analytics" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                {tr("Open Analytics")} <Icon name="chevronRight" className="h-4 w-4 rtl:-scale-x-100" />
              </Link>
            </Card>
            <Card title={tr("Quick links")} padded={false}>
              <ul className="divide-y divide-fg/[0.06]">
                {QUICK_LINKS.map((l) => (
                  <li key={l.name}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3 hover:bg-fg/[0.03]">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{l.name}</span>
                        <span className="block text-xs text-fg/45">{l.text}</span>
                      </span>
                      <Icon name="external" className="h-4 w-4 shrink-0 text-fg/35" />
                    </a>
                  </li>
                ))}
                <li>
                  <a href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(window.location.origin + "/")}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3 hover:bg-fg/[0.03]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{tr("PageSpeed Insights")}</span>
                      <span className="block text-xs text-fg/45">{tr("Speed & Core Web Vitals of the website")}</span>
                    </span>
                    <Icon name="external" className="h-4 w-4 shrink-0 text-fg/35" />
                  </a>
                </li>
                <li>
                  <a href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(window.location.origin + "/en")}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3 hover:bg-fg/[0.03]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{tr("Rich Results Test")}</span>
                      <span className="block text-xs text-fg/45">{tr("Check the structured data (JSON-LD)")}</span>
                    </span>
                    <Icon name="external" className="h-4 w-4 shrink-0 text-fg/35" />
                  </a>
                </li>
              </ul>
            </Card>
          </div>
        </div>
      )}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={() => setForm(JSON.parse(saved))} />
    </>
  );
}
