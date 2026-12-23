/**
 * The printable document (Devis, Facture, Avoir, Bon de livraison, Bon de commande).
 * Used by the admin preview, the PDF export, browser printing and the public share link.
 * Colours are fixed (never theme tokens): a document is always printed on white paper.
 */
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { METHODS, amount, amountInWords, computeTotals, dateFr, lineNet, pct, qty } from "./calc";
import { PaperAuthQr, TicketAuthQr, showsAuthQr } from "./AuthQr";
import { documentIds } from "./company-ids";
import type { DocRenderData, DocType, Line } from "./types";

const TITLES: Record<DocType, string> = { quote: "Devis", invoice: "Facture", credit: "Avoir", delivery: "Bon de livraison", purchase: "Bon de commande" };
const WORDS_LEAD: Record<DocType, string> = {
  quote: "Arrêté le présent devis à la somme de",
  invoice: "Arrêtée la présente facture à la somme de",
  credit: "Arrêté le présent avoir à la somme de",
  delivery: "Arrêté le présent bon de livraison à la somme de",
  purchase: "Arrêté le présent bon de commande à la somme de",
};

const INK = "#111114";
const MUTED = "#6b6b73";
const LINE = "#e6e6ea";

export type DocVariant = "a4" | "ticket";

/** Legal identifiers line of the footer (shared with contracts and HR documents). */
export function legalLine(b: Pick<DocRenderData["biz"], "company" | "legal">) {
  const l = b.legal;
  return [
    b.company.name,
    b.company.capital && `Capital : ${b.company.capital}`,
    l.ice && `I.C.E : ${l.ice}`,
    l.rc && `R.C : ${l.rc}`,
    l.if_number && `I.F : ${l.if_number}`,
    l.tp && `T.P : ${l.tp}`,
    l.cnss && `CNSS : ${l.cnss}`,
  ]
    .filter(Boolean)
    .join("  ·  ");
}

const priceLabel = (label: string, mode: string) => (label.trim().toLowerCase() === "p.u." ? `P.U. ${mode === "ttc" ? "TTC" : "HT"}` : label);

/** Line value for the "Total HT" / "Total TTC" columns (before the global discount, like most invoicing tools). */
function lineTotals(l: Line, mode: string) {
  const net = lineNet(l);
  const rate = l.exempt ? 0 : l.tax_rate || 0;
  return mode === "ttc" ? { ht: net / (1 + rate / 100), ttc: net } : { ht: net, ttc: net * (1 + rate / 100) };
}

