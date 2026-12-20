/** Voir: document preview + actions (Éditer, Partager, PDF, convertir, paiements…). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button, Card, Icon, IconButton, Loading, PageHeader, useFeedback } from "../ui";
import { CONVERSIONS, DOC_META, METHODS, STATUS_META, dateFr, docPath, money, statusLabel } from "./calc";
import { Menu, PaymentModal, Pill, StatusPill, docLabel, type MenuItem } from "./components";
import { DocumentView, PrintStage, ScaledPaper, type DocVariant } from "./DocumentView";
import { downloadBlob, pdfName, printStage, renderPdf } from "./pdf";
import { ShareModal } from "./ShareModal";
import { useBiz } from "./store";
import type { BizDoc, DocRenderData, DocType, Party, Payment } from "./types";
import { tr } from "../i18n";
import { AuthPanel } from "./AuthPanel";
import { VERIFY_DEFAULT_TYPES } from "./AuthQr";

/** Status that issues a draft (the authenticity QR is only printed on issued documents). */
const ISSUE_STATUS: Partial<Record<DocType, string>> = { quote: "sent", invoice: "pending", credit: "validated", purchase: "ordered" };

type Related = { id: number; type: DocType; number: string; date: string; total: number; status: string; currency: string };

const QUICK_STATUS: Record<DocType, string[]> = {
  quote: ["draft", "sent", "accepted", "refused"],
  invoice: ["pending", "unpaid", "paid", "cancelled"],
  credit: ["draft", "validated", "cancelled"],
  delivery: ["pending", "delivered", "cancelled"],
  purchase: ["draft", "ordered", "received", "cancelled"],
};

