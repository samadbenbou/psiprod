/** Documents RH: issue attestations, certificates and payslips; history with reprint; payroll scale & signatory settings. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button, Card, Empty, Field, Icon, IconButton, Input, PageHeader, SaveBar, SearchInput, Select, Toggle, useFeedback, useUnsavedWarning } from "../ui";
import { dateFr } from "../biz/calc";
import { Alert, Menu, Pill, SkeletonRows, TableWrap, Tabs, Td, Th, Toolbar, useSort } from "../biz/components";
import { monthL } from "../biz/doc-i18n";
import { PaperStage } from "../biz/paper";
import { downloadBlob, pdfName, printStage, renderPdf } from "../biz/pdf";
import { HrDocView } from "./HrDocView";
import { setHrSettings, useHrContext } from "./store";
import { HR_META, HR_TYPES, PAYSLIP_NOTE } from "./templates";
import type { HrDoc, HrLang, HrSettings, HrType, PayrollScale } from "./types";
import { tr, trNode } from "../i18n";
import { useRowSelect } from "../select";

type Tab = "history" | "settings";
const LANG_SHORT: Record<HrLang, string> = { fr: "FR", ar: "AR", en: "EN" };

export function HrDocumentsPage() {
  // the tab follows the URL hash, so links to /admin/hr-documents#settings work from this page too
  const { hash } = useLocation();
  const nav = useNavigate();
  const tab: Tab = hash === "#settings" ? "settings" : "history";
  return (
    <div>
      <PageHeader
        title={tr("Documents RH")}
        description={tr("Attestations et certificats de travail, attestations de salaire, bulletins de paie, attestations de stage et de congé, ordres de mission — en français, arabe ou anglais, prêts à imprimer et signer.")}
        actions={
          <Link to="/admin/hr-documents/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
            <Icon name="plus" className="h-[18px] w-[18px]" /> {tr("Nouveau document")}
          </Link>
        }
      />
      <Tabs<Tab>
        tabs={[
          { id: "history", label: "Documents émis", icon: "history" },
          { id: "settings", label: "Barème de paie & signataire", icon: "settings" },
        ]}
        value={tab}
        onChange={(t) => nav({ hash: t === "settings" ? "settings" : "" }, { replace: true })}
        className="mb-5"
      />
      {tab === "history" ? <History /> : <HrSettingsPanel />}
    </div>
  );
}

/* ------------------------------------------------------------------ history */

