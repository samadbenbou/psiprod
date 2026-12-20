import type { PaperBiz } from "../biz/paper";
import type { DocVerify, Lang3, Numbering, Staff } from "../biz/types";

export type HrType = "work_attestation" | "work_certificate" | "salary_attestation" | "payslip" | "internship_attestation" | "leave_attestation" | "mission_order" | "warning" | "hiring_letter";
export type HrLang = "fr" | "ar" | "en";

export type IrBracket = { up_to: number | null; rate: number; deduction: number };
export type SeniorityStep = { years: number; rate: number };

/** Moroccan payroll scale (editable in Documents RH → Barème). */
export type PayrollScale = {
  hours_month: number;
  working_days: number;
  cnss_employee: number;
  cnss_employer: number;
  cnss_ceiling: number;
  amo_employee: number;
  amo_employer: number;
  family_allowance: number;
  training_tax: number;
  fp_threshold: number;
  fp_rate_low: number;
  fp_rate_high: number;
  fp_cap: number;
  family_deduction: number;
  family_max: number;
  overtime_day: number;
  overtime_night: number;
  overtime_rest: number;
  ir_scale: IrBracket[];
  seniority: SeniorityStep[];
};

export type HrSettings = {
  signatory: { name: string; title: Lang3 };
  place: Lang3;
  show_payslip_note: boolean;
  payroll: PayrollScale;
};

export type HrBiz = PaperBiz & { numbering: { hr: Numbering }; contract: { representative: string; representative_title: Lang3 } };

export type HrContext = { biz: HrBiz; settings: HrSettings; defaults: HrSettings; staff: Staff[]; types: HrType[] };

/** Copy of the employee's file at issue time (editable on the document). */
export type Employee = {
  name: string;
  gender: "" | "m" | "f";
  matricule: string;
  cin: string;
  cnss_number: string;
  birth_date: string;
  birth_place: string;
  nationality: string;
  address: string;
  city: string;
  job_title: string;
  department: string;
  category: string;
  contract: string;
  start_date: string;
  end_date: string;
  base_salary: number;
  family_status: "" | "single" | "married" | "divorced" | "widowed";
  children: number;
  bank_name: string;
  rib: string;
};

export type PayItem = { label: string; amount: number; taxable: boolean };
export type Deduction = { label: string; amount: number };

export type PayslipInput = {
  base_salary: number;
  working_days: number;
  absence_days: number;
  seniority_years: number;
  seniority_rate: number | null; // null = from the scale
  overtime_day: number; // hours at +25 %
  overtime_night: number; // hours at +50 %
  overtime_rest: number; // hours at +100 %
  items: PayItem[];
  dependants: number;
  cimr_rate: number;
  deductions: Deduction[];
  leave_taken: number;
  leave_balance: number;
  payment_method: string;
  payment_date: string;
};

export type PayslipResult = {
  base: number;
  absence: number;
  base_due: number;
  worked_days: number;
  hourly: number;
  seniority_years: number;
  seniority_rate: number;
  seniority_base: number;
  seniority: number;
  overtime: { day: number; night: number; rest: number; total: number };
  taxable_items: number;
  nontaxable_items: number;
  gross: number;
  sbi: number;
  cnss_base: number;
  cnss: number;
  amo: number;
  cimr: number;
  fp_rate: number;
  fp: number;
  sni: number;
  ir_rate: number;
  ir_gross: number;
  family_count: number;
  family_deduction: number;
  ir: number;
  total_gains: number;
  total_deductions: number;
  net: number;
  other_deductions: number;
  net_to_pay: number;
  employer: { cnss: number; family_allowance: number; training_tax: number; amo: number; total: number };
  cost: number;
};

export type Ytd = { months: number; totals: Partial<Record<"gross" | "sbi" | "cnss" | "amo" | "ir" | "net" | "worked_days", number>> };

/** Stored in biz_hr_documents.data. */
export type HrData = {
  employee: Employee;
  fields: Record<string, unknown>;
  payslip?: PayslipInput;
  result?: PayslipResult;
  ytd?: Ytd;
  signatory: { name: string; title: string };
  place: string;
};

export type HrDoc = {
  id: number;
  type: HrType;
  staff_id: number | null;
  staff_name: string;
  number: string;
  lang: HrLang;
  date: string;
  period: string;
  title: string;
  data: HrData;
  created_by_name?: string | null;
  /** Authenticity QR (detail payload only). */
  verify?: DocVerify | null;
  created_at: string;
  updated_at: string;
};
