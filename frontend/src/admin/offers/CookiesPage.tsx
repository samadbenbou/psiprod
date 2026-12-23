import { useEffect, useState } from "react";
import { inkOn } from "../../components/marketing/CookieBanner";
import { api } from "../../lib/api";
import type { CookieCategory, MarketingSettings, PromoSettings } from "../../lib/types";
import { TAGS, TagField } from "../marketing/MarketingPage";
import { Card, Field, Input, Loading, PageHeader, SaveBar, Select, Toggle, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { tr } from "../i18n";
import { CopyFields, useSettings } from "./shared";

type Settings = PromoSettings["cookies"];

const COLORS: { key: "color_bg" | "color_text" | "color_button"; label: string }[] = [
  { key: "color_bg", label: "Background" },
  { key: "color_text", label: "Text" },
  { key: "color_button", label: "Buttons" },
];

export default function CookiesPage() {
  const fb = useFeedback();
  const s = useSettings<Settings>("admin/cookies");
  const { data } = useLoad<{ marketing: MarketingSettings }>("admin/marketing/settings");
  const [tags, setTags] = useState<Record<string, string> | null>(null);
  const [savedTags, setSavedTags] = useState("");
  useEffect(() => {
    if (!data) return;
    const ids = Object.fromEntries(TAGS.map((t) => [t.key, String(data.marketing[t.key] ?? "")]));
    setTags(ids);
    setSavedTags(JSON.stringify(ids));
  }, [data]);
  const tagsDirty = !!tags && JSON.stringify(tags) !== savedTags;
  useUnsavedWarning(tagsDirty);

  const save = () => {
    const bad = TAGS.filter((t) => tags?.[t.key] && !t.re.test(tags[t.key]));
    if (bad.length) return fb.error(new Error(`${tr("Please check:")} ${bad.map((t) => t.name).join(", ")}`));
    void s.save(async () => {
      if (!tagsDirty) return;
      await api("admin/marketing/settings", { method: "PUT", json: { marketing: tags } });
      setSavedTags(JSON.stringify(tags));
    });
  };

  const { form, set } = s;
  return (
    <>
      <PageHeader title="Cookie banner" description="Ask visitors before loading analytics and advertising tags. They can change their choice at any time from the footer." />
      {!form || !tags ? (
        <Loading />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-6">
            <Card title="Tracking tags" description="Paste the IDs only. A tag loads once the visitor accepts its category.">
              {TAGS.map((t) => (
                <div key={t.key} className="border-b border-fg/[0.06] py-4 first:pt-0 last:border-b-0 last:pb-0 [&>div:first-child]:border-b-0 [&>div:first-child]:pb-3 [&>div:first-child]:pt-0">
                  <TagField tag={t} value={tags[t.key]} onChange={(v) => setTags({ ...tags, [t.key]: v })} />
                  <div className="flex items-center gap-3 text-xs text-fg/55 sm:justify-end">
                    {tr("Loads with")}
                    <Select value={form.categories[t.key]} onChange={(e) => set("categories", { ...form.categories, [t.key]: e.target.value as CookieCategory })} className="w-[180px]" aria-label={`${t.name}: ${tr("Loads with")}`}>
                      <option value="analytics">{tr("Analytics cookies")}</option>
                      <option value="marketing">{tr("Marketing cookies")}</option>
                    </Select>
                  </div>
                </div>
              ))}
            </Card>
            <Card title="Texts">
              <CopyFields
                copy={form.copy}
                onChange={(c) => set("copy", c)}
                fields={[
                  { key: "title", label: "Title", text: "cookies.title", max: 120 },
                  { key: "text", label: "Text", text: "cookies.text", long: true, max: 800 },
                  { key: "accept", label: "Accept button", text: "cookies.accept_all", max: 40 },
                  { key: "reject", label: "Reject button", text: "cookies.reject", max: 40 },
                  { key: "manage", label: "Preferences button", text: "cookies.manage", max: 40 },
                ]}
              />
            </Card>
          </div>
          <div className="space-y-6">
            <Card title="Banner">
              <div className="space-y-5">
                <Toggle checked={form.enabled} onChange={(v) => set("enabled", v)} label="Show the banner" hint="Recommended (Moroccan law 09-08, GDPR for European visitors). When it is off, the tags load without asking." />
                <Field label="Banner position">
                  <Select value={form.position} onChange={(e) => set("position", e.target.value as Settings["position"])}>
                    <option value="corner">{tr("Card in the corner")}</option>
                    <option value="bar">{tr("Bar at the bottom")}</option>
                  </Select>
                </Field>
                {COLORS.map((c) => (
                  <Field key={c.key} label={tr(c.label)}>
                    <div className="flex gap-2">
                      <input type="color" value={/^#[0-9a-f]{6}$/i.test(form[c.key]) ? form[c.key] : "#000000"} onChange={(e) => set(c.key, e.target.value)} className="h-10 w-12 cursor-pointer rounded-lg border border-fg/[0.12] bg-surface p-1" aria-label={tr(c.label)} />
                      <Input value={form[c.key]} onChange={(e) => set(c.key, e.target.value)} maxLength={7} dir="ltr" className="font-mono" />
                    </div>
                  </Field>
                ))}
                <div className="rounded-xl p-4 text-sm" style={{ background: form.color_bg, color: form.color_text }}>
                  <p>{tr("Preview")}</p>
                  <span className="mt-3 inline-block rounded-full px-4 py-2 text-xs font-semibold" style={{ background: form.color_button, color: /^#[0-9a-f]{6}$/i.test(form.color_button) ? inkOn(form.color_button) : undefined }}>
                    {tr("Accept all")}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
      <SaveBar
        dirty={s.dirty || tagsDirty}
        saving={s.saving}
        onSave={save}
        onReset={() => {
          s.reset();
          setTags(JSON.parse(savedTags));
        }}
      />
    </>
  );
}
