/** Voir un contrat: A4 preview, print, PDF, share link, "mark as signed", status changes. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../lib/api";
import { Button, Card, Field, Input, Loading, Modal, PageHeader, useFeedback } from "../ui";
import { dateFr, money } from "./calc";
import { AuthPanel } from "./AuthPanel";
import { Alert, Menu, type MenuItem } from "./components";
import { CONTRACT_STATUS, ContractStatusPill, LEGAL_DISCLAIMER, contractRenderData } from "./ContractParts";
import { CONTRACT_PAGE_FOOTER, ContractView, contractPrintCss } from "./ContractView";
import { CONTRACT_LANGS } from "./contract-clauses";
import { idLines } from "./company-ids";
import { ScaledPaper } from "./DocumentView";
import { PaperStage } from "./paper";
import { downloadBlob, pdfName, printStage, renderPdf } from "./pdf";
import { useBiz } from "./store";
import type { Contract, ContractRenderData, ContractStatus, Party } from "./types";
import { tr, trNode, uiLang } from "../i18n";

/** PDF of a rendered contract (multi-page with margins, initials and page numbers). */
export function contractPdf(el: HTMLElement, k: Pick<Contract, "lang" | "options">, initialsDefault = true) {
  const f = CONTRACT_PAGE_FOOTER[k.lang];
  const initials = k.options?.show_initials ?? initialsDefault;
  return renderPdf(el, "a4", { margins: { top: 14, bottom: 16 }, footer: (i, n) => ({ start: initials ? f.initials : undefined, end: f.page(i, n) }), rtl: k.lang === "ar" });
}

/** The renderer gets the QR block of the stored contract (contractRenderData builds from the editable fields only). */
function withVerify(d: ContractRenderData, k: Contract): ContractRenderData {
  return { ...d, contract: { ...d.contract, verify: k.verify } };
}

