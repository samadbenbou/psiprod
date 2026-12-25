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
  /** Authenticity QR (api/_lib/verify.js); only on the document detail and the public share payload. */
  verify?: DocVerify | null;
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
  legal_form?: string;
  capital?: string;
  rc_court?: string;
  tp_number?: string;
  cnss_number?: string;
  vat_number?: string;
  site_number?: string;
  /** Clients only, as typed: "example.com" or a full address. */
  website?: string;
  activity?: string;
  /** Public card behind the QR code; null when it is not shared. */
  card_token?: string | null;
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
  hr_documents?: number;
  user_email?: string | null;
  user_role?: string | null;
  // Dossier RH
  matricule?: string;
  gender?: "" | "m" | "f";
  cin?: string;
  cnss_number?: string;
  birth_date?: string | null;
  birth_place?: string;
  nationality?: string;
  address?: string | null;
  city?: string;
  category?: string;
  base_salary?: number | null;
  end_date?: string | null;
  family_status?: "" | "single" | "married" | "divorced" | "widowed";
  children?: number;
  bank_name?: string;
  rib?: string;
  // Identity, contact and bank details (staff file)
  first_name?: string;
  last_name?: string;
  name_ar?: string;
  cin_expiry?: string | null;
  personal_email?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  iban?: string;
  swift?: string;
  cimr_number?: string;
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
  /** Date of the last payment; null for expenses paid on their own date. */
  paid_on?: string | null;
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

/** Numbering series: the five commercial documents, contracts and HR documents. */
export type NumberingKey = DocType | "contract" | "hr";
export type ContractLang = "fr" | "ar" | "en";
export type Lang3<T = string> = Record<ContractLang, T>;
/** A clause of the contract library, as stored in the settings (only the clauses changed from the defaults) or on a contract. */
export type ClauseOverride = { key: string; lang: ContractLang; title: string; body: string; enabled: boolean; custom: boolean };
export type ContractClause = { key: string; enabled: boolean; title: string; body: string; custom?: boolean };
export type ContractSettings = {
  representative: string;
  representative_title: Lang3;
  place: Lang3;
  revisions: number;
  extra_rate: number;
  extra_unit: "hour" | "day" | "flat";
  approval_days: number;
  acceptance_days: number;
  notice_days: number;
  show_initials: boolean;
  clauses: ClauseOverride[];
};

export type ContractStatus = "draft" | "sent" | "signed" | "cancelled";
export type Milestone = { phase: string; deliverable: string; due: string; _k?: string };
export type PaymentStep = { label: string; percent: number; amount: number; due: string; _k?: string };
export type ContractOptions = { pricing?: "lines" | "total"; approval_days?: number; acceptance_days?: number; notice_days?: number; payment_days?: number; show_initials?: boolean; show_words?: boolean };

export type Contract = {
  id: number;
  number: string;
  client_id: number | null;
  quote_id: number | null;
  invoice_id: number | null;
  lang: ContractLang;
  title: string;
  subject: string;
  status: ContractStatus;
  date: string;
  start_date: string | null;
  end_date: string | null;
  scope: string;
  milestones: Milestone[];
  currency: Currency;
  fx_rate: number;
  tax_mode: TaxMode;
  lines: Line[];
  discount_type: "percent" | "amount";
  discount_value: number;
  subtotal: number;
  discount_total: number;
  total_ht: number;
  total_tax: number;
  total: number;
  payment_schedule: PaymentStep[];
  revisions: number;
  extra_rate: number;
  extra_unit: "hour" | "day" | "flat";
  clauses: ContractClause[] | null;
  options: ContractOptions;
  client_signatory: string;
  client_signatory_title: string;
  signed_at: string | null;
  signer_name: string;
  signer_title: string;
  share_token: string | null;
  sent_at: string | null;
  notes: string;
  client_name?: string | null;
  client_email?: string | null;
  client_phone?: string | null;
  quote_number?: string | null;
  invoice_number?: string | null;
  /** Authenticity QR (detail and public payloads only). */
  verify?: DocVerify | null;
  created_at: string;
  updated_at: string;
};

/** What the contract renderer needs (admin preview, PDF, public link). */
export type ContractRenderData = {
  contract: Omit<Contract, "id" | "client_id" | "quote_id" | "invoice_id" | "share_token" | "sent_at" | "notes" | "created_at" | "updated_at" | "fx_rate"> & { quote_number?: string | null };
  party: Partial<Party> | null;
  biz: Pick<BizSettings, "company" | "legal" | "bank" | "branding" | "print" | "footer"> & { contract: Pick<ContractSettings, "representative" | "representative_title" | "place" | "show_initials" | "clauses"> };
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
  numbering: Record<NumberingKey, Numbering>;
  contract: ContractSettings;
  print: {
    compact: boolean;
    show_amount_words: boolean;
    show_bank: boolean;
    show_signature: boolean;
    show_legal: boolean;
    show_client_ice: boolean;
    /** Authenticity QR on issued documents (see DocVerify). */
    verify_qr?: boolean;
    verify_position?: "left" | "right";
    verify_types?: VerifyDocKind[];
  };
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
  > & { lines: Line[]; verify?: DocVerify | null };
  party: Partial<Party> | null;
  biz: Pick<BizSettings, "company" | "legal" | "bank" | "branding" | "print" | "columns" | "footer">;
};

/** Document kinds that can carry the authenticity QR (Paramètres → QR d’authenticité). */
export type VerifyDocKind = DocType | "contract" | "hr";

/**
 * Authenticity QR of an issued document (api/_lib/verify.js). The token is created by the server when the document
 * is issued; `path` (/v/<token>) is made absolute with the site origin before it is encoded in the QR.
 * active: QR printed · draft: not issued yet (no QR) · revoked: removed by the admin until a new one is generated.
 */
export type DocVerify = {
  state: "active" | "draft" | "revoked" | "unavailable";
  token?: string;
  path?: string;
  fingerprint?: string;
  checks?: number;
  last_check_at?: string | null;
  created_at?: string | null;
  revoked_at?: string | null;
  recent?: { at: string; country: string; device: string }[];
};
