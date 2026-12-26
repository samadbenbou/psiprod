import { SettingsFrame } from "./SettingsFrame";
import { useEffect, useMemo, useState } from "react";
import { SOCIAL_ORDER, SocialIcon, socialLabel } from "../components/Icons";
import { api } from "../lib/api";
import type { Lang } from "../lib/types";
import { cn } from "../lib/utils";
import { AiAssist } from "./ai";
import { MediaField } from "./media";
import { ADMIN_LANGS, Badge, Button, Card, Field, IconButton, Input, Loading, PageHeader, SaveBar, SearchInput, Select, Textarea, Toggle, useFeedback, useLoad, useUnsavedWarning, PhoneField } from "./ui";
import { tr, trn, trNode } from "./i18n";

/* ================================================================ texts */

type TextItem = { key: string; grp: string; label: string; kind: string; en: string | null; fr: string | null; ar: string | null; sort: number };
type TextVals = Pick<TextItem, Lang>;

export function TextsPage() {
  const fb = useFeedback();
  const { data, setData, loading } = useLoad<{ items: TextItem[] }>("admin/texts");
  const [edits, setEdits] = useState<Record<string, TextVals>>({});
  const [group, setGroup] = useState<string>("");
  const [q, setQ] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const items = data?.items ?? [];
  const groups = useMemo(() => {
    const out: { name: string; count: number; missing: number }[] = [];
    for (const it of items) {
      let g = out.find((x) => x.name === it.grp);
      if (!g) out.push((g = { name: it.grp, count: 0, missing: 0 }));
      g.count++;
      if (ADMIN_LANGS.some((l) => !String((edits[it.key] ?? it)[l.code] ?? "").trim())) g.missing++;
    }
    return out;
  }, [items, edits]);

  useEffect(() => {
    if (!group && groups.length) setGroup(groups[0].name);
  }, [groups, group]);

  const dirtyKeys = Object.keys(edits);
  useUnsavedWarning(dirtyKeys.length > 0);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((it) => {
      const v = edits[it.key] ?? it;
      if (onlyMissing && !ADMIN_LANGS.some((l) => !String(v[l.code] ?? "").trim())) return false;
      if (needle) return [it.key, it.label, v.en, v.fr, v.ar].some((s) => String(s ?? "").toLowerCase().includes(needle));
      return it.grp === group;
    });
  }, [items, edits, q, group, onlyMissing]);

  const change = (it: TextItem, lang: Lang, value: string) => {
    setEdits((cur) => {
      const base = cur[it.key] ?? { en: it.en, fr: it.fr, ar: it.ar };
      const next = { ...base, [lang]: value };
      const copy = { ...cur };
      if (next.en === it.en && next.fr === it.fr && next.ar === it.ar) delete copy[it.key];
      else copy[it.key] = next;
      return copy;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = Object.entries(edits).map(([key, v]) => ({ key, en: v.en ?? "", fr: v.fr ?? "", ar: v.ar ?? "" }));
      await api("admin/texts", { method: "PUT", json: { items: payload } });
      setData({ items: items.map((it) => (edits[it.key] ? { ...it, ...edits[it.key] } : it)) });
      setEdits({});
      fb.success(trn(payload.length, "{n} text saved — the website is updated", "{n} texts saved — the website is updated"));
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <Loading />;

  return (
    <>
      <PageHeader title={tr("Website texts")} description={tr("Every heading, paragraph, button and SEO description of the website, in English, French and Arabic. Changes go live as soon as you save.")} />
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <SearchInput value={q} onChange={setQ} placeholder={tr("Search all texts in every language…")} className="min-w-[220px] flex-1" />
        <Toggle checked={onlyMissing} onChange={setOnlyMissing} label={tr("Only missing translations")} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav className={cn("flex gap-1 overflow-x-auto pb-1 lg:sticky lg:top-6 lg:flex-col lg:self-start lg:overflow-visible", q && "opacity-40")}>
          {groups.map((g) => (
            <button
              key={g.name}
              type="button"
              onClick={() => {
                setGroup(g.name);
                setQ("");
              }}
              className={cn(
                "flex shrink-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors",
                group === g.name && !q ? "bg-ink font-medium text-white" : "text-fg/65 hover:bg-fg/5 hover:text-fg",
              )}
            >
              <span>{g.name}</span>
              <span className={cn("text-xs", group === g.name && !q ? "text-white/50" : "text-fg/35")}>
                {g.missing > 0 && <span className="me-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />}
                {g.count}
              </span>
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-3">
          {visible.length === 0 && <p className="rounded-2xl border border-dashed border-fg/10 py-14 text-center text-sm text-fg/45">{tr("No text matches.")}</p>}
          {visible.map((it) => {
            const v = edits[it.key] ?? it;
            const long = it.kind === "textarea" || Math.max(...ADMIN_LANGS.map((l) => String(v[l.code] ?? "").length)) > 70;
            return (
              <div key={it.key} className={cn("rounded-2xl border bg-surface p-4 sm:p-5", edits[it.key] ? "border-amber-400/60 shadow-[0_0_0_3px_rgba(251,191,36,0.12)]" : "border-fg/[0.07]")}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {it.label || it.key}
                    {q && <span className="ms-2 font-normal text-fg/40">· {it.grp}</span>}
                  </p>
                  <code className="text-[11px] text-fg/35">{it.key}</code>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {ADMIN_LANGS.map((l) => {
                    const val = String(v[l.code] ?? "");
                    const props = {
                      value: val,
                      dir: l.code === "ar" ? "rtl" : "ltr",
                      onChange: (e: { target: { value: string } }) => change(it, l.code, e.target.value),
                      className: cn(!val.trim() && "!border-amber-400/70 bg-amber-50/50"),
                      "aria-label": `${trNode(it.label)} (${trNode(l.label)})`,
                    } as const;
                    return (
                      <div key={l.code}>
                        <div className="mb-1 flex min-h-[28px] items-center gap-2">
                          <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-fg/40">{l.short}</span>
                          <AiAssist
                            field={`text_${l.code}`}
                            label={it.label || it.key}
                            lang={l.code}
                            value={val}
                            resource="website_texts"
                            compact
                            multiline={long}
                            context={() => ({ key: it.key, section: it.grp, ...Object.fromEntries(ADMIN_LANGS.map((x) => [`text_${x.code}`, String(v[x.code] ?? "")])) })}
                            onApply={(t) => change(it, l.code, t)}
                            onTranslate={(t) => Object.entries(t).forEach(([code, text]) => change(it, code as Lang, text ?? ""))}
                          />
                        </div>
                        {long ? <Textarea {...props} rows={Math.min(8, Math.max(3, Math.ceil(val.length / 55)))} /> : <Input {...props} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <SaveBar dirty={dirtyKeys.length > 0} saving={saving} onSave={() => void save()} onReset={() => setEdits({})} label={tr(dirtyKeys.length > 1 ? "{n} unsaved changes" : "{n} unsaved change", { n: dirtyKeys.length })} />
        </div>
      </div>
    </>
  );
}

/* ============================================================= settings */

type SettingsForm = {
  site_name: string;
  default_lang: Lang;
  notify_email: string;
  contact_email: string;
  phones: string[];
  whatsapp: string;
  address: Record<Lang, string>;
  map_query: string;
  social_handle: string;
  socials: Record<string, string>;
  showreel_url: string;
  hero_video: string;
};

function toForm(s: Record<string, unknown>): SettingsForm {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const addr = (s.address && typeof s.address === "object" ? s.address : {}) as Record<string, unknown>;
  const socials = (s.socials && typeof s.socials === "object" ? s.socials : {}) as Record<string, unknown>;
  return {
    site_name: str(s.site_name) || "PSIPROD",
    default_lang: (["en", "fr", "ar"].includes(str(s.default_lang)) ? s.default_lang : "en") as Lang,
    notify_email: str(s.notify_email),
    contact_email: str(s.contact_email),
    phones: Array.isArray(s.phones) ? s.phones.map(String) : [],
    whatsapp: str(s.whatsapp),
    address: { en: str(addr.en), fr: str(addr.fr), ar: str(addr.ar) },
    map_query: str(s.map_query),
    social_handle: str(s.social_handle),
    socials: Object.fromEntries(SOCIAL_ORDER.map((k) => [k, str(socials[k])])),
    showreel_url: str(s.showreel_url),
    hero_video: str(s.hero_video),
  };
}

const SITE_GROUPS: Parameters<typeof SettingsFrame>[0]["groups"] = [
  { title: "Général", tone: "red", items: [{ key: "general", title: "General", icon: "settings", hint: "Nom, langue et e-mail des messages" }] },
  {
    title: "Contact",
    tone: "green",
    items: [
      { key: "contact", title: "Contact details", icon: "idcard", hint: "Téléphones, WhatsApp et adresse" },
      { key: "social", title: "Social networks", icon: "share", hint: "Liens affichés sur le site" },
    ],
  },
  { title: "Page d'accueil", tone: "orange", items: [{ key: "videos", title: "Videos", icon: "video", hint: "Showreel et vidéo de fond" }] },
];

export function SettingsPage() {
  const fb = useFeedback();
  const { data, loading } = useLoad<{ settings: Record<string, unknown> }>("admin/settings");
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) {
      const f = toForm(data.settings);
      setForm(f);
      setSaved(JSON.stringify(f));
    }
  }, [data]);

  const dirty = !!form && JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);

  if (loading || !form) return <Loading />;

  const set = <K extends keyof SettingsForm>(k: K, v: SettingsForm[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    setSaving(true);
    try {
      const clean = { ...form, phones: form.phones.map((p) => p.trim()).filter(Boolean), whatsapp: form.whatsapp.replace(/[^\d+]/g, "") };
      const r = await api<{ settings: Record<string, unknown> }>("admin/settings", { method: "PUT", json: { settings: clean } });
      const f = toForm(r.settings);
      setForm(f);
      setSaved(JSON.stringify(f));
      fb.success("Settings saved");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title={tr("Settings")}
        description={tr("Contact details, social networks, videos and general options of the website.")}
        actions={
          <Button variant="primary" icon="check" loading={saving} disabled={!dirty} onClick={() => void save()}>
            {tr("Save")}
          </Button>
        }
      />
      <SettingsFrame groups={SITE_GROUPS}>
        {(section) => (
          <>
            {section === "contact" && (
              <Card title={tr("Contact details")} description={tr("Shown on the Contact page and in the footer.")}>
                <div className="space-y-5">
                  <Field label={tr("Public e-mail")}>
                    <Input type="email" value={form.contact_email} onChange={(e) => set("contact_email", e.target.value)} />
                  </Field>
                  <Field label={tr("Phone numbers")}>
                    <div className="space-y-2">
                      {form.phones.map((p, i) => (
                        <div key={i} className="flex gap-2">
                          <PhoneField value={p} onChange={(v) => set("phones", form.phones.map((x, k) => (k === i ? v : x)))} aria-label={tr("Phone numbers")} className="flex-1" />
                          <IconButton icon="trash" label={tr("Remove number")} className="h-10 w-10" onClick={() => set("phones", form.phones.filter((_, k) => k !== i))} />
                        </div>
                      ))}
                      <Button size="sm" icon="plus" onClick={() => set("phones", [...form.phones, ""])}>
                        {tr("Add a number")}
                      </Button>
                    </div>
                  </Field>
                  <Field label={tr("WhatsApp number")} hint={tr("Leave empty to hide the WhatsApp button.")} htmlFor="site-whatsapp">
                    <PhoneField id="site-whatsapp" value={form.whatsapp} onChange={(v) => set("whatsapp", v)} />
                  </Field>
                  {ADMIN_LANGS.map((l) => (
                    <Field key={l.code} label={`Address — ${trNode(l.label)}`}>
                      <Input value={form.address[l.code]} dir={l.code === "ar" ? "rtl" : "ltr"} onChange={(e) => set("address", { ...form.address, [l.code]: e.target.value })} />
                    </Field>
                  ))}
                  <Field label={tr("Google Maps search")} hint={tr("Address used for the map on the Contact page.")}>
                    <Input value={form.map_query} onChange={(e) => set("map_query", e.target.value)} />
                  </Field>
                </div>
              </Card>
            )}
            {section === "social" && (
              <Card title={tr("Social networks")} description={tr("Leave a field empty to hide that network.")}>
                <div className="space-y-3">
                  <Field label={tr("Handle")} hint={tr("Displayed next to the icons.")}>
                    <Input value={form.social_handle} onChange={(e) => set("social_handle", e.target.value)} placeholder={tr("@psiprodofficial")} />
                  </Field>
                  {SOCIAL_ORDER.map((k) => (
                    <div key={k} className="flex items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ink text-white">
                        <SocialIcon name={k} className="h-4 w-4" />
                      </span>
                      <Input value={form.socials[k] ?? ""} onChange={(e) => set("socials", { ...form.socials, [k]: e.target.value })} placeholder={`${socialLabel(k)} URL`} aria-label={socialLabel(k)} type="url" />
                    </div>
                  ))}
                </div>
              </Card>
            )}
            {section === "general" && (
              <Card title={tr("General")}>
                <div className="space-y-5">
                  <Field label={tr("Site name")}>
                    <Input value={form.site_name} onChange={(e) => set("site_name", e.target.value)} />
                  </Field>
                  <Field label={tr("Default language")} hint={tr("Used when the visitor's browser language is not English, French or Arabic.")}>
                    <Select value={form.default_lang} onChange={(e) => set("default_lang", e.target.value as Lang)}>
                      {ADMIN_LANGS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {trNode(l.label)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={tr("Notification e-mail")} hint={tr("Messages sent through the contact form are forwarded to this address. They are always saved in the Messages inbox too.")}>
                    <Input type="email" value={form.notify_email} onChange={(e) => set("notify_email", e.target.value)} />
                  </Field>
                </div>
              </Card>
            )}
            {section === "videos" && (
              <Card title={tr("Videos")} description={tr("Upload MP4 files in Media, or paste a YouTube / Vimeo link.")}>
                <div className="grid gap-6 md:grid-cols-2">
                  <MediaField label={tr("Showreel (Play button on the home page)")} kind="video" value={form.showreel_url} onChange={(v) => set("showreel_url", v)} hint={tr("YouTube, Vimeo or MP4. Leave empty to hide the Play showreel button.")} />
                  <MediaField label={tr("Home hero background video")} kind="video" value={form.hero_video} onChange={(v) => set("hero_video", v)} hint={tr("Optional short, muted MP4 loop (under 10 MB) played behind the home title.")} />
                </div>
              </Card>
            )}
          </>
        )}
      </SettingsFrame>
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={() => setForm(JSON.parse(saved))} />
      <p className="mt-6 text-xs text-fg/40">
        {tr("Tip: languages, page titles and Google descriptions are edited in")} <Badge>{tr("Website texts → SEO")}</Badge>.
      </p>
    </>
  );
}
