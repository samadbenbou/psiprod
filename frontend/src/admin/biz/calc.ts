/**
 * Commercial maths & formatting. computeTotals() mirrors api/_lib/business.js so the form shows
 * exactly what the server will store.
 */
import type { BizDoc, Currency, DocType, Line, Numbering, TaxMode } from "./types";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type Totals = {
  subtotal: number;
  line_discounts: number;
  global_discount: number;
  discount_total: number;
  total_ht: number;
  total_tax: number;
  total: number;
  taxes: { rate: number; exempt: boolean; base: number; amount: number }[];
};

export function lineNet(l: Line) {
  const g = (l.qty || 0) * (l.price || 0);
  return g - (g * (l.discount || 0)) / 100;
}

export function computeTotals(lines: Line[], mode: TaxMode, discountType: "percent" | "amount", discountValue: number): Totals {
  let gross = 0;
  let lineDisc = 0;
  const nets: { net: number; rate: number; exempt: boolean }[] = [];
  for (const l of lines) {
    if (l.kind !== "item") continue;
    const g = (l.qty || 0) * (l.price || 0);
    const d = (g * (l.discount || 0)) / 100;
    gross += g;
    lineDisc += d;
    nets.push({ net: g - d, rate: l.exempt ? 0 : l.tax_rate || 0, exempt: !!l.exempt });
  }
  const afterLines = gross - lineDisc;
  let globalDisc = discountType === "amount" ? Math.max(0, discountValue || 0) : (afterLines * Math.min(100, Math.max(0, discountValue || 0))) / 100;
  globalDisc = Math.min(globalDisc, Math.max(0, afterLines));
  const factor = afterLines > 0 ? 1 - globalDisc / afterLines : 1;
  const groups = new Map<string, { rate: number; exempt: boolean; amount: number }>();
  for (const n of nets) {
    const k = n.exempt ? "x" : String(n.rate);
    const g = groups.get(k) || { rate: n.rate, exempt: n.exempt, amount: 0 };
    g.amount += n.net * factor;
    groups.set(k, g);
  }
  let totalHt = 0;
  let totalTax = 0;
  const taxes: Totals["taxes"] = [];
  for (const g of [...groups.values()].sort((a, b) => b.rate - a.rate)) {
    const base = mode === "ttc" ? round2(g.amount / (1 + g.rate / 100)) : round2(g.amount);
    const tax = mode === "ttc" ? round2(g.amount - base) : round2((base * g.rate) / 100);
    totalHt += base;
    totalTax += tax;
    taxes.push({ rate: g.rate, exempt: g.exempt, base, amount: tax });
  }
  totalHt = round2(totalHt);
  totalTax = round2(totalTax);
  return {
    subtotal: round2(gross),
    line_discounts: round2(lineDisc),
    global_discount: round2(globalDisc),
    discount_total: round2(lineDisc + globalDisc),
    total_ht: totalHt,
    total_tax: totalTax,
    total: round2(totalHt + totalTax),
    taxes,
  };
}

/* ------------------------------------------------------------------ formatting */

const nf2 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nfq = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const spaces = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

/**
 * In the Arabic (right-to-left) admin an amount is isolated as one left-to-right run, so "21 667,60 MAD" keeps its order
 * instead of being split at its spaces. The isolate marks are invisible; `plain()` removes them for e-mails and exports.
 */
const ltr = (s: string) => (typeof document !== "undefined" && document.documentElement.dir === "rtl" ? `\u2066${s}\u2069` : s);
export const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, "");

/** 21 667,60 MAD */
export const money = (v: number | null | undefined, cur: string = "MAD") => ltr(`${spaces(nf2.format(v || 0))} ${cur}`);
/** 21 668 MAD (no decimals, for KPIs) */
export const money0 = (v: number | null | undefined, cur: string = "MAD") => ltr(`${spaces(nf0.format(Math.round(v || 0)))} ${cur}`);
export const amount = (v: number | null | undefined) => ltr(spaces(nf2.format(v || 0)));
export const qty = (v: number | null | undefined) => ltr(spaces(nfq.format(v || 0)));
export const pct = (v: number) => `${String(Math.round(v * 100) / 100).replace(".", ",")} %`;