export function ContractPage() {
  const { id } = useParams();
  const kid = Number(id);
  const nav = useNavigate();
  const fb = useFeedback();
  const { biz } = useBiz();
  const [k, setK] = useState<Contract | null>(null);
  const [party, setParty] = useState<Party | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [sign, setSign] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ item: Contract; party: Party }>(`admin/biz/contracts/${kid}`);
      setK(r.item);
      setParty(r.party);
    } catch (e) {
      fb.error(e);
      nav("/admin/sales/contracts", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kid]);
  useEffect(() => {
    void load();
  }, [load]);

  const data = useMemo(() => (k && biz ? withVerify(contractRenderData(k, party, biz, k.number, k.quote_number), k) : null), [k, party, biz]);
  // Status, share and signature answers carry no QR block: keep the current one (a newly issued draft fetches its own).
  const keepVerify = (item: Contract) => setK((p) => ({ ...item, verify: item.verify ?? p?.verify }));

  if (!k || !biz || !data) return <Loading label={tr("Chargement du contrat…")} />;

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
  const initials = k.options?.show_initials ?? biz.contract.show_initials;
  const getPdf = async () => {
    if (!stageRef.current) throw new Error("Document non prêt.");
    return contractPdf(stageRef.current, k, biz.contract.show_initials);
  };

  const setStatus = (status: ContractStatus) =>
    run("status", async () => {
      const r = await api<{ item: Contract }>(`admin/biz/contracts/${k.id}/status`, { method: "POST", json: { status } });
      if (status === "draft" || k.status === "draft") await load();
      else keepVerify(r.item);
      fb.success(`Statut : ${CONTRACT_STATUS[status].label}.`);
    });
  const duplicate = () =>
    run("dup", async () => {
      const r = await api<{ item: Contract }>(`admin/biz/contracts/${k.id}/duplicate`, { method: "POST" });
      fb.success(`Copie ${r.item.number} créée.`);
      nav(`/admin/sales/contracts/${r.item.id}/edit`);
    });
  const remove = async () => {
    if (!(await fb.confirm({ title: `Supprimer le contrat ${k.number} ?`, text: "Le lien de partage cessera de fonctionner. Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
    await run("del", async () => {
      await api(`admin/biz/contracts/${k.id}`, { method: "DELETE" });
      fb.success("Contrat supprimé.");
      nav("/admin/sales/contracts");
    });
  };

  const more: MenuItem[] = [
    { label: "Imprimer", icon: "printer", onClick: () => run("print", () => printStage("a4", contractPrintCss(k.lang, initials))) },
    { label: "Dupliquer", icon: "duplicate", onClick: duplicate },
    ...(k.quote_id ? [{ label: `Voir le devis ${k.quote_number || ""}`.trim(), icon: "quote", to: `/admin/sales/quotes/${k.quote_id}` }] : []),
    { label: "", divider: true },
    ...(["draft", "sent", "cancelled"] as ContractStatus[]).filter((s) => s !== k.status).map((s) => ({ label: `Marquer « ${CONTRACT_STATUS[s].label} »`, icon: s === "cancelled" ? "x" : "tag", onClick: () => setStatus(s) })),
    { label: "", divider: true },
    { label: "Supprimer", icon: "trash", danger: true, onClick: remove },
  ];

  const lang = CONTRACT_LANGS.find((l) => l.code === k.lang);
  return (
    <div>
      <PageHeader
        title={tr("Contrat {number}", { number: k.number })}
        back="/admin/sales/contracts"
        description={`${k.client_name || "—"} · ${dateFr(k.date)}${k.subject ? ` · ${k.subject}` : ""}`}
        actions={
          <>
            <Button icon="edit" onClick={() => nav(`/admin/sales/contracts/${k.id}/edit`)}>
              {tr("Éditer")}
            </Button>
            <Button icon="download" loading={busy === "pdf"} onClick={() => run("pdf", async () => downloadBlob(await getPdf(), pdfName(k.number, k.client_name)))}>
              {tr("PDF")}
            </Button>
            <Button icon="printer" loading={busy === "print"} onClick={() => run("print", () => printStage("a4", contractPrintCss(k.lang, initials)))} className="hidden sm:inline-flex">
              {tr("Imprimer")}
            </Button>
            <Button variant="dark" icon="share" onClick={() => setShare(true)}>
              {tr("Partager")}
            </Button>
            {k.status !== "signed" && (
              <Button variant="primary" icon="check" onClick={() => setSign(true)}>
                {tr("Marquer signé")}
              </Button>
            )}
            <Menu items={more} />
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <div className="rounded-2xl bg-fg/[0.04] p-3 sm:p-6">
            <div className="mx-auto max-w-[794px] overflow-hidden rounded-md shadow-[0_8px_40px_rgba(0,0,0,0.12)]">
              <ScaledPaper>
                <ContractView data={data} />
              </ScaledPaper>
            </div>
          </div>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <ContractStatusPill status={k.status} />
              <span className="text-xs text-fg/45">{trNode(lang?.label)}</span>
            </div>
            <p className="mt-4 text-[13px] text-fg/50">{tr("Montant TTC")}</p>
            <p className="text-2xl font-bold tabular-nums">{money(k.total, k.currency)}</p>
            <p className="text-xs text-fg/45">{tr("HT")} {money(k.total_ht, k.currency)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-fg/45">{tr("Début")}</dt>
                <dd className="font-medium">{dateFr(k.start_date)}</dd>
              </div>
              <div>
                <dt className="text-fg/45">{tr("Fin / livraison")}</dt>
                <dd className="font-medium">{dateFr(k.end_date)}</dd>
              </div>
              {k.sent_at && (
                <div>
                  <dt className="text-fg/45">{tr("Envoyé le")}</dt>
                  <dd className="font-medium">{dateFr(k.sent_at)}</dd>
                </div>
              )}
              {k.status === "signed" && (
                <div className="col-span-2">
                  <dt className="text-fg/45">{tr("Signé")}</dt>
                  <dd className="font-medium">
                    {tr("le")} {dateFr(k.signed_at)}
                    {k.signer_name ? ` par ${k.signer_name}` : ""}
                    {k.signer_title ? ` (${k.signer_title})` : ""}
                  </dd>
                </div>
              )}
            </dl>
          </Card>
          {party && (
            <Card title={tr("Client")}>
              <Link to={`/admin/sales/clients/${party.id}`} className="font-semibold hover:text-brand-600">
                {party.name}
              </Link>
              <div className="mt-1 space-y-0.5 text-[13px] text-fg/55">
                {party.email && <p>{party.email}</p>}
                {party.phone && <p>{party.phone}</p>}
                {idLines(party, uiLang()).slice(0, 1).map((x) => <p key={x.key}>{x.label} {x.value}</p>)}
              </div>
              {k.quote_id && (
                <Link to={`/admin/sales/quotes/${k.quote_id}`} className="mt-3 inline-block text-[13px] font-medium text-fg/70 hover:text-brand-600">
                  {tr("Devis")} {k.quote_number} →
                </Link>
              )}
            </Card>
          )}
          <AuthPanel
            endpoint={`admin/biz/contracts/${k.id}`}
            kind="contract"
            verify={k.verify}
            print={biz.print}
            issued={k.status !== "draft"}
            onChange={(v) => setK((p) => (p ? { ...p, verify: v } : p))}
            issueLabel={k.status === "draft" ? tr("Marquer « {status} »", { status: tr(CONTRACT_STATUS.sent.label) }) : undefined}
            onIssue={k.status === "draft" ? () => setStatus("sent") : undefined}
          />
          {k.notes && (
            <Card title={tr("Notes internes")}>
              <p className="whitespace-pre-line text-[13px] text-fg/65">{k.notes}</p>
            </Card>
          )}
          <Alert tone="amber" icon="shield" title={LEGAL_DISCLAIMER} />
        </aside>
      </div>

      <PaperStage>
        <ContractView ref={stageRef} data={data} />
      </PaperStage>
      <ContractShareModal open={share} onClose={() => setShare(false)} k={k} party={party} getPdf={getPdf} onChanged={keepVerify} />
      <SignModal open={sign} onClose={() => setSign(false)} k={k} onSigned={keepVerify} />
    </div>
  );
}

function SignModal({ open, onClose, k, onSigned }: { open: boolean; onClose: () => void; k: Contract; onSigned: (k: Contract) => void }) {
  const fb = useFeedback();
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setDate(new Date().toISOString().slice(0, 10));
    setName(k.client_signatory || "");
    setTitle(k.client_signatory_title || "");
  }, [open, k]);
  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ item: Contract }>(`admin/biz/contracts/${k.id}/status`, { method: "POST", json: { status: "signed", signed_at: date, signer_name: name, signer_title: title } });
      onSigned(r.item);
      fb.success(tr("Contrat {number} marqué comme signé.", { number: k.number }));
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={tr("Marquer le contrat comme signé")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Annuler")}
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={() => void save()} disabled={!date}>
            {tr("Enregistrer la signature")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={tr("Date de signature")} required>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={tr("Signataire (client)")}>
          <Input value={name} dir={k.lang === "ar" ? "rtl" : "ltr"} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("Qualité")}>
          <Input value={title} dir={k.lang === "ar" ? "rtl" : "ltr"} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <p className="text-xs text-fg/45">{tr("Conservez l’exemplaire original signé et paraphé par les deux parties.")}</p>
      </div>
    </Modal>
  );
}

function ContractShareModal({ open, onClose, k, party, getPdf, onChanged }: { open: boolean; onClose: () => void; k: Contract; party: Party | null; getPdf: () => Promise<Blob>; onChanged: (k: Contract) => void }) {
  const fb = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const url = k.share_token ? `${window.location.origin}/doc/${k.share_token}` : "";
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
  const create = () =>
    run("create", async () => {
      const r = await api<{ item: Contract }>(`admin/biz/contracts/${k.id}/share`, { method: "POST" });
      onChanged(r.item);
      fb.success("Lien de partage créé.");
    });
  const revoke = () =>
    run("revoke", async () => {
      await api(`admin/biz/contracts/${k.id}/share`, { method: "DELETE" });
      onChanged({ ...k, share_token: null });
      fb.success("Lien désactivé.");
    });
  const msg = { fr: `Bonjour,\nVeuillez trouver le contrat ${k.number} : ${url}`, ar: `السلام عليكم،\nتجدون رفقته العقد ${k.number}: ${url}`, en: `Hello,\nPlease find contract ${k.number}: ${url}` }[k.lang];
  const phone = (party?.phone || "").replace(/[^\d]/g, "").replace(/^0(?=[5-7])/, "212");
  return (
    <Modal open={open} onClose={onClose} title={`Partager le contrat ${k.number}`} footer={<Button onClick={onClose}>{tr("Fermer")}</Button>}>
      <div className="space-y-4">
        {url ? (
          <>
            <Field label={tr("Lien public (lecture seule, non indexé)")}>
              <div className="flex gap-1.5">
                <Input readOnly value={url} onFocus={(e) => e.target.select()} className="font-mono text-[12.5px]" />
                <Button icon="copy" onClick={() => void navigator.clipboard?.writeText(url).then(() => fb.success("Lien copié."))}>
                  {tr("Copier")}
                </Button>
              </div>
            </Field>
            <div className="flex flex-wrap gap-2">
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-fg/[0.03]">
                {tr("Ouvrir")}
              </a>
              <a href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-fg/[0.03]">
                {tr("WhatsApp")}
              </a>
              {party?.email && (
                <a href={`mailto:${party.email}?subject=${encodeURIComponent(`Contrat ${k.number}`)}&body=${encodeURIComponent(msg)}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-fg/10 px-4 text-sm font-medium hover:bg-fg/[0.03]">
                  {tr("E-mail")}
                </a>
              )}
              <Button icon="download" loading={busy === "pdf"} onClick={() => run("pdf", async () => downloadBlob(await getPdf(), pdfName(k.number, k.client_name)))}>
                {tr("PDF à joindre")}
              </Button>
              <Button variant="danger" icon="x" loading={busy === "revoke"} onClick={revoke}>
                {tr("Désactiver le lien")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-fg/65">{tr("Créez un lien en lecture seule : le client consulte, imprime ou télécharge le contrat sans compte. Un brouillon passe au statut « Envoyé ».")}</p>
            <Button variant="primary" icon="link" loading={busy === "create"} onClick={create}>
              {tr("Créer le lien de partage")}
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
