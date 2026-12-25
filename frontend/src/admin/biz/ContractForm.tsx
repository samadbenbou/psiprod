/** Nouveau contrat / édition: client, language, timeline, pricing, payment schedule, conditions and clauses, with a live A4 preview. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useGoBack } from "../../lib/go-back";
import { cn } from "../../lib/utils";
import { Button, Card, Field, Icon, IconButton, Input, Loading, PageHeader, Select, Textarea, Toggle, useFeedback, useUnsavedWarning } from "../ui";
import { CURRENCY_LABEL, TAX_OPTIONS, amount, computeTotals, dateFr, lineNet, money, newKey, pct, round2, taxValue, today } from "./calc";
import { Alert, PartySelect, Pill } from "./components";
import { CONTRACT_LANGS, CONTRACT_TITLE, SCHEDULE_DEFAULT, clauseLibrary, sameAsLibrary } from "./contract-clauses";
import { ClauseEditor, CONTRACT_STATUS, LEGAL_DISCLAIMER, LangSwitch, PlaceholderLegend, contractRenderData } from "./ContractParts";
import { ContractView } from "./ContractView";
import { ScaledPaper } from "./DocumentView";
import { useBiz } from "./store";
import type { BizDoc, Contract, ContractClause, ContractLang, ContractOptions, ContractStatus, Currency, Line, Milestone, Party, PaymentStep, TaxMode } from "./types";
import { tr, trNode } from "../i18n";

type Form = {
  number: string;
  client_id: number | null;
  quote_id: number | null;
  lang: ContractLang;
  title: string;
  subject: string;
  status: ContractStatus;
  date: string;
  start_date: string;
  end_date: string;
  scope: string;
  milestones: Milestone[];
  currency: Currency;
  fx_rate: number;
  tax_mode: TaxMode;
  lines: Line[];
  discount_type: "percent" | "amount";
  discount_value: number;
  payment_schedule: PaymentStep[];
  revisions: number;
  extra_rate: number;
  extra_unit: "hour" | "day" | "flat";
  clauses: ContractClause[];
  options: ContractOptions;
  client_signatory: string;
  client_signatory_title: string;
  signed_at: string;
  signer_name: string;
  signer_title: string;
  notes: string;
};

const PHASES: Record<ContractLang, [string, string][]> = {
  fr: [
    ["Pré-production", "Note d’intention, script / storyboard, planning de tournage"],
    ["Production", "Tournage / prises de vue, rushes"],
    ["Post-production", "Montage V1, retours du Client, version finale"],
    ["Livraison", "Fichiers finaux aux formats convenus"],
  ],
  ar: [
    ["ما قبل الإنتاج", "مذكرة النوايا، السيناريو / اللوحات المصورة، برنامج التصوير"],
    ["الإنتاج", "التصوير، المواد الخام"],
    ["ما بعد الإنتاج", "المونتاج – النسخة الأولى، ملاحظات الزبون، النسخة النهائية"],
    ["التسليم", "الملفات النهائية بالصيغ المتفق عليها"],
  ],
  en: [
    ["Pre-production", "Creative brief, script / storyboard, shooting schedule"],
    ["Production", "Shooting, rushes"],
    ["Post-production", "First cut, Client feedback, final version"],
    ["Delivery", "Final files in the agreed formats"],
  ],
};

const UNIT_LABEL = { hour: "par heure", day: "par jour", flat: "forfait" } as const;

const emptyLine = (rate: number): Line => ({ kind: "item", item_id: null, ref: "", name: "", description: "", qty: 1, unit: "", price: 0, discount: 0, tax_rate: rate, exempt: false, _k: newKey() });
const strip = <T extends { _k?: string }>(rows: T[]) => rows.map(({ _k, ...r }) => r);
const withKeys = <T extends object>(rows: T[] | null | undefined) => (rows || []).map((r) => ({ ...r, _k: newKey() }));

export function ContractForm() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const goBack = useGoBack();
  const fb = useFeedback();
  const { biz, meta } = useBiz();

  const [form, setForm] = useState<Form | null>(null);
  const [initial, setInitial] = useState("");
  const [existing, setExisting] = useState<Contract | null>(null);
  const [autoNumber, setAutoNumber] = useState("");
  const [editNumber, setEditNumber] = useState(false);
  const [party, setParty] = useState<Party | null>(null);
  const [quotes, setQuotes] = useState<BizDoc[]>([]);
  const [quoteNumber, setQuoteNumber] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mobilePreview, setMobilePreview] = useState(false);

  const fromQuote = (f: Form, q: BizDoc): Form => ({
    ...f,
    quote_id: q.id,
    client_id: q.client_id,
    subject: f.subject || q.subject || "",
    currency: q.currency,
    fx_rate: q.fx_rate || 1,
    tax_mode: q.tax_mode,
    lines: withKeys(q.lines),
    discount_type: q.discount_type,
    discount_value: q.discount_value,
    scope:
      f.scope ||
      (q.lines || [])
        .filter((l) => l.kind === "item" && l.name.trim())
        .map((l) => `- ${l.name.trim()}${l.description?.trim() ? ` : ${l.description.trim().split("\n")[0]}` : ""}`)
        .join("\n"),
  });

  // initial load
  useEffect(() => {
    if (!biz) return;
    let alive = true;
    (async () => {
      try {
        if (editId) {
          const r = await api<{ item: Contract; party: Party }>(`admin/biz/contracts/${editId}`);
          if (!alive) return;
          const k = r.item;
          setExisting(k);
          setParty(r.party);
          setQuoteNumber(k.quote_number || null);
          const f: Form = {
            number: k.number,
            client_id: k.client_id,
            quote_id: k.quote_id,
            lang: k.lang,
            title: k.title || "",
            subject: k.subject || "",
            status: k.status,
            date: k.date,
            start_date: k.start_date || "",
            end_date: k.end_date || "",
            scope: k.scope || "",
            milestones: withKeys(k.milestones),
            currency: k.currency,
            fx_rate: k.fx_rate,
            tax_mode: k.tax_mode,
            lines: withKeys(k.lines),
            discount_type: k.discount_type,
            discount_value: k.discount_value,
            payment_schedule: withKeys(k.payment_schedule),
            revisions: k.revisions,
            extra_rate: k.extra_rate,
            extra_unit: k.extra_unit,
            clauses: k.clauses && k.clauses.length ? k.clauses : clauseLibrary(k.lang, biz.contract.clauses),
            options: k.options || {},
            client_signatory: k.client_signatory || "",
            client_signatory_title: k.client_signatory_title || "",
            signed_at: k.signed_at || "",
            signer_name: k.signer_name || "",
            signer_title: k.signer_title || "",
            notes: k.notes || "",
          };
          setForm(f);
          setInitial(JSON.stringify(f));
          return;
        }
        const date = today();
        const n = await api<{ number: string }>(`admin/biz/contracts/next-number?date=${date}`).catch(() => ({ number: "" }));
        if (!alive) return;
        setAutoNumber(n.number);
        const lang: ContractLang = (["fr", "ar", "en"] as const).find((l) => l === sp.get("lang")) || "fr";
        let f: Form = {
          number: "",
          client_id: Number(sp.get("client")) || null,
          quote_id: null,
          lang,
          title: "",
          subject: "",
          status: "draft",
          date,
          start_date: "",
          end_date: "",
          scope: "",
          milestones: [],
          currency: biz.currency,
          fx_rate: 1,
          tax_mode: biz.price_mode,
          lines: [emptyLine(biz.tax_rate)],
          discount_type: "percent",
          discount_value: 0,
          payment_schedule: withKeys(SCHEDULE_DEFAULT[lang]),
          revisions: biz.contract.revisions,
          extra_rate: biz.contract.extra_rate,
          extra_unit: biz.contract.extra_unit,
          clauses: clauseLibrary(lang, biz.contract.clauses),
          options: {
            pricing: "lines",
            approval_days: biz.contract.approval_days,
            acceptance_days: biz.contract.acceptance_days,
            notice_days: biz.contract.notice_days,
            payment_days: biz.payment_terms,
            show_initials: biz.contract.show_initials,
            show_words: true,
          },
          client_signatory: "",
          client_signatory_title: "",
          signed_at: "",
          signer_name: "",
          signer_title: "",
          notes: "",
        };
        const qid = Number(sp.get("quote")) || null;
        if (qid) {
          const q = await api<{ item: BizDoc; party: Party }>(`admin/biz/documents/${qid}`).catch(() => null);
          if (!alive) return;
          if (q && q.item.type === "quote") {
            f = fromQuote(f, q.item);
            setParty(q.party);
            setQuoteNumber(q.item.number);
            if (q.party?.contact_name) f.client_signatory = q.party.contact_name;
          }
        }
        setForm(f);
        setInitial(JSON.stringify(f));
      } catch (e) {
        fb.error(e);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz, editId]);

  // quotes of the selected client (for the "Devis lié" picker)
  useEffect(() => {
    if (!form?.client_id) return setQuotes([]);
    api<{ items: BizDoc[] }>(`admin/biz/documents?type=quote&client_id=${form.client_id}`)
      .then((r) => setQuotes(r.items))
      .catch(() => setQuotes([]));
  }, [form?.client_id]);

  const dirty = !!form && JSON.stringify(form) !== initial;
  useUnsavedWarning(dirty && !saving);

  const set = useCallback(<K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f)), []);
  const setOpt = (patch: Partial<ContractOptions>) => setForm((f) => (f ? { ...f, options: { ...f.options, ...patch } } : f));
  const totals = useMemo(() => (form ? computeTotals(form.lines, form.tax_mode, form.discount_type, form.discount_value) : null), [form]);

  const preview = useMemo(() => (form && biz ? contractRenderData(form, party, biz, form.number || autoNumber || "CTR-…", quoteNumber) : null), [form, party, biz, autoNumber, quoteNumber]);

  const errors = useMemo(() => {
    if (!form) return [] as string[];
    const e: string[] = [];
    if (!form.client_id) e.push("Client");
    if (!form.date) e.push("Date");
    return e;
  }, [form]);

  const switchLang = async (l: ContractLang) => {
    if (!form || !biz || l === form.lang) return;
    const lib = clauseLibrary(form.lang, biz.contract.clauses);
    const edited = form.clauses.some((c) => c.custom || !sameAsLibrary(c, lib));
    const label = CONTRACT_LANGS.find((x) => x.code === l)?.label || l;
    if (edited && !(await fb.confirm({ title: `Passer le contrat en ${label} ?`, text: "Les clauses modifiées ou ajoutées pour ce contrat seront remplacées par la bibliothèque de clauses dans la nouvelle langue (les clauses désactivées le restent).", confirmLabel: "Changer la langue" }))) return;
    const enabled = new Map(form.clauses.map((c) => [c.key, c.enabled]));
    const clauses = clauseLibrary(l, biz.contract.clauses).map((c) => (enabled.has(c.key) ? { ...c, enabled: !!enabled.get(c.key) } : c));
    const defaultSchedule = SCHEDULE_DEFAULT[form.lang].map((s) => s.label).join("|");
    const schedule =
      form.payment_schedule.map((s) => s.label).join("|") === defaultSchedule
        ? form.payment_schedule.map((s, i) => ({ ...s, label: SCHEDULE_DEFAULT[l][i].label, due: SCHEDULE_DEFAULT[l][i].due }))
        : form.payment_schedule;
    const phases = PHASES[form.lang].map((p) => p[0]);
    const milestones = form.milestones.map((m) => {
      const i = phases.indexOf(m.phase);
      return i >= 0 && m.deliverable === PHASES[form.lang][i][1] ? { ...m, phase: PHASES[l][i][0], deliverable: PHASES[l][i][1] } : m;
    });
    setForm({ ...form, lang: l, clauses, payment_schedule: schedule, milestones, title: form.title === CONTRACT_TITLE[form.lang] ? "" : form.title });
  };

  const importQuote = async (qid: number) => {
    try {
      const q = await api<{ item: BizDoc; party: Party }>(`admin/biz/documents/${qid}`);
      setForm((f) => (f ? fromQuote({ ...f, scope: f.scope }, q.item) : f));
      setQuoteNumber(q.item.number);
      fb.success(`Lignes et montants repris du devis ${q.item.number}.`);
    } catch (e) {
      fb.error(e);
    }
  };

  const save = async () => {
    if (!form) return;
    setTried(true);
    if (errors.length) {
      fb.error(new Error(`À compléter : ${errors.join(", ")}.`));
      return;
    }
    setSaving(true);
    try {
      const body = {
        ...form,
        number: editNumber || editId ? form.number : "",
        lines: strip(form.lines),
        milestones: strip(form.milestones),
        payment_schedule: strip(form.payment_schedule),
      };
      const r = editId
        ? await api<{ item: Contract }>(`admin/biz/contracts/${editId}`, { method: "PUT", json: body })
        : await api<{ item: Contract }>("admin/biz/contracts", { method: "POST", json: body });
      setInitial(JSON.stringify(form));
      fb.success(tr(editId ? "Contrat {number} mis à jour." : "Contrat {number} créé.", { number: r.item.number }));
      if (editId) nav(`/admin/sales/contracts/${editId}`);
      else goBack("/admin/sales/contracts");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (!biz || !meta || !form || !totals || !preview) return <Loading label={tr("Chargement du contrat…")} />;

  const rtl = form.lang === "ar";
  const dir = rtl ? "rtl" : "ltr";
  const clientMissing = tried && !form.client_id;
  const percentSum = round2(form.payment_schedule.reduce((a, p) => a + (p.percent || 0), 0));
  const usesPercent = form.payment_schedule.some((p) => p.percent > 0);
  const amountSum = round2(form.payment_schedule.reduce((a, p) => a + (p.percent > 0 ? (totals.total * p.percent) / 100 : p.amount || 0), 0));
  const lib = clauseLibrary(form.lang, biz.contract.clauses);
  const lbl = "mb-1 block text-[11px] font-medium uppercase tracking-wide text-fg/45";

  const setRow = <K extends "milestones" | "payment_schedule" | "lines">(k: K, i: number, patch: Partial<Form[K][number]>) =>
    setForm((f) => (f ? { ...f, [k]: (f[k] as Form[K][number][]).map((r, j) => (j === i ? { ...r, ...patch } : r)) } : f));
  const removeRow = (k: "milestones" | "payment_schedule" | "lines", i: number) => setForm((f) => (f ? { ...f, [k]: (f[k] as unknown[]).filter((_, j) => j !== i) } : f));
  const moveRow = (k: "milestones" | "payment_schedule" | "lines", i: number, d: number) =>
    setForm((f) => {
      if (!f) return f;
      const rows = [...(f[k] as unknown[])];
      const j = i + d;
      if (j < 0 || j >= rows.length) return f;
      [rows[i], rows[j]] = [rows[j], rows[i]];
      return { ...f, [k]: rows };
    });

  const previewPane = (
    <div className="rounded-2xl bg-fg/[0.04] p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-[13px] font-semibold text-fg/70">{tr("Aperçu A4")}</p>
        <LangSwitch value={form.lang} onChange={(l) => void switchLang(l)} />
      </div>
      <div className="overflow-hidden rounded-md shadow-[0_8px_40px_rgba(0,0,0,0.12)]">
        <ScaledPaper>
          <ContractView data={preview} />
        </ScaledPaper>
      </div>
    </div>
  );

  return (
    <div className="pb-24">
      <PageHeader
        title={editId ? tr("Contrat {number}", { number: existing?.number || "" }) : tr("Nouveau contrat")}
        back={editId ? `/admin/sales/contracts/${editId}` : "/admin/sales/contracts"}
        description={tr("Contrat de prestation de services en français, arabe ou anglais, avec aperçu A4 en direct.")}
        actions={
          <>
            <Button variant="ghost" onClick={() => nav(editId ? `/admin/sales/contracts/${editId}` : "/admin/sales/contracts")}>
              {tr("Annuler")}
            </Button>
            <Button variant="primary" icon="check" loading={saving} onClick={() => void save()}>
              {tr("Enregistrer")}
            </Button>
          </>
        }
      />

      <Alert tone="amber" icon="shield" title={LEGAL_DISCLAIMER}>
        {tr("Les clauses fournies sont un point de départ rédigé selon le droit marocain (DOC, Code de commerce, lois 2-00 et 09-08). Adaptez-les à chaque mission. Cette mention n’apparaît pas sur le contrat imprimé.")}
      </Alert>

      <div className="mb-4 xl:hidden">
        <Button icon={mobilePreview ? "edit" : "eye"} onClick={() => setMobilePreview((v) => !v)}>
          {mobilePreview ? tr("Revenir au formulaire") : tr("Voir l’aperçu")}
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div className={cn("min-w-0 space-y-6", mobilePreview && "hidden xl:block")}>
          {/* ---------------------------------------------------- general */}
          <Card title={tr("Informations")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr("Numéro")} hint={!editId && !editNumber ? tr("Attribué automatiquement à l’enregistrement.") : undefined}>
                <div className="flex gap-1.5">
                  <Input value={editId || editNumber ? form.number : autoNumber} disabled={!editId && !editNumber} onChange={(e) => set("number", e.target.value)} className="font-mono" />
                  {!editId && (
                    <IconButton
                      icon={editNumber ? "refresh" : "edit"}
                      label={editNumber ? tr("Revenir à la numérotation automatique") : tr("Saisir un numéro manuellement")}
                      className="h-10 w-10 shrink-0 border border-fg/[0.12]"
                      onClick={() => {
                        setEditNumber((v) => !v);
                        set("number", editNumber ? "" : autoNumber);
                      }}
                    />
                  )}
                </div>
              </Field>
              <Field label={tr("Langue du contrat")} hint={tr("Le texte, les dates et les montants suivent la langue choisie.")}>
                <LangSwitch value={form.lang} onChange={(l) => void switchLang(l)} />
              </Field>
              <Field label={tr("Client")} required className="sm:col-span-2" hint={clientMissing ? <span className="text-brand-600">{tr("Ce champ est obligatoire.")}</span> : undefined}>
                <PartySelect
                  kind="clients"
                  value={form.client_id}
                  invalid={clientMissing}
                  required
                  onChange={(pid, p) => {
                    setParty(p);
                    setForm((f) => {
                      if (!f) return f;
                      const next: Form = { ...f, client_id: pid, quote_id: pid === f.client_id ? f.quote_id : null };
                      if (p && !editId) {
                        if (p.currency && p.currency !== f.currency) {
                          next.currency = p.currency;
                          next.fx_rate = p.currency === "MAD" ? 1 : biz.fx[p.currency] || 1;
                        }
                        if (!f.client_signatory && p.contact_name) next.client_signatory = p.contact_name;
                      }
                      return next;
                    });
                    if (pid !== form.client_id) setQuoteNumber(null);
                  }}
                />
              </Field>
              <Field
                label={tr("Devis lié")}
                className="sm:col-span-2"
                action={
                  form.quote_id ? (
                    <button type="button" className="text-xs font-medium text-fg/55 hover:text-fg" onClick={() => void importQuote(form.quote_id as number)}>
                      {tr("Reprendre les lignes du devis")}
                    </button>
                  ) : undefined
                }
                hint={tr("Le numéro du devis est cité dans le contrat. Choisir un devis reprend ses lignes, sa remise et ses totaux.")}
              >
                <Select
                  value={form.quote_id ?? ""}
                  disabled={!form.client_id}
                  onChange={(e) => {
                    const qid = Number(e.target.value) || null;
                    set("quote_id", qid);
                    if (qid) void importQuote(qid);
                    else setQuoteNumber(null);
                  }}
                >
                  <option value="">{form.client_id ? tr("— Aucun —") : tr("Choisissez d’abord un client")}</option>
                  {quotes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.number} — {dateFr(q.date)} — {money(q.total, q.currency)}
                      {q.subject ? ` — ${q.subject}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={tr("Titre")} className="sm:col-span-2" hint={tr("Laissez vide pour le titre standard.")}>
                <Input value={trNode(form.title)} dir={dir} placeholder={CONTRACT_TITLE[form.lang]} onChange={(e) => set("title", e.target.value)} />
              </Field>
              <Field label={tr("Objet")} className="sm:col-span-2">
                <Input value={form.subject} dir={dir} placeholder={rtl ? tr("مثال: إنتاج فيلم مؤسساتي") : form.lang === "en" ? tr("E.g. Corporate film production") : tr("Ex. Réalisation d’un film institutionnel")} onChange={(e) => set("subject", e.target.value)} />
              </Field>
              <Field label={tr("Date du contrat")} required>
                <Input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
              </Field>
              <Field label={tr("Statut")}>
                <Select value={form.status} onChange={(e) => set("status", e.target.value as ContractStatus)}>
                  {(Object.keys(CONTRACT_STATUS) as ContractStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {CONTRACT_STATUS[s].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={tr("Début de la mission")}>
                <Input type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} />
              </Field>
              <Field label={tr("Fin / livraison finale")}>
                <Input type="date" value={form.end_date} min={form.start_date || undefined} onChange={(e) => set("end_date", e.target.value)} />
              </Field>
              <Field label={tr("Signataire du client")} hint={tr("Personne qui signe pour le client (société).")}>
                <Input value={form.client_signatory} dir={dir} onChange={(e) => set("client_signatory", e.target.value)} />
              </Field>
              <Field label={tr("Qualité du signataire")}>
                <Input value={form.client_signatory_title} dir={dir} placeholder={rtl ? tr("المدير العام") : form.lang === "en" ? tr("Managing Director") : tr("Directeur général")} onChange={(e) => set("client_signatory_title", e.target.value)} />
              </Field>
              {form.status === "signed" && (
                <>
                  <Field label={tr("Signé le")}>
                    <Input type="date" value={form.signed_at} onChange={(e) => set("signed_at", e.target.value)} />
                  </Field>
                  <Field label={tr("Signé par")}>
                    <Input value={form.signer_name} dir={dir} placeholder={form.client_signatory} onChange={(e) => set("signer_name", e.target.value)} />
                  </Field>
                </>
              )}
            </div>
          </Card>

          {/* ---------------------------------------------------- scope */}
          <Card title={tr("Périmètre & livrables")} description={tr("Une ligne par élément ; les lignes commençant par « - » deviennent des puces.")}>
            <Textarea rows={6} dir={dir} value={form.scope} onChange={(e) => set("scope", e.target.value)} placeholder={rtl ? tr("- فيلم مؤسساتي مدته 3 دقائق\n- نسختان مقتطعتان لشبكات التواصل") : form.lang === "en" ? tr("- 3-minute corporate film\n- 2 cut-downs for social media") : tr("- Film institutionnel de 3 minutes\n- 2 déclinaisons pour les réseaux sociaux")} />
          </Card>

          {/* ---------------------------------------------------- milestones */}
          <Card
            title={tr("Calendrier & jalons")}
            description={tr("Tableau inséré dans l’article « Délais ». Les retards du client décalent ce calendrier d’autant.")}
            padded={false}
            actions={
              !form.milestones.length ? (
                <Button size="sm" variant="ghost" icon="sparkles" onClick={() => set("milestones", withKeys(PHASES[form.lang].map(([phase, deliverable]) => ({ phase, deliverable, due: "" }))))}>
                  {tr("Modèle en 4 étapes")}
                </Button>
              ) : undefined
            }
          >
            <ol className="divide-y divide-fg/[0.06] border-t border-fg/[0.06]">
              {form.milestones.map((m, i) => (
                <li key={m._k || i} className="flex gap-2 px-3 py-3 sm:px-4">
                  <Mover i={i} n={form.milestones.length} move={(a, d) => moveRow("milestones", a, d)} />
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_150px]">
                    <label className="block">
                      <span className={lbl}>{tr("Étape")}</span>
                      <Input value={m.phase} dir={dir} onChange={(e) => setRow("milestones", i, { phase: e.target.value })} className="h-9" />
                    </label>
                    <label className="block">
                      <span className={lbl}>{tr("Livrable")}</span>
                      <Input value={m.deliverable} dir={dir} onChange={(e) => setRow("milestones", i, { deliverable: e.target.value })} className="h-9" />
                    </label>
                    <label className="block">
                      <span className={lbl}>{tr("Échéance")}</span>
                      <Input type="date" value={m.due} onChange={(e) => setRow("milestones", i, { due: e.target.value })} className="h-9" />
                    </label>
                  </div>
                  <div className="pt-5">
                    <IconButton icon="trash" label={tr("Supprimer l’étape")} onClick={() => removeRow("milestones", i)} />
                  </div>
                </li>
              ))}
              {!form.milestones.length && <li className="px-4 py-4 text-sm text-fg/45">{tr("Aucune étape. Ajoutez les grandes phases de la mission et leurs dates.")}</li>}
            </ol>
            <div className="border-t border-fg/[0.06] p-4">
              <Button icon="plus" onClick={() => set("milestones", [...form.milestones, { phase: "", deliverable: "", due: "", _k: newKey() }])}>
                {tr("Ajouter une étape")}
              </Button>
            </div>
          </Card>

          {/* ---------------------------------------------------- pricing */}
          <Card
            title={tr("Prix")}
            description={form.tax_mode === "ttc" ? tr("Prix unitaires TTC (TVA incluse).") : tr("Prix unitaires HT.")}
            padded={false}
            actions={
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-fg/[0.05] p-1 text-[13px]">
                {(["ht", "ttc"] as const).map((mo) => (
                  <button
                    key={mo}
                    type="button"
                    onClick={() => {
                      if (mo === form.tax_mode) return;
                      const conv = (l: Line) => {
                        if (l.kind !== "item") return l;
                        const r = l.exempt ? 0 : l.tax_rate || 0;
                        return { ...l, price: mo === "ttc" ? round2((l.price || 0) * (1 + r / 100)) : round2((l.price || 0) / (1 + r / 100)) };
                      };
                      setForm({ ...form, tax_mode: mo, lines: form.lines.map(conv) });
                    }}
                    className={cn("h-7 rounded-md px-3 font-medium", form.tax_mode === mo ? "bg-surface shadow-sm" : "text-fg/55 hover:text-fg")}
                  >
                    {mo === "ht" ? tr("Prix HT") : tr("Prix TTC")}
                  </button>
                ))}
              </div>
            }
          >
            <ol className="divide-y divide-fg/[0.06] border-t border-fg/[0.06]">
              {form.lines.map((l, i) =>
                l.kind !== "item" ? (
                  <li key={l._k || i} className="flex items-center gap-2 bg-fg/[0.015] px-3 py-2.5 sm:px-4">
                    <Mover i={i} n={form.lines.length} move={(a, d) => moveRow("lines", a, d)} />
                    <Pill tone={l.kind === "section" ? "violet" : "neutral"} dot={false}>
                      {l.kind === "section" ? tr("Titre") : tr("Note")}
                    </Pill>
                    <Input value={l.name} dir={dir} onChange={(e) => setRow("lines", i, { name: e.target.value })} className="h-9 min-w-0 flex-1" aria-label={tr("Texte")} />
                    <IconButton icon="trash" label={tr("Supprimer la ligne")} onClick={() => removeRow("lines", i)} />
                  </li>
                ) : (
                  <li key={l._k || i} className="flex gap-2 px-3 py-3.5 sm:px-4">
                    <Mover i={i} n={form.lines.length} move={(a, d) => moveRow("lines", a, d)} />
                    <div className="min-w-0 flex-1">
                      <Input value={l.name} dir={dir} onChange={(e) => setRow("lines", i, { name: e.target.value })} placeholder={tr("Désignation de la prestation")} className="h-10 font-medium" aria-label={tr("Désignation")} />
                      <Textarea rows={1} dir={dir} value={l.description || ""} onChange={(e) => setRow("lines", i, { description: e.target.value })} placeholder={tr("Description (facultatif)")} className="mt-1.5 min-h-[36px] text-[13px]" aria-label={tr("Description")} />
                      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[80px_100px_minmax(100px,1fr)_80px_110px_minmax(100px,1fr)]">
                        <label className="block">
                          <span className={lbl}>{tr("Qté")}</span>
                          <Input type="number" step="any" min={0} value={l.qty ?? 0} onChange={(e) => setRow("lines", i, { qty: Number(e.target.value) })} className="h-9 text-end tabular-nums" />
                        </label>
                        <label className="block">
                          <span className={lbl}>{tr("Unité")}</span>
                          <Input value={l.unit || ""} onChange={(e) => setRow("lines", i, { unit: e.target.value })} className="h-9" />
                        </label>
                        <label className="block">
                          <span className={lbl}>P.U. {form.tax_mode.toUpperCase()}</span>
                          <Input type="number" step="0.01" value={l.price ?? 0} onChange={(e) => setRow("lines", i, { price: Number(e.target.value) })} className="h-9 text-end tabular-nums" />
                        </label>
                        <label className="block">
                          <span className={lbl}>{tr("Remise %")}</span>
                          <Input type="number" min={0} max={100} value={l.discount ?? 0} onChange={(e) => setRow("lines", i, { discount: Math.min(100, Math.max(0, Number(e.target.value))) })} className="h-9 text-end tabular-nums" />
                        </label>
                        <label className="block">
                          <span className={lbl}>{tr("TVA")}</span>
                          <Select value={taxValue(l)} onChange={(e) => setRow("lines", i, e.target.value === "x" ? { exempt: true, tax_rate: 0 } : { exempt: false, tax_rate: Number(e.target.value) })} className="h-9">
                            {TAX_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>
                                {trNode(o.label)}
                              </option>
                            ))}
                          </Select>
                        </label>
                        <div>
                          <span className={lbl}>{tr("Total")}</span>
                          <p className="flex h-9 items-center justify-end rounded-lg bg-fg/[0.04] px-3 font-semibold tabular-nums">{amount(lineNet(l))}</p>
                        </div>
                      </div>
                    </div>
                    <div className="pt-1">
                      <IconButton icon="trash" label={tr("Supprimer la ligne")} onClick={() => removeRow("lines", i)} />
                    </div>
                  </li>
                ),
              )}
            </ol>
            <div className="flex flex-wrap items-center gap-2 border-t border-fg/[0.06] p-4">
              <Button icon="plus" onClick={() => set("lines", [...form.lines, emptyLine(biz.tax_rate)])}>
                {tr("Ligne")}
              </Button>
              <Button variant="ghost" icon="hash" onClick={() => set("lines", [...form.lines, { kind: "section", name: "", _k: newKey() }])}>
                {tr("Titre de section")}
              </Button>
              <div className="ms-auto flex flex-wrap items-center gap-2">
                <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value as Currency, fx_rate: e.target.value === "MAD" ? 1 : biz.fx[e.target.value as Currency] || 1 })} className="w-auto" aria-label={tr("Devise")}>
                  {meta.currencies.map((c) => (
                    <option key={c} value={c}>
                      {tr(CURRENCY_LABEL[c] || c)}
                    </option>
                  ))}
                </Select>
                <div className="flex items-center gap-1">
                  <span className="text-[13px] text-fg/55">{tr("Remise")}</span>
                  <Input type="number" min={0} step="0.01" value={form.discount_value} onChange={(e) => set("discount_value", Math.max(0, Number(e.target.value)))} className="w-24 text-end tabular-nums" aria-label={tr("Remise globale")} />
                  <Select value={form.discount_type} onChange={(e) => set("discount_type", e.target.value as "percent" | "amount")} className="w-auto" aria-label={tr("Type de remise")}>
                    <option value="percent">%</option>
                    <option value="amount">{form.currency}</option>
                  </Select>
                </div>
              </div>
            </div>
            <div className="grid gap-4 border-t border-fg/[0.06] p-4 sm:grid-cols-2">
              <div className="space-y-3">
                <Field label={tr("Présentation du prix dans le contrat")}>
                  <Select value={form.options.pricing || "lines"} onChange={(e) => setOpt({ pricing: e.target.value as "lines" | "total" })}>
                    <option value="lines">{tr("Détail des lignes + totaux")}</option>
                    <option value="total">{tr("Totaux seulement (prix global)")}</option>
                  </Select>
                </Field>
                <Toggle checked={form.options.show_words !== false} onChange={(v) => setOpt({ show_words: v })} label={tr("Montant en lettres")} hint={tr("Français et anglais.")} />
              </div>
              <dl className="space-y-1.5 rounded-xl bg-fg/[0.03] p-3 text-sm">
                <Row k="Total HT" v={money(totals.total_ht, form.currency)} />
                {totals.taxes.map((t) => (
                  <Row key={t.exempt ? "x" : t.rate} k={t.exempt ? tr("Exonéré") : tr("TVA {rate}", { rate: pct(t.rate) })} v={money(t.amount, form.currency)} />
                ))}
                <Row k="Total TTC" v={money(totals.total, form.currency)} strong />
              </dl>
            </div>
          </Card>

          {/* ---------------------------------------------------- payment schedule */}
          <Card
            title={tr("Échéancier de paiement")}
            description={tr("En pourcentage du total TTC ou en montant fixe. Exemple courant : 30 % / 40 % / 30 %.")}
            padded={false}
            actions={
              <Button size="sm" variant="ghost" icon="refresh" onClick={() => set("payment_schedule", withKeys(SCHEDULE_DEFAULT[form.lang]))}>
                30 / 40 / 30
              </Button>
            }
          >
            <ol className="divide-y divide-fg/[0.06] border-t border-fg/[0.06]">
              {form.payment_schedule.map((p, i) => (
                <li key={p._k || i} className="flex gap-2 px-3 py-3 sm:px-4">
                  <Mover i={i} n={form.payment_schedule.length} move={(a, d) => moveRow("payment_schedule", a, d)} />
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1.5fr)_80px_120px_minmax(0,1fr)]">
                    <label className="block">
                      <span className={lbl}>{tr("Versement")}</span>
                      <Input value={trNode(p.label)} dir={dir} onChange={(e) => setRow("payment_schedule", i, { label: e.target.value })} className="h-9" />
                    </label>
                    <label className="block">
                      <span className={lbl}>%</span>
                      <Input type="number" min={0} max={100} step="any" value={p.percent || ""} onChange={(e) => setRow("payment_schedule", i, { percent: Math.min(100, Math.max(0, Number(e.target.value))), amount: 0 })} className="h-9 text-end tabular-nums" />
                    </label>
                    <label className="block">
                      <span className={lbl}>{tr("Montant")}</span>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={p.percent > 0 ? round2((totals.total * p.percent) / 100) : p.amount || ""}
                        disabled={p.percent > 0}
                        onChange={(e) => setRow("payment_schedule", i, { amount: Math.max(0, Number(e.target.value)), percent: 0 })}
                        className="h-9 text-end tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className={lbl}>{tr("Exigible")}</span>
                      <Input value={p.due} dir={dir} placeholder={tr("À la signature, date…")} onChange={(e) => setRow("payment_schedule", i, { due: e.target.value })} className="h-9" />
                    </label>
                  </div>
                  <div className="pt-5">
                    <IconButton icon="trash" label={tr("Supprimer le versement")} onClick={() => removeRow("payment_schedule", i)} />
                  </div>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-3 border-t border-fg/[0.06] p-4">
              <Button icon="plus" onClick={() => set("payment_schedule", [...form.payment_schedule, { label: "", percent: 0, amount: 0, due: "", _k: newKey() }])}>
                {tr("Ajouter un versement")}
              </Button>
              {form.payment_schedule.length > 0 && (
                <span className={cn("ms-auto text-[13px] tabular-nums", (usesPercent ? Math.abs(percentSum - 100) > 0.01 : Math.abs(amountSum - totals.total) > 0.01) ? "font-semibold text-amber-700" : "text-fg/55")}>
                  {usesPercent ? tr("Total : {pct}", { pct: pct(percentSum) }) : ""} · {money(amountSum, form.currency)} / {money(totals.total, form.currency)}
                  {(usesPercent ? Math.abs(percentSum - 100) > 0.01 : Math.abs(amountSum - totals.total) > 0.01) && tr(" — ne correspond pas au total")}
                </span>
              )}
            </div>
          </Card>

          {/* ---------------------------------------------------- conditions */}
          <Card title={tr("Conditions")} description={tr("Valeurs reprises dans les articles (révisions, recette, retards de paiement…).")}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={tr("Allers-retours inclus (par livrable)")}>
                <Input type="number" min={0} max={20} value={form.revisions} onChange={(e) => set("revisions", Math.max(0, Math.round(Number(e.target.value))))} />
              </Field>
              <Field label={tr("Tarif travaux supplémentaires ({currency} HT)", { currency: form.currency })} hint={tr("0 = « tarif en vigueur du Prestataire ».")}>
                <div className="flex gap-1.5">
                  <Input type="number" min={0} step="0.01" value={form.extra_rate} onChange={(e) => set("extra_rate", Math.max(0, Number(e.target.value)))} className="min-w-0 flex-1" />
                  <Select value={form.extra_unit} onChange={(e) => set("extra_unit", e.target.value as Form["extra_unit"])} className="w-auto">
                    {(Object.keys(UNIT_LABEL) as (keyof typeof UNIT_LABEL)[]).map((u) => (
                      <option key={u} value={u}>
                        {UNIT_LABEL[u]}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
              <Field label={tr("Délai de validation du client (jours)")}>
                <Input type="number" min={0} max={365} value={form.options.approval_days ?? 5} onChange={(e) => setOpt({ approval_days: Math.max(0, Math.round(Number(e.target.value))) })} />
              </Field>
              <Field label={tr("Délai de recette (jours)")}>
                <Input type="number" min={0} max={365} value={form.options.acceptance_days ?? 8} onChange={(e) => setOpt({ acceptance_days: Math.max(0, Math.round(Number(e.target.value))) })} />
              </Field>
              <Field label={tr("Délai de paiement des factures (jours)")} hint={tr("Délai légal : 60 jours maximum, sauf exceptions.")}>
                <Input type="number" min={0} max={120} value={form.options.payment_days ?? 30} onChange={(e) => setOpt({ payment_days: Math.max(0, Math.round(Number(e.target.value))) })} />
              </Field>
              <Field label={tr("Préavis avant suspension / résiliation (jours)")}>
                <Input type="number" min={0} max={365} value={form.options.notice_days ?? 15} onChange={(e) => setOpt({ notice_days: Math.max(0, Math.round(Number(e.target.value))) })} />
              </Field>
            </div>
            <div className="mt-5">
              <Toggle checked={form.options.show_initials !== false} onChange={(v) => setOpt({ show_initials: v })} label={tr("Zone « Paraphes » en bas de chaque page")} hint={tr("À l’impression et dans le PDF (contrats de plusieurs pages).")} />
            </div>
          </Card>

          {/* ---------------------------------------------------- clauses */}
          <Card title={tr("Clauses")} description={tr("Activez, désactivez, réordonnez ou modifiez les articles pour ce contrat. La bibliothèque par défaut se règle dans Paramètres & modèles → Contrats.")}>
            <div className="space-y-4">
              <ClauseEditor clauses={form.clauses} lang={form.lang} onChange={(c) => set("clauses", c)} reference={(key) => lib.find((c) => c.key === key) || null} />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  icon="refresh"
                  onClick={async () => {
                    if (await fb.confirm({ title: "Recharger la bibliothèque de clauses ?", text: "Les modifications faites aux clauses de ce contrat seront perdues.", confirmLabel: "Recharger" })) set("clauses", clauseLibrary(form.lang, biz.contract.clauses));
                  }}
                >
                  {tr("Recharger la bibliothèque")}
                </Button>
              </div>
              <PlaceholderLegend />
            </div>
          </Card>

          <Card title={tr("Notes internes")} description={tr("Non imprimées.")}>
            <Textarea rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Card>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button variant="primary" icon="check" loading={saving} onClick={() => void save()}>
              {tr("Enregistrer")} {editId ? tr("les modifications") : tr("le contrat")}
            </Button>
            {tried && errors.length > 0 && <p className="text-[13px] text-brand-600">{tr("À compléter :")} {errors.join(", ")}.</p>}
            <p className="text-xs text-fg/40 sm:ms-auto">{tr("Astuce : Ctrl / ⌘ + S pour enregistrer.")}</p>
          </div>
        </div>

        <aside className={cn("min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:self-start xl:overflow-y-auto", !mobilePreview && "hidden xl:block")}>{previewPane}</aside>
      </div>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={cn("text-fg/55", strong && "font-semibold text-fg")}>{tr(k)}</dt>
      <dd className={cn("tabular-nums", strong && "font-semibold")}>{v}</dd>
    </div>
  );
}

function Mover({ i, n, move }: { i: number; n: number; move: (i: number, d: number) => void }) {
  return (
    <div className="flex flex-col items-center pt-1">
      <button type="button" aria-label={tr("Monter")} disabled={i === 0} onClick={() => move(i, -1)} className="grid h-5 w-6 place-items-center rounded text-fg/35 hover:bg-fg/5 hover:text-fg disabled:opacity-20">
        <Icon name="up" className="h-3.5 w-3.5" />
      </button>
      <span className="text-[11px] tabular-nums text-fg/35">{i + 1}</span>
      <button type="button" aria-label={tr("Descendre")} disabled={i === n - 1} onClick={() => move(i, 1)} className="grid h-5 w-6 place-items-center rounded text-fg/35 hover:bg-fg/5 hover:text-fg disabled:opacity-20">
        <Icon name="down" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