export const DocumentView = forwardRef<HTMLDivElement, { data: DocRenderData; variant?: DocVariant; className?: string; style?: CSSProperties }>(function DocumentView(
  { data, variant = "a4", className, style },
  ref,
) {
  if (variant === "ticket") return <Ticket ref={ref} data={data} />;
  const { doc, party, biz } = data;
  const br = biz.branding;
  const lines = doc.lines || [];
  const hidePrices = doc.type === "delivery" && !!doc.options?.hide_prices;
  const t = computeTotals(lines, doc.tax_mode, doc.discount_type, doc.discount_value);
  const cols = biz.columns.filter((c) => c.visible && (!hidePrices || ["ref", "designation", "qty", "unit"].includes(c.key)));
  const hasDiscount = lines.some((l) => l.kind === "item" && (l.discount || 0) > 0);
  const shown = cols.filter((c) => c.key !== "discount" || hasDiscount);
  const cur = doc.currency;
  const partyTitle = doc.type === "purchase" ? "Fournisseur" : doc.type === "delivery" ? "Livré à" : doc.type === "quote" ? "Client" : "Facturé à";
  const dueLabel = doc.type === "quote" ? "Valable jusqu’au" : doc.type === "delivery" ? "Date de livraison" : "Échéance";
  const showSignature = biz.print.show_signature && doc.options?.show_signature !== false;
  const bank = biz.bank;
  const hasBank = biz.print.show_bank && (bank.rib || bank.iban) && (doc.type === "invoice" || doc.type === "quote");
  const paidStamp = doc.type === "invoice" && doc.effective_status === "paid";
  const authQr = showsAuthQr(biz.print, doc.type, doc.verify) ? doc.verify : null;
  const pad = "13mm";

  return (
    <div
      ref={ref}
      dir="ltr"
      lang="fr"
      className={`doc-paper ${className || ""}`}
      style={{
        position: "relative",
        width: "210mm",
        minHeight: "297mm",
        padding: `${pad} ${pad} 10mm`,
        background: "#fff",
        color: INK,
        fontFamily: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
        fontSize: "9.6pt",
        lineHeight: 1.45,
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        overflow: "hidden",
        ...style,
      }}
    >
      {br.watermark_enabled && br.watermark && (
        <img
          src={br.watermark}
          alt=""
          crossOrigin="anonymous"
          style={{ position: "absolute", left: "50%", top: "50%", width: `${br.watermark_size}%`, transform: "translate(-50%, -50%)", opacity: br.watermark_opacity / 100, pointerEvents: "none" }}
        />
      )}
      {paidStamp && (
        <div
          aria-hidden
          style={{ position: "absolute", left: "24mm", top: "64mm", transform: "rotate(-12deg)", border: "2.5px solid #0f9d58", color: "#0f9d58", borderRadius: 8, padding: "3px 14px", fontWeight: 800, fontSize: "18pt", letterSpacing: 3, opacity: 0.28 }}
        >
          PAYÉE
        </div>
      )}

      {/* header */}
      <div style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: "10mm", alignItems: "flex-start" }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {br.logo ? (
            <img src={br.logo} alt={biz.company.name} crossOrigin="anonymous" style={{ width: br.logo_width, maxWidth: "80mm", height: "auto", display: "block", marginBottom: 10 }} />
          ) : (
            <div style={{ fontSize: "16pt", fontWeight: 800, color: br.primary, marginBottom: 6 }}>{biz.company.name}</div>
          )}
          <div style={{ color: MUTED, fontSize: "8.4pt", lineHeight: 1.5 }}>
            <div style={{ color: INK, fontWeight: 700, fontSize: "9.4pt" }}>{biz.company.name}</div>
            {biz.company.tagline && <div>{biz.company.tagline}</div>}
            <div>{[biz.company.address, [biz.company.zip, biz.company.city].filter(Boolean).join(" "), biz.company.country].filter(Boolean).join(", ")}</div>
            <div>{[biz.company.phone, biz.company.phone2].filter(Boolean).join("  ·  ")}</div>
            <div>{[biz.company.email, biz.company.website].filter(Boolean).join("  ·  ")}</div>
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontSize: "21pt", fontWeight: 800, letterSpacing: "-0.01em", color: br.primary, textTransform: "uppercase", lineHeight: 1.1 }}>{TITLES[doc.type]}</div>
          <div style={{ marginTop: 4, fontSize: "11pt", fontWeight: 700 }}>N° {doc.number}</div>
          <table style={{ marginTop: 8, marginLeft: "auto", borderCollapse: "collapse", fontSize: "8.6pt" }}>
            <tbody>
              <MetaRow label="Date" value={dateFr(doc.date)} />
              {doc.due_date && <MetaRow label={dueLabel} value={dateFr(doc.due_date)} />}
              {doc.po_number && <MetaRow label={doc.type === "purchase" ? "Réf. fournisseur" : "N° bon de commande"} value={doc.po_number} />}
              {doc.payment_method && <MetaRow label="Mode de paiement" value={METHODS[doc.payment_method] || doc.payment_method} />}
              {cur !== "MAD" && <MetaRow label="Devise" value={cur} />}
            </tbody>
          </table>
        </div>
      </div>

      {/* party */}
      <div style={{ position: "relative", display: "flex", justifyContent: "flex-end", marginTop: "8mm" }}>
        <div style={{ width: "88mm", border: `1px solid ${LINE}`, borderRadius: 8, padding: "10px 14px", background: "rgba(255,255,255,0.85)" }}>
          <div style={{ fontSize: "7.6pt", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: MUTED }}>{partyTitle}</div>
          <div style={{ marginTop: 3, fontSize: "10.6pt", fontWeight: 700 }}>{party?.name || "—"}</div>
          <div style={{ color: "#3a3a40", fontSize: "8.6pt" }}>
            {party?.contact_name && <div>À l’attention de {party.contact_name}</div>}
            {party?.address && <div style={{ whiteSpace: "pre-line" }}>{party.address}</div>}
            {(party?.city || party?.country) && <div>{[party?.city, party?.country].filter(Boolean).join(", ")}</div>}
            {biz.print.show_client_ice &&
              documentIds(party).map((x) => (
                <div key={x.key}>
                  {x.label} : {x.value}
                </div>
              ))}
            {(party?.email || party?.phone) && <div>{[party?.phone, party?.email].filter(Boolean).join("  ·  ")}</div>}
          </div>
        </div>
      </div>

      {doc.subject && (
        <div style={{ position: "relative", marginTop: "6mm", fontSize: "9.4pt" }}>
          <span style={{ fontWeight: 700 }}>Objet : </span>
          {doc.subject}
        </div>
      )}

      {/* lines */}
      <table style={{ position: "relative", width: "100%", marginTop: "5mm", borderCollapse: "separate", borderSpacing: 0, fontSize: "8.8pt" }}>
        <thead>
          <tr>
            {shown.map((c, i) => (
              <th
                key={c.key}
                style={{
                  background: br.head_bg,
                  color: br.head_text,
                  padding: "7px 8px",
                  fontWeight: 700,
                  fontSize: "7.8pt",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  textAlign: c.key === "designation" || c.key === "ref" ? "left" : c.key === "unit" ? "center" : "right",
                  borderTopLeftRadius: i === 0 ? 6 : 0,
                  borderBottomLeftRadius: i === 0 ? 6 : 0,
                  borderTopRightRadius: i === shown.length - 1 ? 6 : 0,
                  borderBottomRightRadius: i === shown.length - 1 ? 6 : 0,
                  whiteSpace: "nowrap",
                  width: c.key === "designation" ? "auto" : undefined,
                }}
              >
                {c.key === "price" ? priceLabel(c.label, doc.tax_mode) : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            if (l.kind === "section") {
              return (
                <tr key={i} className="doc-row">
                  <td colSpan={shown.length} style={{ padding: "9px 8px 5px", fontWeight: 700, fontSize: "9pt", borderBottom: `1.5px solid ${br.primary}`, color: br.primary }}>
                    {l.name}
                  </td>
                </tr>
              );
            }
            if (l.kind === "note") {
              return (
                <tr key={i} className="doc-row">
                  <td colSpan={shown.length} style={{ padding: "6px 8px", color: MUTED, fontStyle: "italic", borderBottom: `1px solid ${LINE}`, whiteSpace: "pre-line" }}>
                    {[l.name, l.description].filter(Boolean).join("\n")}
                  </td>
                </tr>
              );
            }
            const lt = lineTotals(l, doc.tax_mode);
            return (
              <tr key={i} className="doc-row">
                {shown.map((c) => (
                  <td
                    key={c.key}
                    style={{
                      padding: "7px 8px",
                      borderBottom: `1px solid ${LINE}`,
                      verticalAlign: "top",
                      textAlign: c.key === "designation" || c.key === "ref" ? "left" : c.key === "unit" ? "center" : "right",
                      whiteSpace: c.key === "designation" ? "normal" : "nowrap",
                      fontVariantNumeric: "tabular-nums",
                      color: c.key === "ref" ? MUTED : INK,
                    }}
                  >
                    {c.key === "ref" && (l.ref || "")}
                    {c.key === "designation" && (
                      <>
                        <div style={{ fontWeight: 600 }}>{l.name}</div>
                        {l.description && <div style={{ color: MUTED, fontSize: "8.2pt", whiteSpace: "pre-line", marginTop: 1 }}>{l.description}</div>}
                      </>
                    )}
                    {c.key === "qty" && qty(l.qty)}
                    {c.key === "unit" && (l.unit || "")}
                    {c.key === "price" && amount(l.price)}
                    {c.key === "discount" && ((l.discount || 0) > 0 ? pct(l.discount || 0) : "")}
                    {c.key === "tax" && (l.exempt ? "Exo." : pct(l.tax_rate || 0))}
                    {c.key === "total_ht" && amount(lt.ht)}
                    {c.key === "total_ttc" && amount(lt.ttc)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* totals */}
      {!hidePrices && (
        <div className="doc-row" style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: "8mm", marginTop: "6mm", alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: "8.6pt" }}>
            {biz.print.show_amount_words && (
              <div style={{ border: `1px dashed ${LINE}`, borderRadius: 8, padding: "8px 12px", background: "rgba(250,250,251,0.9)" }}>
                <div style={{ color: MUTED }}>{WORDS_LEAD[doc.type]} :</div>
                <div style={{ marginTop: 2, fontWeight: 700 }}>
                  {amountInWords(doc.total, cur)} {doc.tax_mode === "ttc" || t.total_tax > 0 ? "TTC" : ""}
                </div>
              </div>
            )}
          </div>
          <table style={{ width: "80mm", borderCollapse: "collapse", fontSize: "9pt", fontVariantNumeric: "tabular-nums" }}>
            <tbody>
              {t.discount_total > 0 && (
                <>
                  <TotRow label={`Total brut ${doc.tax_mode === "ttc" ? "TTC" : "HT"}`} value={amount(t.subtotal)} />
                  <TotRow label={`Remise${doc.discount_type === "percent" && doc.discount_value > 0 && !hasDiscount ? ` (${pct(doc.discount_value)})` : ""}`} value={`− ${amount(t.discount_total)}`} />
                </>
              )}
              <TotRow label="Total HT" value={amount(t.total_ht)} strong />
              {t.taxes.map((x) => (
                <TotRow key={x.exempt ? "x" : x.rate} label={x.exempt ? "Exonéré de TVA" : `TVA ${pct(x.rate)}${t.taxes.length > 1 ? ` sur ${amount(x.base)}` : ""}`} value={amount(x.amount)} />
              ))}
              <tr>
                <td style={{ padding: "8px 10px", background: br.primary, color: "#fff", fontWeight: 800, borderTopLeftRadius: 6, borderBottomLeftRadius: 6 }}>
                  {doc.type === "credit" ? "Montant de l’avoir" : "Total TTC"}
                </td>
                <td style={{ padding: "8px 10px", background: br.primary, color: "#fff", fontWeight: 800, textAlign: "right", whiteSpace: "nowrap", borderTopRightRadius: 6, borderBottomRightRadius: 6 }}>
                  {amount(doc.total)} {cur}
                </td>
              </tr>
              {doc.type === "invoice" && doc.paid + doc.credited > 0.005 && (
                <>
                  {doc.paid > 0.005 && <TotRow label="Déjà réglé" value={`− ${amount(doc.paid)}`} />}
                  {doc.credited > 0.005 && <TotRow label="Avoirs" value={`− ${amount(doc.credited)}`} />}
                  <TotRow label="Reste à payer" value={`${amount(doc.remaining)} ${cur}`} strong />
                  {doc.paid + doc.credited - doc.total > 0.005 && <TotRow label="Solde en faveur du client" value={`${amount(doc.paid + doc.credited - doc.total)} ${cur}`} />}
                </>
              )}
              {doc.type === "quote" && (doc.options?.deposit || 0) > 0 && <TotRow label={`Acompte à la commande (${pct(doc.options?.deposit || 0)})`} value={`${amount((doc.total * (doc.options?.deposit || 0)) / 100)} ${cur}`} strong />}
            </tbody>
          </table>
        </div>
      )}

      {/* notes / terms / bank */}
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: hasBank ? "1fr 72mm" : "1fr", gap: "8mm", marginTop: "7mm", fontSize: "8.4pt" }}>
        <div>
          {doc.notes && <Block title="Remarques">{doc.notes}</Block>}
          {doc.terms && <Block title={doc.type === "quote" ? "Conditions" : "Conditions de règlement"}>{doc.terms}</Block>}
        </div>
        {hasBank && (
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 8, padding: "8px 12px" }}>
            <div style={{ fontSize: "7.6pt", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: MUTED }}>Coordonnées bancaires</div>
            <div style={{ marginTop: 3, lineHeight: 1.55 }}>
              {bank.name && <div>{bank.name}</div>}
              {bank.account_name && <div>Titulaire : {bank.account_name}</div>}
              {bank.rib && <div>RIB : {bank.rib}</div>}
              {bank.iban && <div>IBAN : {bank.iban}</div>}
              {bank.swift && <div>SWIFT : {bank.swift}</div>}
            </div>
          </div>
        )}
      </div>

      {/* signatures */}
      {showSignature && (
        <div className="doc-row" style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: "10mm", marginTop: "8mm", fontSize: "8.4pt" }}>
          <div style={{ width: "70mm" }}>
            {doc.type === "quote" && (
              <>
                <div style={{ fontWeight: 700 }}>Bon pour accord</div>
                <div style={{ color: MUTED }}>Date, cachet et signature du client</div>
                <div style={{ height: "24mm", border: `1px dashed ${LINE}`, borderRadius: 8, marginTop: 6 }} />
              </>
            )}
            {doc.type === "delivery" && (
              <>
                <div style={{ fontWeight: 700 }}>Reçu conforme</div>
                <div style={{ color: MUTED }}>Nom, date et signature du destinataire</div>
                <div style={{ height: "24mm", border: `1px dashed ${LINE}`, borderRadius: 8, marginTop: 6 }} />
              </>
            )}
          </div>
          <div style={{ width: "70mm", textAlign: "center" }}>
            <div style={{ fontWeight: 700 }}>{biz.company.name}</div>
            <div style={{ color: MUTED }}>Cachet et signature</div>
            <div style={{ height: br.stamp ? "30mm" : "22mm", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 4 }}>
              {br.stamp && <img src={br.stamp} alt="" crossOrigin="anonymous" style={{ width: br.stamp_width, maxWidth: "100%", maxHeight: "34mm", objectFit: "contain" }} />}
            </div>
          </div>
        </div>
      )}

      {/* footer (+ authenticity QR of issued documents) */}
      <div style={{ position: "relative", marginTop: "auto", paddingTop: "6mm" }}>
        {authQr && <PaperAuthQr verify={authQr} position={biz.print.verify_position} style={{ marginBottom: "4mm" }} />}
        {biz.footer.text && <div style={{ textAlign: "center", fontSize: "8.2pt", color: "#3a3a40", marginBottom: 6, whiteSpace: "pre-line" }}>{biz.footer.text}</div>}
        <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 6, textAlign: "center", fontSize: "7.4pt", color: MUTED, lineHeight: 1.55 }}>
          {biz.print.show_legal && <div>{legalLine(biz)}</div>}
          <div>{[biz.company.address, biz.company.city, biz.company.phone, biz.company.email, biz.company.website].filter(Boolean).join("  ·  ")}</div>
        </div>
      </div>
    </div>
  );
});

function MetaRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <tr>
      <td style={{ padding: "1.5px 10px 1.5px 0", color: MUTED, textAlign: "right", whiteSpace: "nowrap" }}>{label}</td>
      <td style={{ padding: "1.5px 0", fontWeight: 600, textAlign: "right", whiteSpace: "nowrap" }}>{value}</td>
    </tr>
  );
}

function TotRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr>
      <td style={{ padding: "4px 10px", color: strong ? INK : MUTED, fontWeight: strong ? 700 : 400, borderBottom: `1px solid ${LINE}` }}>{label}</td>
      <td style={{ padding: "4px 10px", textAlign: "right", fontWeight: strong ? 700 : 500, borderBottom: `1px solid ${LINE}`, whiteSpace: "nowrap" }}>{value}</td>
    </tr>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: "7.6pt", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: MUTED }}>{title}</div>
      <div style={{ marginTop: 2, whiteSpace: "pre-line", color: "#2a2a30" }}>{children}</div>
    </div>
  );
}

/** 80 mm thermal / compact receipt layout. */
const Ticket = forwardRef<HTMLDivElement, { data: DocRenderData }>(function Ticket({ data }, ref) {
  const { doc, party, biz } = data;
  const t = computeTotals(doc.lines || [], doc.tax_mode, doc.discount_type, doc.discount_value);
  const hidePrices = doc.type === "delivery" && !!doc.options?.hide_prices;
  const sep = <div style={{ borderTop: "1px dashed #999", margin: "6px 0" }} />;
  return (
    <div ref={ref} dir="ltr" lang="fr" className="doc-paper doc-ticket" style={{ width: "80mm", padding: "4mm", background: "#fff", color: "#000", fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: "8.4pt", lineHeight: 1.35, boxSizing: "border-box" }}>
      <div style={{ textAlign: "center" }}>
        {biz.branding.logo && <img src={biz.branding.logo} alt="" crossOrigin="anonymous" style={{ width: Math.min(biz.branding.logo_width, 160), maxWidth: "60mm", margin: "0 auto 4px", display: "block", filter: "grayscale(1)" }} />}
        <div style={{ fontWeight: 700 }}>{biz.company.name}</div>
        <div>{[biz.company.address, biz.company.city].filter(Boolean).join(", ")}</div>
        <div>{biz.company.phone}</div>
        {biz.legal.ice && <div>ICE {biz.legal.ice}</div>}
      </div>
      {sep}
      <div style={{ fontWeight: 700, textAlign: "center", textTransform: "uppercase" }}>
        {TITLES[doc.type]} {doc.number}
      </div>
      <div style={{ textAlign: "center" }}>{dateFr(doc.date)}</div>
      {party?.name && <div style={{ marginTop: 4 }}>Client : {party.name}</div>}
      {sep}
      {(doc.lines || []).map((l, i) =>
        l.kind !== "item" ? (
          <div key={i} style={{ fontWeight: 700, marginTop: 3 }}>
            {l.name}
          </div>
        ) : (
          <div key={i} style={{ marginBottom: 3 }}>
            <div>{l.name}</div>
            {!hidePrices ? (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>
                  {qty(l.qty)} × {amount(l.price)}
                  {(l.discount || 0) > 0 ? ` −${pct(l.discount || 0)}` : ""}
                </span>
                <span>{amount(lineNet(l))}</span>
              </div>
            ) : (
              <div>Qté : {qty(l.qty)}</div>
            )}
          </div>
        ),
      )}
      {!hidePrices && (
        <>
          {sep}
          {t.discount_total > 0 && <Kv k="Remise" v={`−${amount(t.discount_total)}`} />}
          <Kv k="Total HT" v={amount(t.total_ht)} />
          {t.taxes.map((x) => (
            <Kv key={x.exempt ? "x" : x.rate} k={x.exempt ? "Exonéré" : `TVA ${pct(x.rate)}`} v={amount(x.amount)} />
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "10pt", marginTop: 2 }}>
            <span>TOTAL TTC</span>
            <span>
              {amount(doc.total)} {doc.currency}
            </span>
          </div>
          {doc.type === "invoice" && doc.paid > 0 && <Kv k="Reste à payer" v={amount(doc.remaining)} />}
        </>
      )}
      {sep}
      <div style={{ textAlign: "center" }}>{biz.footer.notes || "Merci pour votre confiance."}</div>
      <div style={{ textAlign: "center", marginTop: 2 }}>{biz.company.website}</div>
      {showsAuthQr(biz.print, doc.type, doc.verify) && <TicketAuthQr verify={doc.verify} />}
    </div>
  );
});

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ helpers */

/** Scales the A4 paper down to fit its container (preview), keeping the layout pixel-exact. */
export function ScaledPaper({ children, maxScale = 1 }: { children: ReactNode; maxScale?: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [h, setH] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      const s = Math.min(maxScale, o.clientWidth / i.offsetWidth);
      setScale(s);
      setH(i.offsetHeight * s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [maxScale]);
  return (
    <div ref={outer} style={{ width: "100%", height: h, position: "relative" }}>
      <div ref={inner} style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: "max-content", position: "absolute", left: 0, top: 0 }}>
        {children}
      </div>
    </div>
  );
}

/**
 * Off-screen, unscaled copy of the document used for PDF export and printing.
 * Lives in <body> as #psi-print; styles.css shows only this node when printing.
 */
export const PrintStage = forwardRef<HTMLDivElement, { data: DocRenderData | null; variant?: DocVariant }>(function PrintStage({ data, variant = "a4" }, ref) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.id = "psi-print";
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    setHost(el);
    return () => el.remove();
  }, []);
  if (!host || !data) return null;
  return createPortal(<DocumentView ref={ref} data={data} variant={variant} />, host);
});