/** 2026-03-12 → 12/03/2026 */
export const dateFr = (s?: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
export const dateLong = (s?: string | null) =>
  s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—";
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function endOfMonth(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export function formatNumber(cfg: Numbering, year: number, seq: number) {
  const parts = [cfg.prefix];
  if (cfg.year === "YYYY") parts.push(String(year));
  else if (cfg.year === "YY") parts.push(String(year).slice(2));
  parts.push(String(seq).padStart(cfg.pad, "0"));
  return parts.filter((p) => p !== "").join(cfg.sep);
}

/* ------------------------------------------------------------------ amount in French words */

const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

function below100(n: number): string {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7 || t === 9) {
    if (t === 7 && u === 1) return "soixante et onze";
    return `${TENS[t]}-${UNITS[10 + u]}`;
  }
  if (u === 0) return t === 8 ? "quatre-vingts" : TENS[t];
  if (u === 1 && t !== 8) return `${TENS[t]} et un`;
  return `${TENS[t]}-${UNITS[u]}`;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  let s = "";
  if (h > 0) s = h === 1 ? "cent" : `${UNITS[h]} cent${r === 0 ? "s" : ""}`;
  if (r > 0) s += (s ? " " : "") + below100(r);
  return s;
}

/** Integer in French words (up to billions), e.g. 21667 → "vingt et un mille six cent soixante-sept". */
export function frenchWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const billions = Math.floor(n / 1e9);
  const millions = Math.floor((n % 1e9) / 1e6);
  const thousands = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  if (billions) parts.push(`${below1000(billions)} milliard${billions > 1 ? "s" : ""}`);
  if (millions) parts.push(`${below1000(millions)} million${millions > 1 ? "s" : ""}`);
  // "mille" is invariable and the words before it lose their plural "s" (deux cent mille, quatre-vingt mille).
  if (thousands) parts.push(thousands === 1 ? "mille" : `${below1000(thousands).replace(/(cent|vingt)s$/, "$1")} mille`);
  if (rest) parts.push(below1000(rest));
  return parts.join(" ");
}

const CURRENCY_WORDS: Record<string, [string, string, string, string]> = {
  MAD: ["dirham", "dirhams", "centime", "centimes"],
  EUR: ["euro", "euros", "centime", "centimes"],
  USD: ["dollar", "dollars", "cent", "cents"],
  GBP: ["livre sterling", "livres sterling", "penny", "pence"],
  DZD: ["dinar algérien", "dinars algériens", "centime", "centimes"],
};