function History() {
  const fb = useFeedback();
  const nav = useNavigate();
  const { ctx } = useHrContext();
  const [rows, setRows] = useState<HrDoc[] | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"" | HrType>("");
  const [staff, setStaff] = useState<number | null>(null);
  const [year, setYear] = useState("");
  const [printing, setPrinting] = useState<HrDoc | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pending = useRef<"print" | "pdf" | null>(null);

  const load = async () => {
    try {
      const p = new URLSearchParams({ full: "1" });
      if (staff) p.set("staff_id", String(staff));
      if (type) p.set("type", type);
      if (year) p.set("year", year);
      const r = await api<{ items: HrDoc[] }>(`admin/biz/hr-documents?${p}`);
      setRows(r.items);
    } catch (e) {
      fb.error(e);
      setRows([]);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, type, year]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((d) => !s || `${d.number} ${d.staff_name} ${trNode(d.title)} ${tr(HR_META[d.type]?.label ?? "")}`.toLowerCase().includes(s));
  }, [rows, q]);
  const { sorted, by } = useSort(filtered, { key: "date", dir: "desc" }, (d, k) => (k === "number" ? d.number : k === "staff" ? d.staff_name : k === "type" ? HR_META[d.type]?.label : `${d.date}-${String(d.id).padStart(8, "0")}`));
  const years = useMemo(() => {
    const y = new Date().getFullYear();
    return [y, y - 1, y - 2, y - 3].map(String);
  }, []);

  // reprint / PDF straight from the list: render the stored document off-screen, then print or export it
  useEffect(() => {
    if (!printing || !pending.current) return;
    const action = pending.current;
    const t = setTimeout(async () => {
      try {
        if (action === "print") await printStage("a4");
        else if (stageRef.current) downloadBlob(await renderPdf(stageRef.current, "a4"), pdfName(printing.number, printing.staff_name));
      } catch (e) {
        fb.error(e);
      } finally {
        pending.current = null;
      }
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printing]);
  const output = async (d: HrDoc, action: "print" | "pdf") => {
    // the list has no authenticity block: read it from the document (if that fails, the copy prints without the QR)
    const verify = await api<{ item: HrDoc }>(`admin/biz/hr-documents/${d.id}`)
      .then((r) => r.item.verify)
      .catch(() => null);
    pending.current = action;
    setPrinting({ ...d, verify });
  };

  const remove = async (d: HrDoc) => {
    if (!(await fb.confirm({ title: `Supprimer le document ${d.number} ?`, text: "Il disparaît de l’historique. Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/biz/hr-documents/${d.id}`, { method: "DELETE" });
      fb.success("Document supprimé.");
      void load();
    } catch (e) {
      fb.error(e);
    }
  };

  const sel = useRowSelect({ rows: sorted, path: (r) => `admin/biz/hr-documents/${r.id}`, text: "Il disparaît de l’historique. Cette action est définitive.", onDeleted: () => void load() });

  return (
    <>
      {sel.bar}
      <div className="mb-6 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {HR_TYPES.map((t) => (
          <Link
            key={t}
            to={`/admin/hr-documents/new?type=${t}${staff ? `&staff=${staff}` : ""}`}
            className="group flex items-start gap-3 rounded-2xl border border-fg/[0.07] bg-surface p-3.5 transition-colors hover:border-fg/20"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-fg/[0.05] text-fg/70 group-hover:bg-brand/10 group-hover:text-brand-600">
              <Icon name={HR_META[t].icon} className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-semibold">
                {tr(HR_META[t].label)}
                {HR_META[t].optional && (
                  <Pill tone="neutral" dot={false}>
                    {tr("Lettre")}
                  </Pill>
                )}
              </span>
              <span className="block text-xs leading-snug text-fg/50">{tr(HR_META[t].hint)}</span>
            </span>
          </Link>
        ))}
      </div>

      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder={tr("N°, salarié, type…")} className="w-full sm:w-64" />
        <Select value={staff ?? ""} onChange={(e) => setStaff(Number(e.target.value) || null)} className="w-full sm:w-56" aria-label={tr("Salarié")}>
          <option value="">{tr("Tous les salariés")}</option>
          {(ctx?.staff || []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select value={type} onChange={(e) => setType(e.target.value as HrType | "")} className="w-full sm:w-56" aria-label={tr("Type")}>
          <option value="">{tr("Tous les types")}</option>
          {HR_TYPES.map((t) => (
            <option key={t} value={t}>
              {tr(HR_META[t].label)}
            </option>
          ))}
        </Select>
        <Select value={year} onChange={(e) => setYear(e.target.value)} className="w-full sm:w-36" aria-label={tr("Année")}>
          <option value="">{tr("Toutes années")}</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
      </Toolbar>

      {rows !== null && !sorted.length ? (
        <Empty icon="file" title={rows.length ? tr("Aucun résultat") : tr("Aucun document RH émis")} text={rows.length ? tr("Modifiez la recherche ou les filtres.") : tr("Choisissez un type de document ci-dessus pour commencer.")} />
      ) : (
        <TableWrap minWidth={820}>
          <thead>
            <tr>
              <Th {...by("number")}>N°</Th>
              <Th {...by("type")}>{tr("Document")}</Th>
              <Th {...by("staff")}>{tr("Salarié")}</Th>
              <Th {...by("date")}>{tr("Date")}</Th>
              <Th>{tr("Langue")}</Th>
              <Th>{tr("Émis par")}</Th>
              <Th align="right" className="w-[150px]">
                <span className="sr-only">{tr("Actions")}</span>
              </Th>
            </tr>
          </thead>
          {rows === null ? (
            <SkeletonRows cols={7} />
          ) : (
            <tbody>
              {sorted.map((d) => (
                <tr key={d.id} {...sel.row(d)} className="transition-colors hover:bg-fg/[0.015]">
                  <Td>
                    <Link to={`/admin/hr-documents/${d.id}`} className="font-mono text-[13px] font-semibold hover:text-brand-600">
                      {d.number}
                    </Link>
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <Icon name={HR_META[d.type]?.icon || "file"} className="h-4 w-4 text-fg/40" />
                      <span className="font-medium">{HR_META[d.type]?.label || d.title}</span>
                    </span>
                    {d.type === "payslip" && d.period && <span className="ms-6 block text-xs text-fg/45">{monthL("fr", d.period)}</span>}
                  </Td>
                  <Td className="max-w-[220px]">
                    <span className="block truncate">{d.staff_name}</span>
                  </Td>
                  <Td className="whitespace-nowrap text-fg/70">{dateFr(d.date)}</Td>
                  <Td className="text-xs font-semibold text-fg/55">{LANG_SHORT[d.lang]}</Td>
                  <Td className="text-[13px] text-fg/55">{d.created_by_name || "—"}</Td>
                  <Td align="right">
                    <span className="inline-flex items-center gap-0.5">
                      <IconButton icon="printer" label={tr("Réimprimer")} onClick={() => output(d, "print")} />
                      <IconButton icon="download" label={tr("Télécharger le PDF")} onClick={() => output(d, "pdf")} />
                      <Menu
                        items={[
                          { label: "Ouvrir / modifier", icon: "edit", to: `/admin/hr-documents/${d.id}` },
                          { label: "Nouveau document pour ce salarié", icon: "plus", onClick: () => nav(`/admin/hr-documents/new?staff=${d.staff_id ?? ""}&type=${d.type}&lang=${d.lang}`) },
                          { label: "", divider: true },
                          { label: "Supprimer", icon: "trash", danger: true, onClick: () => void remove(d) },
                        ]}
                      />
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          )}
        </TableWrap>
      )}
      {printing && ctx && (
        <PaperStage>
          <HrDocView ref={stageRef} doc={{ type: printing.type, lang: printing.lang, number: printing.number, date: printing.date, period: printing.period, data: printing.data, verify: printing.verify }} biz={ctx.biz} settings={ctx.settings} />
        </PaperStage>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ settings */

const RATE_FIELDS: { key: keyof PayrollScale; label: string; unit: string; hint?: string }[] = [
  { key: "cnss_employee", label: "CNSS salarié", unit: "%", hint: "Prestations sociales (avec IPE)" },
  { key: "cnss_employer", label: "CNSS patronal", unit: "%" },
  { key: "cnss_ceiling", label: "Plafond CNSS mensuel", unit: "MAD" },
  { key: "amo_employee", label: "AMO salarié", unit: "%", hint: "Sans plafond" },
  { key: "amo_employer", label: "AMO patronal", unit: "%", hint: "Dont participation solidaire" },
  { key: "family_allowance", label: "Allocations familiales (patronal)", unit: "%" },
  { key: "training_tax", label: "Taxe de formation professionnelle", unit: "%" },
  { key: "fp_rate_low", label: "Frais professionnels — taux 1", unit: "%" },
  { key: "fp_threshold", label: "… si revenu brut imposable annuel ≤", unit: "MAD" },
  { key: "fp_rate_high", label: "Frais professionnels — taux 2 (au-delà)", unit: "%" },
  { key: "fp_cap", label: "Plafond annuel des frais professionnels", unit: "MAD" },
  { key: "family_deduction", label: "Déduction par personne à charge", unit: "MAD / mois" },
  { key: "family_max", label: "Personnes à charge maximum", unit: "" },
  { key: "hours_month", label: "Heures légales par mois", unit: "h" },
  { key: "working_days", label: "Jours ouvrables par mois", unit: "j" },
  { key: "overtime_day", label: "Majoration heures supp. (jour)", unit: "%" },
  { key: "overtime_night", label: "Majoration heures supp. (nuit)", unit: "%" },
  { key: "overtime_rest", label: "Majoration heures supp. (repos)", unit: "%" },
];

function HrSettingsPanel() {
  const fb = useFeedback();
  const { ctx } = useHrContext();
  const [f, setF] = useState<HrSettings | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (ctx && !f) setF(JSON.parse(JSON.stringify(ctx.settings)) as HrSettings);
  }, [ctx, f]);
  const dirty = !!f && !!ctx && JSON.stringify(f) !== JSON.stringify(ctx.settings);
  useUnsavedWarning(dirty);
  if (!ctx || !f) return <div className="h-96 animate-pulse rounded-2xl bg-fg/[0.04]" />;
  const p = f.payroll;
  const setP = (patch: Partial<PayrollScale>) => setF({ ...f, payroll: { ...p, ...patch } });

  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ settings: HrSettings }>("admin/biz/hr-documents/settings", { method: "PUT", json: { settings: f } });
      setHrSettings(r.settings);
      setF(JSON.parse(JSON.stringify(r.settings)) as HrSettings);
      fb.success("Paramètres RH enregistrés.");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-24">
      <Alert tone="amber" icon="alert" title={PAYSLIP_NOTE}>
        {tr("Valeurs par défaut : barème IR mensuel 2025, CNSS, AMO, frais professionnels et prime d’ancienneté du Code du travail. Les taux évoluent avec les lois de finances : faites-les valider par votre comptable avant d’émettre des bulletins.")}
      </Alert>

      <Card title={tr("Signataire & lieu")} description={tr("Repris sur chaque document RH (modifiable document par document).")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={tr("Signataire")} className="sm:col-span-2 lg:col-span-3" hint={ctx.biz.contract.representative ? `Vide = représentant légal (${ctx.biz.contract.representative}).` : undefined}>
            <Input value={f.signatory.name} onChange={(e) => setF({ ...f, signatory: { ...f.signatory, name: e.target.value } })} />
          </Field>
          {(["fr", "ar", "en"] as HrLang[]).map((l) => (
            <Field key={`t${l}`} label={`Qualité — ${LANG_SHORT[l]}`}>
              <Input value={f.signatory.title[l]} dir={l === "ar" ? "rtl" : "ltr"} onChange={(e) => setF({ ...f, signatory: { ...f.signatory, title: { ...f.signatory.title, [l]: e.target.value } } })} />
            </Field>
          ))}
          {(["fr", "ar", "en"] as HrLang[]).map((l) => (
            <Field key={`p${l}`} label={`Fait à — ${LANG_SHORT[l]}`}>
              <Input value={f.place[l]} dir={l === "ar" ? "rtl" : "ltr"} onChange={(e) => setF({ ...f, place: { ...f.place, [l]: e.target.value } })} />
            </Field>
          ))}
        </div>
        <div className="mt-5">
          <Toggle checked={f.show_payslip_note} onChange={(v) => setF({ ...f, show_payslip_note: v })} label={tr("Imprimer « Barème indicatif » sous les bulletins de paie")} />
        </div>
      </Card>

      <Card title={tr("Cotisations & paramètres de paie")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RATE_FIELDS.map((r) => (
            <Field key={r.key} label={trNode(r.label)} hint={trNode(r.hint)}>
              <div className="relative">
                <Input type="number" min={0} step="any" value={p[r.key] as number} onChange={(e) => setP({ [r.key]: Math.max(0, Number(e.target.value) || 0) } as Partial<PayrollScale>)} className={cn("tabular-nums", r.unit && "pe-20")} />
                {r.unit && <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-fg/45">{r.unit}</span>}
              </div>
            </Field>
          ))}
        </div>
      </Card>

      <Card title={tr("Barème mensuel de l’IR")} description={tr("Méthode de la somme à déduire : IR = net imposable × taux − somme à déduire de la tranche.")}>
        <div className="space-y-2">
          <div className="grid grid-cols-[minmax(0,1fr)_100px_140px_32px] gap-2 text-[11px] font-semibold uppercase tracking-wide text-fg/45">
            <span>{tr("Net imposable jusqu’à (MAD)")}</span>
            <span>{tr("Taux %")}</span>
            <span>{tr("Somme à déduire")}</span>
            <span />
          </div>
          {p.ir_scale.map((b, i) => {
            const last = i === p.ir_scale.length - 1;
            const upd = (patch: Partial<(typeof p.ir_scale)[number]>) => setP({ ir_scale: p.ir_scale.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            return (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_100px_140px_32px] gap-2">
                {last ? <Input value="Au-delà" disabled /> : <Input type="number" min={0} step="0.01" value={b.up_to ?? ""} onChange={(e) => upd({ up_to: Math.max(0, Number(e.target.value) || 0) })} className="tabular-nums" />}
                <Input type="number" min={0} max={100} step="any" value={b.rate} onChange={(e) => upd({ rate: Math.max(0, Number(e.target.value) || 0) })} className="tabular-nums" />
                <Input type="number" min={0} step="0.01" value={b.deduction} onChange={(e) => upd({ deduction: Math.max(0, Number(e.target.value) || 0) })} className="tabular-nums" />
                <IconButton icon="trash" label={tr("Retirer la tranche")} disabled={p.ir_scale.length <= 1} onClick={() => setP({ ir_scale: p.ir_scale.filter((_, j) => j !== i) })} />
              </div>
            );
          })}
          <Button
            size="sm"
            icon="plus"
            onClick={() => {
              const s = [...p.ir_scale];
              const prev = s[s.length - 2]?.up_to || 0;
              s.splice(s.length - 1, 0, { up_to: prev + 1000, rate: s[s.length - 1].rate, deduction: 0 });
              setP({ ir_scale: s });
            }}
          >
            {tr("Ajouter une tranche")}
          </Button>
        </div>
      </Card>

      <Card title={tr("Prime d’ancienneté")} description={tr("Taux appliqué après un nombre d’années de service.")}>
        <div className="space-y-2">
          {p.seniority.map((s, i) => (
            <div key={i} className="grid grid-cols-[140px_140px_32px] items-center gap-2">
              <div className="relative">
                <Input type="number" min={0} value={s.years} onChange={(e) => setP({ seniority: p.seniority.map((x, j) => (j === i ? { ...x, years: Math.max(0, Number(e.target.value) || 0) } : x)) })} className="pe-12 tabular-nums" aria-label={tr("Années")} />
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-fg/45">{tr("ans")}</span>
              </div>
              <div className="relative">
                <Input type="number" min={0} max={100} value={s.rate} onChange={(e) => setP({ seniority: p.seniority.map((x, j) => (j === i ? { ...x, rate: Math.max(0, Number(e.target.value) || 0) } : x)) })} className="pe-8 tabular-nums" aria-label={tr("Taux")} />
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-fg/45">%</span>
              </div>
              <IconButton icon="trash" label={tr("Retirer")} onClick={() => setP({ seniority: p.seniority.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <Button size="sm" icon="plus" onClick={() => setP({ seniority: [...p.seniority, { years: (p.seniority[p.seniority.length - 1]?.years || 0) + 5, rate: 0 }] })}>
            {tr("Ajouter un palier")}
          </Button>
        </div>
      </Card>

      <div>
        <Button
          variant="ghost"
          icon="refresh"
          onClick={async () => {
            if (await fb.confirm({ title: "Rétablir le barème par défaut ?", text: "Taux, tranches IR et prime d’ancienneté reviennent aux valeurs 2025 (le signataire est conservé).", confirmLabel: "Rétablir" })) setF({ ...f, payroll: JSON.parse(JSON.stringify(ctx.defaults.payroll)) as PayrollScale });
          }}
        >
          {tr("Rétablir le barème par défaut (2025)")}
        </Button>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setF(JSON.parse(JSON.stringify(ctx.settings)) as HrSettings)} label={tr("Modifications non enregistrées")} />
    </div>
  );
}