export function DocumentPage({ type }: { type: DocType }) {
  const { id } = useParams();
  const docId = Number(id);
  const nav = useNavigate();
  const fb = useFeedback();
  const { biz } = useBiz();
  const m = DOC_META[type];
  const [doc, setDoc] = useState<BizDoc | null>(null);
  const [party, setParty] = useState<Party | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [related, setRelated] = useState<Related[]>([]);
  const [share, setShare] = useState(false);
  const [pay, setPay] = useState(false);
  const [variant, setVariant] = useState<DocVariant>("a4");
  const [busy, setBusy] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [sp, setSp] = useSearchParams();
  useEffect(() => {
    if (sp.get("share") === "1") {
      setShare(true);
      const next = new URLSearchParams(sp);
      next.delete("share");
      setSp(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await api<{ item: BizDoc; party: Party; payments: Payment[]; related: Related[] }>(`admin/biz/documents/${docId}`);
      if (r.item.type !== type) {
        nav(docPath(r.item), { replace: true });
        return;
      }
      setDoc(r.item);
      setParty(r.party);
      setPayments(r.payments);
      setRelated(r.related);
    } catch (e) {
      fb.error(e);
      nav(m.path, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, type]);

  useEffect(() => {
    void load();
  }, [load]);

  const data: DocRenderData | null = useMemo(
    () => (doc && biz ? { doc: { ...doc, lines: doc.lines || [] }, party, biz } : null),
    [doc, party, biz],
  );

  const getPdf = useCallback(
    async (v: DocVariant = "a4") => {
      if (v !== variant) {
        setVariant(v);
        await new Promise((r) => setTimeout(r, 80));
      }
      if (!stageRef.current) throw new Error("Document non prêt.");
      const blob = await renderPdf(stageRef.current, v);
      if (v !== "a4") setVariant("a4");
      return blob;
    },
    [variant],
  );

  if (!doc || !biz || !data) return <Loading label={tr("Chargement du document…")} />;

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

  const setStatus = (status: string) =>
    run("status", async () => {
      const r = await api<{ item: BizDoc }>(`admin/biz/documents/${doc.id}/status`, { method: "POST", json: { status } });
      fb.success(`Statut : ${statusLabel(r.item.effective_status, type)}.`);
      await load();
    });

  const convert = (to: DocType) =>
    run("convert", async () => {
      const restock = to === "credit" ? await fb.confirm({ title: "Remettre les articles en stock ?", text: "Choisissez « Oui » pour un retour de marchandise. Pour une simple correction de prix, choisissez « Non ».", confirmLabel: "Oui, remettre en stock" }) : false;
      const r = await api<{ item: BizDoc }>(`admin/biz/documents/${doc.id}/convert`, { method: "POST", json: { to, restock } });
      fb.success(tr("Document créé : {doc} {number}", { doc: docLabel(to), number: r.item.number }));
      nav(`${DOC_META[to].path}/${r.item.id}/edit`);
    });

  const duplicate = () =>
    run("dup", async () => {
      const r = await api<{ item: BizDoc }>(`admin/biz/documents/${doc.id}/duplicate`, { method: "POST" });
      fb.success(`Copie ${r.item.number} créée.`);
      nav(`${m.path}/${r.item.id}/edit`);
    });

  const remove = async () => {
    if (!(await fb.confirm({ title: tr("Supprimer {article} {number} ?", { article: tr(m.article), number: doc.number }), text: "Les mouvements de stock liés sont annulés. Cette action est définitive.", confirmLabel: "Supprimer", danger: true }))) return;
    await run("del", async () => {
      await api(`admin/biz/documents/${doc.id}`, { method: "DELETE" });
      fb.success("Document supprimé.");
      nav(m.path);
    });
  };

  const deletePayment = async (p: Payment) => {
    if (!(await fb.confirm({ title: "Supprimer ce paiement ?", text: `${money(p.amount, doc.currency)} du ${dateFr(p.date)}`, confirmLabel: "Supprimer", danger: true }))) return;
    await run("pay-del", async () => {
      await api(`admin/biz/payments/${p.id}`, { method: "DELETE" });
      fb.success("Paiement supprimé.");
      await load();
    });
  };

  const payable = (type === "invoice" || type === "purchase") && !["draft", "cancelled"].includes(doc.status) && doc.remaining > 0.005;
  const issueStatus = doc.status === "draft" ? ISSUE_STATUS[type] : undefined;
  const more: MenuItem[] = [
    ...CONVERSIONS[type].map((c) => ({ label: tr(c.label), icon: "convert", onClick: () => convert(c.to), disabled: type === "delivery" && doc.status === "invoiced" })),
    ...(CONVERSIONS[type].length ? [{ label: "", divider: true }] : []),
    ...(type === "quote" ? [{ label: "Créer un contrat", icon: "stamp", to: `/admin/sales/contracts/new?quote=${doc.id}` }] : []),
    { label: "Dupliquer", icon: "duplicate", onClick: duplicate },
    { label: "Imprimer", icon: "printer", onClick: () => run("print", () => printStage("a4")) },
    {
      label: "Ticket 80 mm",
      icon: "receipt",
      onClick: () =>
        run("ticket", async () => {
          setVariant("ticket");
          await new Promise((r) => setTimeout(r, 60));
          await printStage("ticket");
          setVariant("a4");
        }),
    },
    { label: "", divider: true },
    ...QUICK_STATUS[type].filter((s) => s !== doc.status).map((s) => ({ label: `Marquer « ${statusLabel(s, type)} »`, icon: s === "paid" ? "check" : s === "cancelled" ? "x" : "tag", onClick: () => setStatus(s) })),
    { label: "", divider: true },
    { label: "Supprimer", icon: "trash", danger: true, onClick: remove },
  ];

  const pct = doc.total > 0 ? Math.min(100, ((doc.paid + doc.credited) / doc.total) * 100) : 0;

  return (
    <div>
      <PageHeader
        title={`${docLabel(type)} ${doc.number}`}
        back={m.path}
        description={`${doc.party_name || "—"} · ${dateFr(doc.date)}${doc.subject ? ` · ${doc.subject}` : ""}`}
        actions={
          <>
            <Button icon="edit" onClick={() => nav(`${m.path}/${doc.id}/edit`)}>
              {tr("Éditer")}
            </Button>
            <Button icon="download" loading={busy === "pdf"} onClick={() => run("pdf", async () => downloadBlob(await getPdf("a4"), pdfName(doc.number, doc.party_name)))}>
              {tr("PDF")}
            </Button>
            <Button variant="dark" icon="share" onClick={() => setShare(true)}>
              {tr("Partager")}
            </Button>
            {payable && (
              <Button variant="primary" icon="wallet" onClick={() => setPay(true)}>
                {type === "purchase" ? tr("Régler") : tr("Paiement")}
              </Button>
            )}
            <Menu items={more} />
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {doc.verify?.state === "draft" && issueStatus && biz.print.verify_qr !== false && (biz.print.verify_types ?? VERIFY_DEFAULT_TYPES).includes(type) && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-fg/[0.07] bg-surface px-4 py-2.5 text-sm">
              <Icon name="qr" className="h-5 w-5 shrink-0 text-fg/45" />
              <p className="min-w-0 flex-1 text-fg/65">{tr("Brouillon : le QR d’authenticité sera imprimé dès que le document sera émis.")}</p>
              <Button size="sm" variant="dark" loading={busy === "status"} onClick={() => setStatus(issueStatus)}>
                {tr("Marquer « {status} »", { status: tr(statusLabel(issueStatus, type)) })}
              </Button>
            </div>
          )}
          <div className="rounded-2xl bg-fg/[0.04] p-3 sm:p-6">
            <div className="mx-auto max-w-[794px] overflow-hidden rounded-md shadow-[0_8px_40px_rgba(0,0,0,0.12)]">
              <ScaledPaper>
                <DocumentView data={data} />
              </ScaledPaper>
            </div>
          </div>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <StatusPill status={doc.effective_status} type={type} />
              {doc.sent_at && <span className="text-xs text-fg/45">{tr("Envoyé le")} {dateFr(doc.sent_at)}</span>}
            </div>
            <p className="mt-4 text-[13px] text-fg/50">{type === "credit" ? tr("Montant de l’avoir") : tr("Montant TTC")}</p>
            <p className="text-2xl font-bold tabular-nums">{money(doc.total, doc.currency)}</p>
            {doc.currency !== "MAD" && <p className="text-xs text-fg/45">≈ {money(doc.total * doc.fx_rate, "MAD")}</p>}
            {(type === "invoice" || type === "purchase") && !["draft", "cancelled"].includes(doc.status) && (
              <>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-fg/[0.07]" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                  <div className={cn("h-full rounded-full", pct >= 99.99 ? "bg-emerald-500" : "bg-sky-500")} style={{ width: `${pct}%` }} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-fg/45">{tr("Réglé")}</dt>
                    <dd className="font-semibold tabular-nums">{money(doc.paid, doc.currency)}</dd>
                    {doc.credited > 0.005 && <dd className="text-xs text-fg/50">{tr("+ avoirs")} {money(doc.credited, doc.currency)}</dd>}
                  </div>
                  <div>
                    <dt className="text-fg/45">{tr("Reste à payer")}</dt>
                    <dd className={cn("font-semibold tabular-nums", doc.remaining > 0 && "text-brand-600")}>{money(doc.remaining, doc.currency)}</dd>
                  </div>
                  <div>
                    <dt className="text-fg/45">{tr("Échéance")}</dt>
                    <dd className={cn("font-medium", doc.days_overdue > 0 && "text-brand-600")}>
                      {dateFr(doc.due_date)}
                      {doc.days_overdue > 0 && <span className="block text-xs">{doc.days_overdue} {tr("j de retard")}</span>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-fg/45">{tr("Mode")}</dt>
                    <dd className="font-medium">{METHODS[doc.payment_method] ? tr(METHODS[doc.payment_method]) : "—"}</dd>
                  </div>
                </dl>
              </>
            )}
          </Card>

          {(type === "invoice" || type === "purchase") && (
            <Card
              title={tr("Paiements")}
              padded={false}
              actions={
                payable ? (
                  <Button size="sm" icon="plus" onClick={() => setPay(true)}>
                    {tr("Ajouter")}
                  </Button>
                ) : undefined
              }
            >
              {payments.length ? (
                <ul className="divide-y divide-fg/[0.06]">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-700">
                        <Icon name="check" className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold tabular-nums">{money(p.amount, doc.currency)}</span>
                        <span className="block truncate text-xs text-fg/45">
                          {dateFr(p.date)} · {METHODS[p.method] ? tr(METHODS[p.method]) : p.method}
                          {p.reference ? ` · ${p.reference}` : ""}
                        </span>
                      </span>
                      <IconButton icon="trash" label={tr("Supprimer le paiement")} onClick={() => deletePayment(p)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-4 text-sm text-fg/45">{tr("Aucun paiement enregistré.")}</p>
              )}
            </Card>
          )}

          <AuthPanel
            endpoint={`admin/biz/documents/${doc.id}`}
            kind={type}
            verify={doc.verify}
            print={biz.print}
            issued={doc.status !== "draft"}
            onChange={(v) => setDoc((d) => (d ? { ...d, verify: v } : d))}
            issueLabel={issueStatus ? tr("Marquer « {status} »", { status: tr(statusLabel(issueStatus, type)) }) : undefined}
            onIssue={issueStatus ? () => setStatus(issueStatus) : undefined}
          />

          {related.length > 0 && (
            <Card title={tr("Documents liés")} padded={false}>
              <ul className="divide-y divide-fg/[0.06]">
                {related.map((r) => (
                  <li key={r.id}>
                    <Link to={`${DOC_META[r.type].path}/${r.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-fg/[0.02]">
                      <Icon name={DOC_META[r.type].icon} className="h-4 w-4 text-fg/45" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{r.number}</span>
                        <span className="block text-xs text-fg/45">
                          {docLabel(r.type)} · {dateFr(r.date)}
                        </span>
                      </span>
                      <Pill tone={STATUS_META[r.status]?.tone || "neutral"}>{statusLabel(r.status, r.type)}</Pill>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {party && (
            <Card title={type === "purchase" ? tr("Fournisseur") : tr("Client")}>
              <Link to={`${type === "purchase" ? "/admin/purchases/suppliers" : "/admin/sales/clients"}/${party.id}`} className="font-semibold hover:text-brand-600">
                {party.name}
              </Link>
              <div className="mt-1 space-y-0.5 text-[13px] text-fg/55">
                {party.email && <p>{party.email}</p>}
                {party.phone && <p>{party.phone}</p>}
                {party.city && <p>{party.city}</p>}
              </div>
            </Card>
          )}
        </aside>
      </div>

      <PrintStage ref={stageRef} data={data} variant={variant} />
      <ShareModal
        open={share}
        onClose={() => setShare(false)}
        doc={doc}
        party={party}
        getPdf={getPdf}
        setVariant={setVariant}
        onChanged={(patch) => setDoc((d) => (d ? { ...d, ...patch } : d))}
      />
      <PaymentModal
        open={pay}
        onClose={() => setPay(false)}
        doc={doc}
        kind={type === "purchase" ? "out" : "in"}
        onSaved={() => {
          setPay(false);
          void load();
        }}
      />
    </div>
  );
}
