import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { Credential, Lang, Tool } from "../../lib/types";
import { cn } from "../../lib/utils";
import { DEFAULT_CCM, DEFAULT_TOOLS, toolMonogram } from "../../components/careers/data";
import { MediaField } from "../media";
import { ADMIN_LANGS, Button, Card, Field, Icon, IconButton, Input, LangTabs, Loading, PageHeader, SaveBar, Textarea, Toggle, useFeedback, useUnsavedWarning } from "../ui";
import { tr } from "../i18n";

type State = { tools: Tool[]; ccm: Credential };

const TEXT_DEFAULTS: Record<"title" | "text", Record<Lang, string>> = {
  title: { en: "Filming certificate & authorization", fr: "Certificat et autorisation de tournage", ar: "شهادة وترخيص التصوير" },
  text: {
    en: "PSIPROD holds a filming certificate and shooting authorization issued by the Centre Cinématographique Marocain (CCM) in Rabat…",
    fr: "PSIPROD est titulaire d'un certificat et d'une autorisation de tournage délivrés par le Centre Cinématographique Marocain (CCM) à Rabat…",
    ar: "تتوفر PSIPROD على شهادة وترخيص للتصوير صادرين عن المركز السينمائي المغربي (CCM) بالرباط…",
  },
};

/** Software list and filming authorization shown on the Team, About and Careers pages (settings tools / credentials). */
export default function StudioPage() {
  const fb = useFeedback();
  const [form, setForm] = useState<State | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [logoOpen, setLogoOpen] = useState<number | null>(null);

  useEffect(() => {
    api<{ settings: Record<string, unknown> }>("admin/settings")
      .then(({ settings }) => {
        const tools = Array.isArray(settings.tools) ? (settings.tools as Tool[]) : DEFAULT_TOOLS;
        const creds = (settings.credentials && typeof settings.credentials === "object" ? settings.credentials : {}) as { ccm?: Credential };
        const state: State = { tools: tools.map((t) => ({ name: t.name || "", short: t.short || "", category: t.category || "", logo: t.logo || "" })), ccm: { ...DEFAULT_CCM, ...(creds.ccm || {}) } };
        setForm(state);
        setSaved(JSON.stringify(state));
      })
      .catch((e) => fb.error(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirty = !!form && JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);
  if (!form) return <Loading />;

  const setTool = (i: number, patch: Partial<Tool>) => setForm({ ...form, tools: form.tools.map((t, k) => (k === i ? { ...t, ...patch } : t)) });
  const move = (i: number, d: -1 | 1) => {
    const next = [...form.tools];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setForm({ ...form, tools: next });
  };
  const setCcm = (patch: Partial<Credential>) => setForm({ ...form, ccm: { ...form.ccm, ...patch } });
  const ccmText = (k: "title" | "text") => String((form.ccm as Record<string, unknown>)[`${k}_${lang}`] ?? "");
  const missing = Object.fromEntries(ADMIN_LANGS.map((l) => [l.code, ["title", "text"].filter((k) => !String((form.ccm as Record<string, unknown>)[`${k}_${l.code}`] ?? "").trim()).length])) as Partial<Record<Lang, number>>;

  const save = async () => {
    setSaving(true);
    try {
      const tools = form.tools.filter((t) => t.name.trim()).map((t) => ({ name: t.name.trim(), short: (t.short || "").trim(), category: (t.category || "").trim(), logo: t.logo || "" }));
      await api("admin/settings", { method: "PUT", json: { settings: { tools, credentials: { ccm: form.ccm } } } });
      const next = { ...form, tools };
      setForm(next);
      setSaved(JSON.stringify(next));
      fb.success("Saved — the website is up to date");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title={tr("Studio & tools")}
        description={tr("The software your team uses and your filming authorization, shown on the Team, About and Careers pages.")}
        actions={
          <>
            <a href="/en/team" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-fg/60 hover:bg-fg/5 hover:text-fg">
              <Icon name="external" className="h-4 w-4" /> {tr("View the Team page")}
            </a>
            <Button variant="primary" icon="check" loading={saving} disabled={!dirty} onClick={() => void save()}>
              {tr("Save")}
            </Button>
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card
          title={tr("Tools & software")}
          description={tr("In display order. Without a logo, a neutral tile shows the short label. Only upload logos you are allowed to use.")}
          actions={
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => setForm({ ...form, tools: DEFAULT_TOOLS.map((t) => ({ ...t, logo: "" })) })}>
              {tr("Default list")}
            </Button>
          }
          padded={false}
        >
          <ul>
            {form.tools.map((tool, i) => (
              <li key={i} className="border-b border-fg/[0.06] px-4 py-3 last:border-b-0 sm:px-5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLogoOpen(logoOpen === i ? null : i)}
                    title={tool.logo ? tr("Change logo") : tr("Add a logo")}
                    className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink text-[13px] font-semibold text-white"
                  >
                    {tool.logo ? <img src={tool.logo} alt="" className="h-3/5 w-3/5 object-contain" /> : toolMonogram(tool) || "?"}
                  </button>
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,2fr)_80px_minmax(0,1fr)]">
                    <Input value={tool.name} onChange={(e) => setTool(i, { name: e.target.value })} placeholder={tr("Software name")} aria-label={tr("Name")} />
                    <Input value={tool.short || ""} onChange={(e) => setTool(i, { short: e.target.value.slice(0, 4) })} placeholder={tr("Short")} aria-label={tr("Short label")} maxLength={4} />
                    <Input value={tool.category || ""} onChange={(e) => setTool(i, { category: e.target.value })} placeholder={tr("Category (3D, Video…)")} aria-label={tr("Category")} />
                  </div>
                  <div className="flex shrink-0 items-center">
                    <IconButton icon="up" label={tr("Move up")} onClick={() => move(i, -1)} disabled={i === 0} />
                    <IconButton icon="down" label={tr("Move down")} onClick={() => move(i, 1)} disabled={i === form.tools.length - 1} />
                    <IconButton icon="trash" label={tr("Remove")} className="hover:text-brand" onClick={() => setForm({ ...form, tools: form.tools.filter((_, k) => k !== i) })} />
                  </div>
                </div>
                {logoOpen === i && (
                  <div className="mt-3 rounded-xl bg-raised p-3">
                    <MediaField label={tr("Logo (optional)")} value={tool.logo || ""} onChange={(v) => setTool(i, { logo: v })} aspect="aspect-square" hint={tr("SVG or transparent PNG, shown on a dark background.")} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="border-t border-fg/[0.06] p-3 sm:px-5">
            <Button size="sm" icon="plus" onClick={() => setForm({ ...form, tools: [...form.tools, { name: "", short: "", category: "", logo: "" }] })}>
              {tr("Add software")}
            </Button>
          </div>
        </Card>

        <div className="space-y-6">
          <Card title={tr("Filming authorization (CCM)")} description={tr("Certificate and shooting authorization from the Centre Cinématographique Marocain, Rabat.")}>
            <div className="space-y-5">
              <Toggle checked={form.ccm.enabled !== false} onChange={(v) => setCcm({ enabled: v })} label={tr("Show on the website")} hint={tr("Team, About and Careers pages.")} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={tr("Issued by")}>
                  <Input value={form.ccm.authority || ""} onChange={(e) => setCcm({ authority: e.target.value })} />
                </Field>
                <Field label={tr("City")}>
                  <Input value={form.ccm.city || ""} onChange={(e) => setCcm({ city: e.target.value })} />
                </Field>
                <Field label={tr("Authorization number")} hint={tr("Shown only when filled in.")}>
                  <Input value={form.ccm.number || ""} onChange={(e) => setCcm({ number: e.target.value })} placeholder={tr("As written on the document")} />
                </Field>
                <Field label={tr("Year")} hint={tr("Shown only when filled in.")}>
                  <Input value={form.ccm.year || ""} onChange={(e) => setCcm({ year: e.target.value.slice(0, 20) })} placeholder={String(new Date().getFullYear())} />
                </Field>
              </div>
              <MediaField label={tr("Document (optional)")} kind="any" value={form.ccm.document || ""} onChange={(v) => setCcm({ document: v })} aspect="aspect-[2/1]" hint={tr("PDF or image. When set, a “View the document” link is shown.")} />
            </div>
          </Card>

          <Card title={tr("Text")} description={tr("Leave empty to use the default wording.")} actions={<LangTabs value={lang} onChange={setLang} missing={missing} />}>
            <div className="space-y-5">
              <Field label={<>{tr("Title")} <span className="ms-1.5 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span></>}>
                <Input value={ccmText("title")} onChange={(e) => setCcm({ [`title_${lang}`]: e.target.value } as Partial<Credential>)} placeholder={TEXT_DEFAULTS.title[lang]} dir={lang === "ar" ? "rtl" : "ltr"} />
              </Field>
              <Field label={<>{tr("Text")} <span className="ms-1.5 text-[11px] font-normal uppercase tracking-wide text-fg/35">{lang}</span></>}>
                <Textarea value={ccmText("text")} onChange={(e) => setCcm({ [`text_${lang}`]: e.target.value } as Partial<Credential>)} rows={5} placeholder={TEXT_DEFAULTS.text[lang]} dir={lang === "ar" ? "rtl" : "ltr"} />
              </Field>
            </div>
          </Card>

          <Card title={tr("Preview")}>
            <div className="rounded-xl bg-ink p-5 text-white">
              <div className="grid gap-3 sm:grid-cols-2">
                {form.tools
                  .filter((t) => t.name.trim())
                  .slice(0, 8)
                  .map((t, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.05] text-xs font-semibold">
                        {t.logo ? <img src={t.logo} alt="" className="h-3/5 w-3/5 object-contain" /> : toolMonogram(t)}
                      </span>
                      <span className="truncate text-sm">{t.name}</span>
                    </div>
                  ))}
              </div>
              {form.ccm.enabled !== false && (
                <p className={cn("mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80")}>
                  <span className="h-2 w-2 rounded-full bg-brand" /> {tr("Filming authorized by the CCM,")} {form.ccm.city || tr("Rabat")}
                  {form.ccm.number ? ` · N° ${form.ccm.number}` : ""}
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={() => setForm(JSON.parse(saved))} />
    </>
  );
}