/** "Vingt et un mille six cent soixante-sept dirhams et soixante centimes" */
export function amountInWords(v: number, cur: Currency | string = "MAD") {
  const [one, many, cOne, cMany] = CURRENCY_WORDS[cur] || [cur, cur, "centime", "centimes"];
  const total = Math.round(Math.abs(v) * 100);
  const int = Math.floor(total / 100);
  const cents = total % 100;
  // "un million de dirhams": "de" after round millions / billions
  const w = frenchWords(int);
  const unit = int > 1 ? many : one;
  const de = /(million|milliard)s?$/.test(w) ? (/^[aeiouy]/i.test(unit) ? "d’" : "de ") : "";
  let s = `${w} ${de}${unit}`;
  if (cents) s += ` et ${frenchWords(cents)} ${cents > 1 ? cMany : cOne}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------------------------------------------ labels */

export const DOC_META: Record<DocType, { label: string; plural: string; short: string; path: string; icon: string; article: string; partyLabel: string }> = {
  quote: { label: "Devis", plural: "Devis", short: "Devis", path: "/admin/sales/quotes", icon: "quote", article: "le devis", partyLabel: "Client" },
  invoice: { label: "Facture", plural: "Factures", short: "Facture", path: "/admin/sales/invoices", icon: "invoice", article: "la facture", partyLabel: "Client" },
  credit: { label: "Avoir", plural: "Avoirs", short: "Avoir", path: "/admin/sales/credit-notes", icon: "credit", article: "l’avoir", partyLabel: "Client" },
  delivery: { label: "Bon de livraison", plural: "Bons de livraison", short: "BL", path: "/admin/sales/delivery-notes", icon: "truck", article: "le bon de livraison", partyLabel: "Client" },
  purchase: { label: "Bon de commande", plural: "Bons de commande", short: "BC", path: "/admin/purchases/orders", icon: "cart", article: "le bon de commande", partyLabel: "Fournisseur" },
};

export type Tone = "neutral" | "green" | "red" | "amber" | "blue" | "violet";

export const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "neutral" },
  pending: { label: "En attente", tone: "amber" },
  unpaid: { label: "Non payée", tone: "red" },
  paid: { label: "Payée", tone: "green" },
  partial: { label: "Partielle", tone: "blue" },
  overdue: { label: "En retard", tone: "red" },
  cancelled: { label: "Annulée", tone: "neutral" },
  sent: { label: "Envoyé", tone: "blue" },
  accepted: { label: "Accepté", tone: "green" },
  refused: { label: "Refusé", tone: "red" },
  invoiced: { label: "Facturé", tone: "violet" },
  expired: { label: "Expiré", tone: "amber" },
  validated: { label: "Validé", tone: "green" },
  delivered: { label: "Livré", tone: "green" },
  ordered: { label: "Commandé", tone: "blue" },
  received: { label: "Reçu", tone: "green" },
};

/** Labels that depend on the document type (masculine documents). */
export function statusLabel(status: string, type?: DocType) {
  const m = STATUS_META[status];
  if (!m) return status;
  if ((type === "purchase" || type === "delivery" || type === "quote" || type === "credit") && ["paid", "unpaid", "cancelled"].includes(status)) {
    return { paid: "Payé", unpaid: "Non payé", cancelled: "Annulé" }[status] as string;
  }
  return m.label;
}

export const PAY_STATUS: Record<string, { label: string; tone: Tone }> = {
  paid: { label: "Réglé", tone: "green" },
  partial: { label: "Partiel", tone: "blue" },
  unpaid: { label: "À régler", tone: "amber" },
  overdue: { label: "En retard", tone: "red" },
};

export const METHODS: Record<string, string> = {
  transfer: "Virement",
  cash: "Espèces",
  check: "Chèque",
  card: "Carte bancaire",
  lcr: "Effet / LCR",
  direct_debit: "Prélèvement",
  other: "Autre",
};

export const CURRENCY_LABEL: Record<string, string> = { MAD: "Dirham marocain (MAD)", EUR: "Euro (EUR)", USD: "Dollar US (USD)", GBP: "Livre sterling (GBP)", DZD: "Dinar algérien (DZD)" };

export const TAX_OPTIONS: { value: string; label: string }[] = [
  { value: "20", label: "20 %" },
  { value: "14", label: "14 %" },
  { value: "10", label: "10 %" },
  { value: "7", label: "7 %" },
  { value: "5.5", label: "5,5 %" },
  { value: "0", label: "0 %" },
  { value: "x", label: "Non TVA / Exonéré" },
];

export const taxValue = (l: Pick<Line, "exempt" | "tax_rate">) => (l.exempt ? "x" : String(l.tax_rate ?? 20));
export const taxLabel = (l: Pick<Line, "exempt" | "tax_rate">) => (l.exempt ? "Exo." : pct(l.tax_rate || 0));

export const CONTRACTS: Record<string, string> = { cdi: "CDI", cdd: "CDD", freelance: "Freelance", intern: "Stage", anapec: "ANAPEC", other: "Autre" };
export const STAFF_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Actif", tone: "green" },
  on_leave: { label: "En congé", tone: "amber" },
  left: { label: "Parti", tone: "neutral" },
};

/** Which conversions are offered from a document. */
export const CONVERSIONS: Record<DocType, { to: DocType; label: string }[]> = {
  quote: [
    { to: "invoice", label: "Convertir en facture" },
    { to: "delivery", label: "Créer un bon de livraison" },
  ],
  delivery: [{ to: "invoice", label: "Facturer ce bon de livraison" }],
  invoice: [
    { to: "credit", label: "Créer un avoir" },
    { to: "delivery", label: "Créer un bon de livraison" },
  ],
  credit: [],
  purchase: [],
};

export const docPath = (d: Pick<BizDoc, "type" | "id">) => `${DOC_META[d.type].path}/${d.id}`;

/** CSV download (Excel-friendly: UTF-8 BOM, semicolons). */
export function downloadCsv(filename: string, head: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : plain(String(v));
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\ufeff" + [head, ...rows].map((r) => r.map(esc).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const newKey = () => Math.random().toString(36).slice(2, 10);
