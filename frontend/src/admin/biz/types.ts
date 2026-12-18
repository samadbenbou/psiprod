/** Types shared by the commercial module (mirrors api/_lib/business.js). */

export type DocType = "quote" | "invoice" | "credit" | "delivery" | "purchase";
export type Currency = "MAD" | "EUR" | "USD" | "GBP" | "DZD";
export type TaxMode = "ht" | "ttc";

export type Line = {
  kind: "item" | "section" | "note";
  item_id?: number | null;
  ref?: string;
  name: string;
  description?: string;
  qty?: number;
  unit?: string;
  price?: number;
  discount?: number;
  tax_rate?: number;
  exempt?: boolean;
  /** client-side key only */
  _k?: string;
};

export type DocOptions = { restock?: boolean; hide_prices?: boolean; show_signature?: boolean; deposit?: number; skip_stock?: boolean; grouped?: boolean };

export type BizDoc = {
  id: number;
  type: DocType;
  number: string;
  seq: number;
  client_id: number | null;
  supplier_id: number | null;
  staff_id: number | null;
  date: string;
  due_date: string | null;
  subject: string;
  po_number: string;
  payment_method: string;
  currency: Currency;
  fx_rate: number;
  tax_mode: TaxMode;
  lines?: Line[];
  lines_count?: number;
  discount_type: "percent" | "amount";
  discount_value: number;
  subtotal: number;
  discount_total: number;
  total_ht: number;
  total_tax: number;
  total: number;
  status: string;
  effective_status: string;
  pay_status: string | null;
  partial: boolean;
  notes: string;
  terms: string;
  source_id: number | null;
  source_ids: number[];
  invoice_id: number | null;
  share_token: string | null;
  sent_at: string | null;
  options: DocOptions;
  paid: number;
  credited: number;
  remaining: number;
  days_overdue: number;
  last_payment: string | null;
  client_name?: string | null;
  client_email?: string | null;
  client_phone?: string | null;
  supplier_name?: string | null;
  supplier_email?: string | null;
  staff_name?: string | null;
  party_name: string;
  created_at: string;
  updated_at: string;
};

export type Party = {
  id: number;
  code: string;
  type: "company" | "individual";
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  address: string | null;
  city: string;
  country: string;
  ice: string;
  rc?: string;
  if_number?: string;
  category?: string;
  currency?: Currency;
  payment_terms: number;
  opening_balance?: number;
  notes: string | null;
  active: boolean;
  // client balances (MAD)
  invoiced?: number;
  paid?: number;
  credited?: number;
  open_credit?: number;
  remaining?: number;
  overdue?: number;
  count?: number;
  last_date?: string | null;
  // supplier debt (MAD)
  debt?: number;
  purchased?: number;
  next_due?: string | null;
};

export type Item = {
  id: number;
  ref: string;
  name: string;
  kind: "service" | "product";
  category: string;
  description: string | null;
  unit: string;
  price: number;
  cost: number;
  tax_rate: number;
  tax_exempt: boolean;
  track_stock: boolean;
  stock_initial: number;
  stock_min: number;
  active: boolean;
  stock: number;
  stock_state: "service" | "out" | "critical" | "ok";
  stock_value: number;
  out_qty: number;
  in_qty: number;
};

export type StockMove = { id: number; item_id: number; document_id: number | null; qty: number; reason: string; note: string; date: string; doc_type?: string; doc_number?: string; user_name?: string };

export type Staff = {
  id: number;
  name: string;
  role: string;
  department: string;
  email: string;
  phone: string;
  status: "active" | "on_leave" | "left";
  contract: string;
  start_date: string | null;
  monthly_cost: number | null;
  user_id: number | null;
  photo: string;
  skills: string | null;
  permissions: string | null;
  notes: string | null;
  documents?: number;
  user_email?: string | null;
  user_role?: string | null;
};

export type Expense = {
  id: number;
  date: string;
  category: string;
  supplier_id: number | null;
  supplier_name?: string | null;
  description: string;
  reference: string;
  amount: number;
  tax_rate: number;
  currency: Currency;
  fx_rate: number;
  payment_method: string;
  paid_amount: number;
  due_date: string | null;
  attachment: string;
  notes: string | null;
  remaining: number;
  status: "paid" | "partial" | "unpaid" | "overdue";
  amount_mad: number;
};

export type Payment = {
  id: number;
  document_id: number;
  date: string;
  amount: number;
  method: string;
  reference: string;
  notes: string | null;
  due_date: string | null;
  number?: string;
  type?: DocType;
  currency?: Currency;
  fx_rate?: number;
  party_name?: string;
  user_name?: string | null;
  client_id?: number | null;
};

export type Numbering = { prefix: string; sep: string; year: "YYYY" | "YY" | "none"; start: number; pad: number; reset: "yearly" | "never" };
export type PdfColumn = { key: string; label: string; visible: boolean };

export type BizSettings = {
  company: { name: string; tagline: string; address: string; city: string; zip: string; country: string; phone: string; phone2: string; email: string; website: string; capital: string };
  legal: { ice: string; rc: string; if_number: string; tp: string; cnss: string };
  bank: { name: string; account_name: string; rib: string; iban: string; swift: string };
  currency: Currency;
  fx: Record<string, number>;
  tax_rate: number;
  price_mode: TaxMode;
  payment_terms: number;
  quote_validity: number;
  branding: {
    logo: string;
    logo_width: number;
    watermark: string;
    watermark_enabled: boolean;
    watermark_size: number;
    watermark_opacity: number;
    stamp: string;
    stamp_width: number;
    primary: string;
    head_bg: string;
    head_text: string;
  };
  numbering: Record<DocType, Numbering>;
  print: { compact: boolean; show_amount_words: boolean; show_bank: boolean; show_signature: boolean; show_legal: boolean; show_client_ice: boolean };
  columns: PdfColumn[];
  footer: { terms: string; quote_terms: string; notes: string; text: string };
  email: { subject: string; body: string };
  expense_categories: string[];
};

export type BizMeta = { currencies: Currency[]; tax_rates: number[]; methods: string[]; column_keys: string[]; mail: boolean; statuses: Record<DocType, string[]> };

/** What a document renderer needs (admin preview, PDF, public link). */
export type DocRenderData = {
  doc: Pick<
    BizDoc,
    | "type" | "number" | "date" | "due_date" | "subject" | "po_number" | "payment_method" | "currency" | "tax_mode" | "discount_type" | "discount_value"
    | "subtotal" | "discount_total" | "total_ht" | "total_tax" | "total" | "status" | "effective_status" | "notes" | "terms" | "options" | "paid" | "remaining" | "credited"
  > & { lines: Line[] };
  party: Partial<Party> | null;
  biz: Pick<BizSettings, "company" | "legal" | "bank" | "branding" | "print" | "columns" | "footer">;
};
