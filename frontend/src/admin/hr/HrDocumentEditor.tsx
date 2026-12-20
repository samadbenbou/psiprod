/** Générateur de documents RH: employee, type, language, fields → live A4 preview, print, PDF, saved record. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button, Card, Field, IconButton, Input, Loading, PageHeader, Select, Textarea, Toggle, useFeedback, useUnsavedWarning } from "../ui";
import { CONTRACTS, formatNumber, money, today } from "../biz/calc";
import { Alert, Menu, Pill } from "../biz/components";
import { LangSwitch } from "../biz/ContractParts";
import { AuthPanel } from "../biz/AuthPanel";
import { ScaledPaper } from "../biz/DocumentView";
import { PaperStage } from "../biz/paper";
import { downloadBlob, pdfName, printStage, renderPdf } from "../biz/pdf";
import type { Staff } from "../biz/types";
import { HrDocView, type HrRender } from "./HrDocView";
import { computePayslip, defaultDependants, periodEnd, seniorityRate, serviceYears } from "./payroll";
import { useHrContext } from "./store";
import { HR_FIELDS, HR_META, HR_TYPES, PAYSLIP_NOTE, defaultFields, type Fields } from "./templates";
import type { Employee, HrContext, HrDoc, HrLang, HrType, PayslipInput, Ytd } from "./types";
import { tr, trn, trNode, uiLang } from "../i18n";

type Form = {
  type: HrType;
  staff_id: number | null;
  lang: HrLang;
  date: string;
  period: string;
  number: string;
  employee: Employee;
  fields: Fields;
  payslip: PayslipInput;
  signatory: { name: string; title: string };
  place: string;
};

const FAMILY: Record<string, string> = { "": "—", single: "Célibataire", married: "Marié(e)", divorced: "Divorcé(e)", widowed: "Veuf / veuve" };

export function employeeFromStaff(s: Staff | null | undefined): Employee {
  return {
    name: s?.name || "",
    gender: s?.gender || "",
    matricule: s?.matricule || "",
    cin: s?.cin || "",
    cnss_number: s?.cnss_number || "",
    birth_date: s?.birth_date || "",
    birth_place: s?.birth_place || "",
    nationality: s?.nationality || "",
    address: s?.address || "",
    city: s?.city || "",
    job_title: s?.role || "",
    department: s?.department || "",
    category: s?.category || "",
    contract: s?.contract || "",
    start_date: s?.start_date || "",
    end_date: s?.end_date || "",
    base_salary: s?.base_salary || 0,
    family_status: s?.family_status || "",
    children: s?.children || 0,
    bank_name: s?.bank_name || "",
    rib: s?.rib || "",
  };
}

function defaultPayslip(e: Employee, ctx: HrContext, period: string): PayslipInput {
  const sc = ctx.settings.payroll;
  return {
    base_salary: e.base_salary || 0,
    working_days: sc.working_days,
    absence_days: 0,
    seniority_years: serviceYears(e.start_date, periodEnd(period) || today()),
    seniority_rate: null,
    overtime_day: 0,
    overtime_night: 0,
    overtime_rest: 0,
    items: [],
    dependants: defaultDependants(e, sc),
    cimr_rate: 0,
    deductions: [],
    leave_taken: 0,
    leave_balance: 0,
    payment_method: "transfer",
    payment_date: periodEnd(period) || today(),
  };
}

const signatoryOf = (ctx: HrContext, lang: HrLang) => ({ name: ctx.settings.signatory.name || ctx.biz.contract.representative || "", title: ctx.settings.signatory.title[lang] || "" });

function newForm(ctx: HrContext, type: HrType, staff: Staff | null, lang: HrLang): Form {
  const date = today();
  const period = date.slice(0, 7);
  const e = employeeFromStaff(staff);
  return {
    type,
    staff_id: staff?.id ?? null,
    lang,
    date,
    period,
    number: "",
    employee: e,
    fields: defaultFields(type, e, date),
    payslip: defaultPayslip(e, ctx, period),
    signatory: signatoryOf(ctx, lang),
    place: ctx.settings.place[lang] || ctx.biz.company.city || "",
  };
}

export function HrDocumentEditor() {
  const { id } = useParams();
  const docId = id ? Number(id) : null;
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const fb = useFeedback();
  const { ctx, error } = useHrContext();
  const [form, setForm] = useState<Form | null>(null);
  const [initial, setInitial] = useState("");
  const [saved, setSaved] = useState<HrDoc | null>(null);
  const [autoNumber, setAutoNumber] = useState("");
  const [editNumber, setEditNumber] = useState(false);
  const [ytd, setYtd] = useState<Ytd | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showEmployee, setShowEmployee] = useState(false);
  const [mobilePreview, setMobilePreview] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const loadedFor = useRef<string>("");

  // load an existing document, or start a new one (?staff=&type=&lang=)
  useEffect(() => {
    if (!ctx) return;
    const key = docId ? `id:${docId}` : `new:${sp.toString()}`;
    if (loadedFor.current === key || (docId && saved?.id === docId)) return;
    loadedFor.current = key;
    let alive = true;
    (async () => {
      try {
        if (docId) {
          const r = await api<{ item: HrDoc }>(`admin/biz/hr-documents/${docId}`);
          if (!alive) return;
          const d = r.item;
          const f: Form = {
            type: d.type,
            staff_id: d.staff_id,
            lang: d.lang,
            date: d.date,
            period: d.period || d.date.slice(0, 7),
            number: d.number,
            employee: { ...employeeFromStaff(null), ...d.data.employee },
            fields: d.data.fields || {},
            payslip: d.data.payslip || defaultPayslip(d.data.employee, ctx, d.period || d.date.slice(0, 7)),
            signatory: d.data.signatory || signatoryOf(ctx, d.lang),
            place: d.data.place || ctx.settings.place[d.lang],
          };
          setSaved(d);
          setForm(f);
          setInitial(JSON.stringify(f));
          return;
        }
        const type = (HR_TYPES as string[]).includes(sp.get("type") || "") ? (sp.get("type") as HrType) : "work_attestation";
        const lang = (["fr", "ar", "en"] as HrLang[]).find((l) => l === sp.get("lang")) || "fr";
        const staff = ctx.staff.find((s) => s.id === Number(sp.get("staff"))) || null;
        const f = newForm(ctx, type, staff, lang);
        setSaved(null);
        setForm(f);
        setInitial(JSON.stringify(f));
        const n = await api<{ number: string }>(`admin/biz/hr-documents/next-number?date=${f.date}`).catch(() => ({ number: formatNumber(ctx.biz.numbering.hr, Number(f.date.slice(0, 4)), ctx.biz.numbering.hr.start) }));
        if (alive) setAutoNumber(n.number);
      } catch (e) {
        fb.error(e);
        nav("/admin/hr-documents", { replace: true });
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, docId, sp]);

  // year-to-date totals of the earlier payslips of the same employee
  useEffect(() => {
    if (form?.type !== "payslip" || !form.staff_id || !/^\d{4}-\d{2}$/.test(form.period)) return setYtd(null);
    api<Ytd>(`admin/biz/hr-documents/ytd?staff_id=${form.staff_id}&period=${form.period}${saved ? `&exclude=${saved.id}` : ""}`)
      .then(setYtd)
      .catch(() => setYtd(null));
  }, [form?.type, form?.staff_id, form?.period, saved]);

  const dirty = !!form && JSON.stringify(form) !== initial;
  useUnsavedWarning(dirty && !busy);

  const result = useMemo(() => (form && ctx && form.type === "payslip" ? computePayslip(form.payslip, ctx.settings.payroll) : undefined), [form, ctx]);
  const render: HrRender | null = useMemo(
    () =>
      form
        ? {
            type: form.type,
            lang: form.lang,
            number: (saved ? form.number : editNumber ? form.number : autoNumber) || "RH-…",
            date: form.date,
            period: form.period,
            data: { employee: form.employee, fields: form.fields, payslip: form.type === "payslip" ? form.payslip : undefined, result, ytd: form.type === "payslip" ? ytd || undefined : undefined, signatory: form.signatory, place: form.place },
            verify: saved?.verify,
          }
        : null,
    [form, result, ytd, saved, editNumber, autoNumber],
  );

  if (error) return <Alert title={tr("Documents RH indisponibles")}>{tr("Impossible de charger les données RH.")}</Alert>;
  if (!ctx || !form || !render) return <Loading label={tr("Chargement du générateur…")} />;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setEmp = (patch: Partial<Employee>) => setForm((f) => (f ? { ...f, employee: { ...f.employee, ...patch } } : f));
  const setField = (k: string, v: Fields[string]) => setForm((f) => (f ? { ...f, fields: { ...f.fields, [k]: v } } : f));
  const setPay = (patch: Partial<PayslipInput>) => setForm((f) => (f ? { ...f, payslip: { ...f.payslip, ...patch } } : f));
  const rtl = form.lang === "ar";
  const dir = rtl ? "rtl" : "ltr";

  const pickStaff = (sid: number | null) => {
    const s = ctx.staff.find((x) => x.id === sid) || null;
    const e = employeeFromStaff(s);
    setForm({ ...form, staff_id: sid, employee: e, fields: defaultFields(form.type, e, form.date), payslip: defaultPayslip(e, ctx, form.period) });
  };
  const pickType = (type: HrType) => setForm({ ...form, type, fields: defaultFields(type, form.employee, form.date), payslip: form.type === type ? form.payslip : defaultPayslip(form.employee, ctx, form.period) });
  const pickLang = (lang: HrLang) => {
    const sig = signatoryOf(ctx, form.lang);
    setForm({
      ...form,
      lang,
      signatory: { ...form.signatory, title: form.signatory.title === sig.title ? ctx.settings.signatory.title[lang] : form.signatory.title },
      place: form.place === ctx.settings.place[form.lang] ? ctx.settings.place[lang] : form.place,
    });
  };

  const errors: string[] = [];
  if (!form.employee.name.trim()) errors.push("Salarié");
  if (!form.date) errors.push("Date");

  const save = async (): Promise<HrDoc | null> => {
    if (errors.length) {
      fb.error(new Error(`À compléter : ${errors.join(", ")}.`));
      return null;
    }
    const body = {
      type: form.type,
      staff_id: form.staff_id,
      lang: form.lang,
      date: form.date,
      period: form.type === "payslip" ? form.period : "",
      number: saved || editNumber ? form.number : "",
      data: render.data,
    };
    const r = saved ? await api<{ item: HrDoc }>(`admin/biz/hr-documents/${saved.id}`, { method: "PUT", json: body }) : await api<{ item: HrDoc }>("admin/biz/hr-documents", { method: "POST", json: body });
    const next = { ...form, number: r.item.number };
    setSaved((p) => ({ ...r.item, verify: r.item.verify ?? p?.verify }));
    setForm(next);
    setInitial(JSON.stringify(next));
    if (!saved) {
      loadedFor.current = `id:${r.item.id}`;
      nav(`/admin/hr-documents/${r.item.id}`, { replace: true });
    }
    return r.item;
  };
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(null);
    }
  };
  /** Print / PDF always use the saved number: save first when needed. */
  const ensureSaved = async () => (!saved || dirty ? await save() : saved);
  const waitRender = () => new Promise((r) => setTimeout(r, 120));

  const doSave = () =>
    run("save", async () => {
      const d = await save();
      if (d) fb.success(`Document ${d.number} enregistré.`);
    });
  const doPrint = () =>
    run("print", async () => {
      const d = await ensureSaved();
      if (!d) return;
      await waitRender();
      await printStage("a4");
    });
  const doPdf = () =>
    run("pdf", async () => {
      const d = await ensureSaved();
      if (!d || !stageRef.current) return;
      await waitRender();
      downloadBlob(await renderPdf(stageRef.current, "a4"), pdfName(d.number, d.staff_name));
    });
  const remove = async () => {
    if (!saved) return;
    if (!(await fb.confirm({ title: `Supprimer le document ${saved.number} ?`, text: "Il disparaît de l’historique. Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
    await run("del", async () => {
      await api(`admin/biz/hr-documents/${saved.id}`, { method: "DELETE" });
      fb.success("Document supprimé.");
      nav("/admin/hr-documents");
    });
  };

  const staffOptions = ctx.staff;

  return (
    <div className="pb-24">
      <PageHeader
        title={saved ? `${tr(HR_META[form.type].label)} ${saved.number}` : tr("Nouveau document RH")}
        back="/admin/hr-documents"
        description={saved ? `${saved.staff_name} · émis le ${saved.date.split("-").reverse().join("/")}${saved.created_by_name ? ` par ${saved.created_by_name}` : ""}` : tr("Choisissez le salarié et le type de document ; l’aperçu A4 se met à jour en direct.")}
        actions={
          <>
            <Button icon="download" loading={busy === "pdf"} onClick={doPdf}>
              {tr("PDF")}
            </Button>
            <Button icon="printer" loading={busy === "print"} onClick={doPrint}>
              {tr("Imprimer")}
            </Button>
            <Button variant="primary" icon="check" loading={busy === "save"} onClick={doSave} disabled={!!saved && !dirty}>
              {saved ? (dirty ? tr("Enregistrer") : tr("Enregistré")) : tr("Enregistrer")}
            </Button>
            {saved && (
              <Menu
                items={[
                  { label: "Nouveau document pour ce salarié", icon: "plus", to: `/admin/hr-documents/new?staff=${form.staff_id ?? ""}&lang=${form.lang}` },
                  { label: "", divider: true },
                  { label: "Supprimer", icon: "trash", danger: true, onClick: remove },
                ]}
              />
            )}
          </>
        }
      />

      <div className="mb-4 xl:hidden">
        <Button icon={mobilePreview ? "edit" : "eye"} onClick={() => setMobilePreview((v) => !v)}>
          {mobilePreview ? tr("Revenir au formulaire") : tr("Voir l’aperçu")}
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className={cn("min-w-0 space-y-6", mobilePreview && "hidden xl:block")}>
          <Card title={tr("Document")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr("Type de document")} className="sm:col-span-2">
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-3" role="radiogroup" aria-label={tr("Type de document")}>
                  {HR_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={form.type === t}
                      onClick={() => pickType(t)}
                      className={cn("rounded-xl border px-3 py-2 text-start text-[13px] transition-colors", form.type === t ? "border-fg bg-fg text-surface" : "border-fg/[0.1] hover:border-fg/30")}
                    >
                      <span className="block font-semibold leading-snug">{tr(HR_META[t].label)}</span>
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={tr("Salarié")} required className="sm:col-span-2" hint={form.staff_id ? undefined : tr("Choisissez une fiche du personnel, ou saisissez les informations du salarié ci-dessous.")}>
                <Select value={form.staff_id ?? ""} onChange={(e) => pickStaff(Number(e.target.value) || null)}>
                  <option value="">{tr("— Choisir dans le personnel —")}</option>
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.role ? ` — ${s.role}` : ""}
                      {s.status === "left" ? tr(" (sorti)") : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={tr("Langue du document")}>
                <LangSwitch value={form.lang} onChange={pickLang} />
              </Field>
              <Field label={tr("Date du document")} required>
                <Input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
              </Field>
              {form.type === "payslip" && (
                <Field label={tr("Période de paie")} required>
                  <Input
                    type="month"
                    value={form.period}
                    onChange={(e) => {
                      const period = e.target.value;
                      setForm({ ...form, period, payslip: { ...form.payslip, seniority_years: serviceYears(form.employee.start_date, periodEnd(period) || today()), payment_date: periodEnd(period) || form.payslip.payment_date } });
                    }}
                  />
                </Field>
              )}
              <Field label={tr("Numéro")} hint={!saved && !editNumber ? tr("Attribué à l’enregistrement.") : undefined}>
                <div className="flex gap-1.5">
                  <Input value={saved || editNumber ? form.number : autoNumber} disabled={!saved && !editNumber} onChange={(e) => set("number", e.target.value)} className="font-mono" />
                  {!saved && (
                    <IconButton
                      icon={editNumber ? "refresh" : "edit"}
                      label={editNumber ? tr("Numérotation automatique") : tr("Saisir un numéro")}
                      className="h-10 w-10 shrink-0 border border-fg/[0.12]"
                      onClick={() => {
                        setEditNumber((v) => !v);
                        set("number", editNumber ? "" : autoNumber);
                      }}
                    />
                  )}
                </div>
              </Field>
            </div>
          </Card>

          <Card
            title={tr("Salarié")}
            description={tr("Copie de la fiche au moment de l’émission. Les changements ici ne concernent que ce document (mettez la fiche à jour dans Personnel).")}
            actions={
              <Button size="sm" variant="ghost" icon={showEmployee ? "collapse" : "edit"} onClick={() => setShowEmployee((v) => !v)}>
                {showEmployee ? tr("Réduire") : tr("Modifier")}
              </Button>
            }
          >
            {!showEmployee ? (
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
                <span className="font-semibold">{form.employee.name || <span className="text-brand-600">{tr("Nom manquant")}</span>}</span>
                <span className="text-fg/60">{form.employee.job_title || tr("Fonction ?")}</span>
                <span className="text-fg/60">{tr("CIN")} {form.employee.cin || "—"}</span>
                <span className="text-fg/60">CNSS {form.employee.cnss_number || "—"}</span>
                <span className="text-fg/60">{tr("Entrée")} {form.employee.start_date ? form.employee.start_date.split("-").reverse().join("/") : "—"}</span>
                {(!form.employee.cin || !form.employee.start_date || !form.employee.job_title) && (
                  <Pill tone="amber" dot={false}>
                    {tr("Dossier incomplet")}
                  </Pill>
                )}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label={tr("Nom et prénom")} required className="sm:col-span-2">
                  <Input value={form.employee.name} dir="auto" onChange={(e) => setEmp({ name: e.target.value })} />
                </Field>
                <Field label={tr("Civilité")}>
                  <Select value={form.employee.gender} onChange={(e) => setEmp({ gender: e.target.value as Employee["gender"] })}>
                    <option value="">—</option>
                    <option value="m">{tr("Monsieur")}</option>
                    <option value="f">{tr("Madame")}</option>
                  </Select>
                </Field>
                <Field label={tr("Fonction")}>
                  <Input value={form.employee.job_title} dir={dir} onChange={(e) => setEmp({ job_title: e.target.value })} />
                </Field>
                <Field label={tr("Service")}>
                  <Input value={form.employee.department} dir={dir} onChange={(e) => setEmp({ department: e.target.value })} />
                </Field>
                <Field label={tr("Catégorie / échelon")}>
                  <Input value={form.employee.category} onChange={(e) => setEmp({ category: e.target.value })} />
                </Field>
                <Field label={tr("CIN")}>
                  <Input value={form.employee.cin} onChange={(e) => setEmp({ cin: e.target.value })} />
                </Field>
                <Field label={tr("N° CNSS")}>
                  <Input value={form.employee.cnss_number} onChange={(e) => setEmp({ cnss_number: e.target.value })} />
                </Field>
                <Field label={tr("Matricule")}>
                  <Input value={form.employee.matricule} onChange={(e) => setEmp({ matricule: e.target.value })} />
                </Field>
                <Field label={tr("Contrat")}>
                  <Select value={form.employee.contract} onChange={(e) => setEmp({ contract: e.target.value })}>
                    <option value="">—</option>
                    {Object.entries(CONTRACTS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={tr("Date d’entrée")}>
                  <Input type="date" value={form.employee.start_date} onChange={(e) => setEmp({ start_date: e.target.value })} />
                </Field>
                <Field label={tr("Date de sortie")}>
                  <Input type="date" value={form.employee.end_date} onChange={(e) => setEmp({ end_date: e.target.value })} />
                </Field>
                <Field label={tr("Salaire de base mensuel (MAD)")}>
                  <Input type="number" min={0} step="0.01" value={form.employee.base_salary || ""} onChange={(e) => setEmp({ base_salary: Math.max(0, Number(e.target.value)) })} />
                </Field>
                <Field label={tr("Situation familiale")}>
                  <Select value={form.employee.family_status} onChange={(e) => setEmp({ family_status: e.target.value as Employee["family_status"] })}>
                    {Object.entries(FAMILY).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={tr("Enfants à charge")}>
                  <Input type="number" min={0} max={30} value={form.employee.children} onChange={(e) => setEmp({ children: Math.max(0, Math.round(Number(e.target.value))) })} />
                </Field>
                <Field label={tr("Adresse")} className="sm:col-span-2">
                  <Input value={form.employee.address} dir="auto" onChange={(e) => setEmp({ address: e.target.value })} />
                </Field>
                <Field label={tr("Ville")}>
                  <Input value={form.employee.city} dir="auto" onChange={(e) => setEmp({ city: e.target.value })} />
                </Field>
                <Field label={tr("RIB")} className="sm:col-span-2">
                  <Input value={form.employee.rib} onChange={(e) => setEmp({ rib: e.target.value })} />
                </Field>
              </div>
            )}
          </Card>

          {form.type === "payslip" ? (
            <PayslipCard form={form} setPay={setPay} ctx={ctx} result={result} ytd={ytd} />
          ) : (
            HR_FIELDS[form.type].length > 0 && (
              <Card title={tr("Contenu — {type}", { type: tr(HR_META[form.type].label) })} description={tr(HR_META[form.type].hint)}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {HR_FIELDS[form.type].map((fd) => {
                    const v = form.fields[fd.key];
                    const cls = fd.wide || fd.kind === "textarea" || fd.kind === "positions" ? "sm:col-span-2" : undefined;
                    if (fd.kind === "toggle")
                      return (
                        <div key={fd.key} className={cn("sm:col-span-2")}>
                          <Toggle checked={v !== false} onChange={(x) => setField(fd.key, x)} label={trNode(fd.label)} hint={trNode(fd.hint)} />
                        </div>
                      );
                    if (fd.kind === "positions") {
                      const list = (Array.isArray(v) ? v : []) as Record<string, string>[];
                      const upd = (next: Record<string, string>[]) => setField(fd.key, next);
                      return (
                        <Field key={fd.key} label={trNode(fd.label)} className={cls} hint={tr("Un poste par ligne ; la période globale reprend les dates d’entrée et de sortie du salarié.")}>
                          <div className="space-y-2">
                            {list.map((p, i) => (
                              <div key={i} className="grid grid-cols-[minmax(0,1fr)_140px_140px_32px] items-end gap-2">
                                <Input value={p.title || ""} dir={dir} placeholder={tr("Poste")} onChange={(e) => upd(list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} aria-label={tr("Poste")} />
                                <Input type="date" value={p.from || ""} onChange={(e) => upd(list.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} aria-label={tr("Du")} />
                                <Input type="date" value={p.to || ""} onChange={(e) => upd(list.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} aria-label={tr("Au")} />
                                <IconButton icon="trash" label={tr("Retirer")} onClick={() => upd(list.filter((_, j) => j !== i))} />
                              </div>
                            ))}
                            <Button size="sm" icon="plus" onClick={() => upd([...list, { title: "", from: "", to: "" }])}>
                              {tr("Ajouter un poste")}
                            </Button>
                          </div>
                        </Field>
                      );
                    }
                    return (
                      <Field key={fd.key} label={trNode(fd.label)} hint={trNode(fd.hint)} className={cls}>
                        {fd.kind === "textarea" ? (
                          <Textarea rows={4} dir={fd.localized ? dir : undefined} value={String(v ?? "")} onChange={(e) => setField(fd.key, e.target.value)} />
                        ) : fd.kind === "select" ? (
                          <Select value={String(v ?? "")} onChange={(e) => setField(fd.key, e.target.value)}>
                            {fd.options?.map((o) => (
                              <option key={o.value} value={o.value}>
                                {trNode(o.label)}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Input
                            type={fd.kind === "number" ? "number" : fd.kind === "date" ? "date" : "text"}
                            dir={fd.localized ? dir : undefined}
                            min={fd.kind === "number" ? 0 : undefined}
                            step={fd.kind === "number" ? "any" : undefined}
                            value={fd.kind === "number" ? (Number(v) || "") : String(v ?? "")}
                            onChange={(e) => setField(fd.key, fd.kind === "number" ? Math.max(0, Number(e.target.value)) : e.target.value)}
                          />
                        )}
                      </Field>
                    );
                  })}
                </div>
              </Card>
            )
          )}

          <Card title={tr("Signature")} description={tr("Signataire pour la société (réglage par défaut dans Documents RH → Paramètres).")}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={tr("Signataire")}>
                <Input value={form.signatory.name} dir="auto" onChange={(e) => set("signatory", { ...form.signatory, name: e.target.value })} />
              </Field>
              <Field label={tr("Qualité")}>
                <Input value={trNode(form.signatory.title)} dir={dir} onChange={(e) => set("signatory", { ...form.signatory, title: e.target.value })} />
              </Field>
              <Field label={tr("Fait à")}>
                <Input value={form.place} dir={dir} onChange={(e) => set("place", e.target.value)} />
              </Field>
            </div>
          </Card>
          {saved && (
            <AuthPanel
              endpoint={`admin/biz/hr-documents/${saved.id}`}
              kind="hr"
              verify={saved.verify}
              print={ctx.biz.print}
              issued
              onChange={(v) => setSaved((p) => (p ? { ...p, verify: v } : p))}
            />
          )}
          {errors.length > 0 && <p className="text-[13px] text-brand-600">{tr("À compléter :")} {errors.join(", ")}.</p>}
        </div>

        <aside className={cn("min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:self-start xl:overflow-y-auto", !mobilePreview && "hidden xl:block")}>
          <div className="rounded-2xl bg-fg/[0.04] p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-[13px] font-semibold text-fg/70">{tr(HR_META[form.type].label)} {tr("— aperçu A4")}</p>
              <LangSwitch value={form.lang} onChange={pickLang} />
            </div>
            <div className="overflow-hidden rounded-md shadow-[0_8px_40px_rgba(0,0,0,0.12)]">
              <ScaledPaper>
                <HrDocView doc={render} biz={ctx.biz} settings={ctx.settings} />
              </ScaledPaper>
            </div>
          </div>
        </aside>
      </div>

      <PaperStage>
        <HrDocView ref={stageRef} doc={render} biz={ctx.biz} settings={ctx.settings} />
      </PaperStage>
    </div>
  );
}

/* ------------------------------------------------------------------ payslip inputs */

const QUICK_ITEMS: { label: Record<HrLang, string>; taxable: boolean }[] = [
  { label: { fr: "Prime de rendement", ar: "منحة المردودية", en: "Performance bonus" }, taxable: true },
  { label: { fr: "Commission", ar: "عمولة", en: "Commission" }, taxable: true },
  { label: { fr: "Prime exceptionnelle", ar: "منحة استثنائية", en: "Exceptional bonus" }, taxable: true },
  { label: { fr: "Indemnité de transport", ar: "التعويض عن النقل", en: "Transport allowance" }, taxable: false },
  { label: { fr: "Prime de panier", ar: "التعويض عن السلة", en: "Meal allowance" }, taxable: false },
  { label: { fr: "Indemnité de représentation", ar: "التعويض عن التمثيل", en: "Representation allowance" }, taxable: false },
];

function PayslipCard({ form, setPay, ctx, result, ytd }: { form: Form; setPay: (p: Partial<PayslipInput>) => void; ctx: HrContext; result: ReturnType<typeof computePayslip> | undefined; ytd: Ytd | null }) {
  const p = form.payslip;
  const sc = ctx.settings.payroll;
  const numIn = (label: string, value: number, onChange: (v: number) => void, props: { step?: string; hint?: string; max?: number } = {}) => (
    <Field label={tr(label)} hint={trNode(props.hint)}>
      <Input type="number" min={0} max={props.max} step={props.step || "any"} value={value || value === 0 ? value : ""} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} className="tabular-nums" />
    </Field>
  );
  const autoRate = seniorityRate(sc, p.seniority_years);
  return (
    <Card title={tr("Éléments de paie")} description={tr("Saisissez les éléments du mois ; CNSS, AMO, frais professionnels et IR sont calculés selon le barème des paramètres.")}>
      <Alert tone="amber" icon="alert" title={PAYSLIP_NOTE}>
        {tr("Barème IR mensuel 2025, CNSS 4,48 % plafonnée à 6 000 MAD, AMO 2,26 %, frais professionnels 35 % / 25 %. Modifiable dans Documents RH → Paramètres.")}
      </Alert>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {numIn("Salaire de base mensuel", p.base_salary, (v) => setPay({ base_salary: v }), { step: "0.01" })}
        {numIn("Jours ouvrables du mois", p.working_days, (v) => setPay({ working_days: v || sc.working_days }), { max: 31 })}
        {numIn("Jours d’absence non payés", p.absence_days, (v) => setPay({ absence_days: v }), { max: 31 })}
        {numIn("Ancienneté (années)", p.seniority_years, (v) => setPay({ seniority_years: Math.floor(v) }), { hint: "Calculée depuis la date d’entrée." })}
        <Field label={tr("Taux d’ancienneté (%)")} hint={p.seniority_rate == null ? tr("Barème : {n} %", { n: autoRate }) : tr("Taux saisi à la main.")}>
          <div className="flex gap-1.5">
            <Input type="number" min={0} max={100} step="any" value={p.seniority_rate ?? autoRate} onChange={(e) => setPay({ seniority_rate: Math.max(0, Number(e.target.value) || 0) })} className="min-w-0 flex-1 tabular-nums" />
            {p.seniority_rate != null && <IconButton icon="refresh" label={tr("Revenir au barème")} className="h-10 w-10 shrink-0 border border-fg/[0.12]" onClick={() => setPay({ seniority_rate: null })} />}
          </div>
        </Field>
        {numIn("Personnes à charge (IR)", p.dependants, (v) => setPay({ dependants: Math.min(sc.family_max, Math.round(v)) }), { hint: tr("Max {max} — {amount} MAD / mois chacune.", { max: sc.family_max, amount: sc.family_deduction }), max: sc.family_max })}
        {numIn(tr("Heures supp. +{n} %", { n: sc.overtime_day }), p.overtime_day, (v) => setPay({ overtime_day: v }))}
        {numIn(tr("Heures supp. +{n} %", { n: sc.overtime_night }), p.overtime_night, (v) => setPay({ overtime_night: v }))}
        {numIn(tr("Heures supp. +{n} %", { n: sc.overtime_rest }), p.overtime_rest, (v) => setPay({ overtime_rest: v }))}
        {numIn("CIMR salarié (%)", p.cimr_rate, (v) => setPay({ cimr_rate: Math.min(20, v) }), { hint: "0 si non affilié." })}
        {numIn("Congés pris ce mois (jours)", p.leave_taken, (v) => setPay({ leave_taken: v }))}
        {numIn("Solde de congés (jours)", p.leave_balance, (v) => setPay({ leave_balance: v }))}
        <Field label={tr("Mode de paiement")}>
          <Select value={p.payment_method} onChange={(e) => setPay({ payment_method: e.target.value })}>
            <option value="transfer">{tr("Virement")}</option>
            <option value="cash">{tr("Espèces")}</option>
            <option value="check">{tr("Chèque")}</option>
          </Select>
        </Field>
        <Field label={tr("Date de paiement")}>
          <Input type="date" value={p.payment_date} onChange={(e) => setPay({ payment_date: e.target.value })} />
        </Field>
      </div>

      <div className="mt-6">
        <p className="mb-2 text-sm font-semibold">{tr("Primes & indemnités")}</p>
        <div className="space-y-2">
          {p.items.map((it, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_120px_auto_32px] items-center gap-2">
              <Input value={trNode(it.label)} dir={form.lang === "ar" ? "rtl" : "ltr"} onChange={(e) => setPay({ items: p.items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} aria-label={tr("Libellé")} />
              <Input type="number" min={0} step="0.01" value={it.amount || ""} onChange={(e) => setPay({ items: p.items.map((x, j) => (j === i ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)) })} className="text-end tabular-nums" aria-label={tr("Montant")} />
              <button
                type="button"
                onClick={() => setPay({ items: p.items.map((x, j) => (j === i ? { ...x, taxable: !x.taxable } : x)) })}
                className={cn("h-10 rounded-lg border px-2.5 text-[12px] font-medium", it.taxable ? "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300")}
                title={tr("Basculer imposable / non imposable")}
              >
                {it.taxable ? tr("Imposable") : tr("Non imposable")}
              </button>
              <IconButton icon="trash" label={tr("Retirer")} onClick={() => setPay({ items: p.items.filter((_, j) => j !== i) })} />
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {QUICK_ITEMS.map((q) => (
            <button key={q.label.fr} type="button" onClick={() => setPay({ items: [...p.items, { label: q.label[form.lang], taxable: q.taxable, amount: 0 }] })} className="rounded-lg border border-dashed border-fg/20 px-2.5 py-1 text-[12px] text-fg/65 hover:border-fg/40 hover:text-fg">
              + {q.label[uiLang()] || q.label.fr}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-fg/45">{tr("Les indemnités non imposables (transport, panier, représentation…) sont exonérées dans les limites prévues par la réglementation ; au-delà, saisissez la part excédentaire comme imposable.")}</p>
      </div>

      <div className="mt-6">
        <p className="mb-2 text-sm font-semibold">{tr("Retenues diverses (après net)")}</p>
        <div className="space-y-2">
          {p.deductions.map((d, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_120px_32px] items-center gap-2">
              <Input value={trNode(d.label)} dir={form.lang === "ar" ? "rtl" : "ltr"} onChange={(e) => setPay({ deductions: p.deductions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} aria-label={tr("Libellé")} />
              <Input type="number" min={0} step="0.01" value={d.amount || ""} onChange={(e) => setPay({ deductions: p.deductions.map((x, j) => (j === i ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)) })} className="text-end tabular-nums" aria-label={tr("Montant")} />
              <IconButton icon="trash" label={tr("Retirer")} onClick={() => setPay({ deductions: p.deductions.filter((_, j) => j !== i) })} />
            </div>
          ))}
        </div>
        <Button className="mt-2" size="sm" icon="plus" onClick={() => setPay({ deductions: [...p.deductions, { label: form.lang === "ar" ? "تسبيق على الأجر" : form.lang === "en" ? "Salary advance" : "Avance sur salaire", amount: 0 }] })}>
          {tr("Avance / retenue")}
        </Button>
      </div>

      {result && (
        <dl className="mt-6 grid gap-x-6 gap-y-1.5 rounded-xl bg-fg/[0.03] p-4 text-sm sm:grid-cols-2">
          {(
            [
              ["Salaire brut imposable", result.sbi],
              ["CNSS salarié", result.cnss],
              ["AMO salarié", result.amo],
              [tr("Frais professionnels ({n} %)", { n: result.fp_rate }), result.fp],
              ["Net imposable", result.sni],
              [tr("IR ({rate} %, {n} à charge)", { rate: result.ir_rate, n: result.family_count }), result.ir],
              ["Charges patronales", result.employer.total],
              ["Coût employeur", result.cost],
            ] as [string, number][]
          ).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-fg/55">{tr(k)}</dt>
              <dd className="tabular-nums">{money(v)}</dd>
            </div>
          ))}
          <div className="mt-2 flex items-baseline justify-between rounded-lg bg-fg px-3 py-2 text-surface sm:col-span-2">
            <dt className="font-semibold">{tr("Net à payer")}</dt>
            <dd className="text-lg font-bold tabular-nums">{money(result.net_to_pay)}</dd>
          </div>
          {ytd && ytd.months > 0 && <p className="text-xs text-fg/45 sm:col-span-2">{trn(ytd.months, "Cumuls : {n} bulletin antérieur de l’année inclus.", "Cumuls : {n} bulletins antérieurs de l’année inclus.")}</p>}
        </dl>
      )}
    </Card>
  );
}

