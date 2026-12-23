import { Link } from "react-router";
import type { CopyByLang } from "../../lib/types";
import { Card, Field, Icon, Input, Loading, PageHeader, SaveBar, Select, Toggle } from "../ui";
import { tr } from "../i18n";
import { CopyFields, useSettings } from "./shared";

type Settings = {
  enabled: boolean;
  trigger: "delay" | "scroll" | "exit";
  delay_seconds: number;
  scroll_percent: number;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order: number;
  valid_days: number;
  copy: CopyByLang;
};

export default function PopupPage() {
  const { form, set, dirty, saving, save, reset } = useSettings<Settings>("admin/popup");
  const num = (k: "delay_seconds" | "scroll_percent" | "discount_value" | "min_order" | "valid_days", min: number, max?: number) => (
    <Input type="number" min={min} max={max} value={form?.[k] ?? ""} onChange={(e) => set(k, Number(e.target.value))} />
  );
  return (
    <>
      <PageHeader title="Offer popup" description="A window on the home page that offers a welcome discount for an e-mail address. A visitor who closes it does not see it again in that language, and one who signs up never sees it again." />
      {!form ? (
        <Loading />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Card title="Texts" description="Write {off} where the discount should appear.">
            <CopyFields
              copy={form.copy}
              onChange={(c) => set("copy", c)}
              fields={[
                { key: "title", label: "Title", text: "popup.title", max: 120 },
                { key: "text", label: "Text", text: "popup.text", long: true, max: 600 },
                { key: "button", label: "Button", text: "popup.button", max: 40 },
              ]}
            />
          </Card>
          <div className="space-y-6">
            <Card title="Display">
              <div className="space-y-5">
                <Toggle checked={form.enabled} onChange={(v) => set("enabled", v)} label="Show the popup" hint="On the home page, in every language of the website." />
                <Field label="Opens" hint={form.trigger === "exit" ? "Phones have no pointer that leaves the page: the delay below is used there." : undefined}>
                  <Select value={form.trigger} onChange={(e) => set("trigger", e.target.value as Settings["trigger"])}>
                    <option value="delay">{tr("After a delay")}</option>
                    <option value="scroll">{tr("After scrolling")}</option>
                    <option value="exit">{tr("When the visitor is about to leave")}</option>
                  </Select>
                </Field>
                {form.trigger === "scroll" ? <Field label="Part of the page scrolled (%)">{num("scroll_percent", 1, 100)}</Field> : <Field label="Delay (seconds)">{num("delay_seconds", 1, 600)}</Field>}
              </div>
            </Card>
            <Card title="Welcome discount" description="Each person gets their own code, for one booking.">
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Type">
                    <Select value={form.discount_type} onChange={(e) => set("discount_type", e.target.value as Settings["discount_type"])}>
                      <option value="percent">{tr("Percentage")}</option>
                      <option value="fixed">{tr("Amount (MAD)")}</option>
                    </Select>
                  </Field>
                  <Field label="Value">{num("discount_value", 1, form.discount_type === "percent" ? 100 : undefined)}</Field>
                </div>
                <Field label="Minimum price (MAD)" hint="0 = no minimum">
                  {num("min_order", 0)}
                </Field>
                <Field label="Valid for (days)">{num("valid_days", 1, 3650)}</Field>
                <Link to="/admin/leads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                  {tr("See the people who signed up")} <Icon name="chevronRight" className="h-4 w-4 rtl:-scale-x-100" />
                </Link>
              </div>
            </Card>
          </div>
        </div>
      )}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={reset} />
    </>
  );
}
