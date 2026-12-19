/**
 * Moroccan payslip (bulletin de paie) — indicative computation, every rate comes from the editable scale:
 *  1. Salaire de base due = base − unpaid absence days × base / working days (26).
 *  2. Prime d'ancienneté = rate of the scale (5 / 10 / 15 / 20 / 25 % after 2 / 5 / 12 / 20 / 25 years)
 *     × (salaire de base due + heures supplémentaires).
 *  3. Heures supplémentaires: hourly rate = base / 191 h, +25 % / +50 % / +100 %.
 *  4. Salaire brut imposable (SBI) = base due + ancienneté + heures supp. + primes imposables.
 *     Indemnités non imposables are added to the net only (no CNSS, AMO or IR).
 *  5. CNSS salarié 4.48 % of SBI capped at 6 000; AMO 2.26 % of SBI (no cap); CIMR optional.
 *  6. Frais professionnels: 35 % of SBI when the annual SBI (×12) is ≤ 78 000, else 25 %, capped at 35 000 / 12 per month.
 *  7. Salaire net imposable (SNI) = SBI − CNSS − AMO − CIMR − frais professionnels.
 *  8. IR = SNI × rate − deduction of the bracket (monthly 2025 scale), minus 41.67 per dependant (max 6), never below 0.
 *  9. Net = SBI − CNSS − AMO − CIMR − IR + indemnités non imposables; net à payer = net − avances / retenues diverses.
 * Employer charges (information): CNSS 8.98 % capped, allocations familiales 6.40 %, TFP 1.60 %, AMO 4.11 %.
 */
import type { Employee, PayrollScale, PayslipInput, PayslipResult } from "./types";

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const pos = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

/** Completed years of service between the hiring date and `at` (both ISO). */
export function serviceYears(start: string | null | undefined, at: string): number {
  if (!start || !/^\d{4}-\d{2}-\d{2}/.test(start) || !/^\d{4}-\d{2}-\d{2}/.test(at)) return 0;
  const [y1, m1, d1] = start.slice(0, 10).split("-").map(Number);
  const [y2, m2, d2] = at.slice(0, 10).split("-").map(Number);
  let y = y2 - y1;
  if (m2 < m1 || (m2 === m1 && d2 < d1)) y--;
  return Math.max(0, y);
}

/** Last day of a "YYYY-MM" period. */
export const periodEnd = (period: string) => {
  const [y, m] = period.split("-").map(Number);
  if (!y || !m) return "";
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export function seniorityRate(scale: PayrollScale, years: number) {
  let rate = 0;
  for (const s of scale.seniority) if (years >= s.years) rate = s.rate;
  return rate;
}

/** Dependants for the IR family deduction: children + a spouse when married (editable on the payslip). */
export const defaultDependants = (e: Pick<Employee, "children" | "family_status">, scale: PayrollScale) => Math.min(scale.family_max, pos(e.children) + (e.family_status === "married" ? 1 : 0));

export function irBracket(scale: PayrollScale, sni: number) {
  return scale.ir_scale.find((b) => b.up_to === null || sni <= b.up_to) || scale.ir_scale[scale.ir_scale.length - 1];
}

export function computePayslip(input: PayslipInput, scale: PayrollScale): PayslipResult {
  const base = pos(input.base_salary);
  const wd = pos(input.working_days) || scale.working_days;
  const absDays = Math.min(wd, pos(input.absence_days));
  const absence = r2((base / wd) * absDays);
  const baseDue = r2(base - absence);
  const hourly = scale.hours_month > 0 ? base / scale.hours_month : 0;
  const ot = {
    day: r2(pos(input.overtime_day) * hourly * (1 + scale.overtime_day / 100)),
    night: r2(pos(input.overtime_night) * hourly * (1 + scale.overtime_night / 100)),
    rest: r2(pos(input.overtime_rest) * hourly * (1 + scale.overtime_rest / 100)),
    total: 0,
  };
  ot.total = r2(ot.day + ot.night + ot.rest);
  const years = pos(input.seniority_years);
  const sRate = input.seniority_rate == null ? seniorityRate(scale, years) : pos(input.seniority_rate);
  const sBase = r2(baseDue + ot.total);
  const seniority = r2((sBase * sRate) / 100);
  const items = input.items || [];
  const taxable = r2(items.filter((i) => i.taxable).reduce((a, i) => a + pos(i.amount), 0));
  const nontaxable = r2(items.filter((i) => !i.taxable).reduce((a, i) => a + pos(i.amount), 0));
  const sbi = r2(baseDue + seniority + ot.total + taxable);
  const gross = r2(sbi + nontaxable);
  const cnssBase = r2(Math.min(sbi, scale.cnss_ceiling));
  const cnss = r2((cnssBase * scale.cnss_employee) / 100);
  const amo = r2((sbi * scale.amo_employee) / 100);
  const cimr = r2((sbi * pos(input.cimr_rate)) / 100);
  const fpRate = sbi * 12 <= scale.fp_threshold ? scale.fp_rate_low : scale.fp_rate_high;
  const fp = r2(Math.min((sbi * fpRate) / 100, scale.fp_cap / 12));
  const sni = r2(Math.max(0, sbi - cnss - amo - cimr - fp));
  const b = irBracket(scale, sni);
  const irGross = r2(Math.max(0, (sni * b.rate) / 100 - b.deduction));
  const famCount = Math.min(scale.family_max, Math.round(pos(input.dependants)));
  const famDed = r2(Math.min(irGross, famCount * scale.family_deduction));
  const ir = r2(Math.max(0, irGross - famDed));
  const net = r2(sbi - cnss - amo - cimr - ir + nontaxable);
  const other = r2((input.deductions || []).reduce((a, d) => a + pos(d.amount), 0));
  const employer = {
    cnss: r2((cnssBase * scale.cnss_employer) / 100),
    family_allowance: r2((sbi * scale.family_allowance) / 100),
    training_tax: r2((sbi * scale.training_tax) / 100),
    amo: r2((sbi * scale.amo_employer) / 100),
    total: 0,
  };
  employer.total = r2(employer.cnss + employer.family_allowance + employer.training_tax + employer.amo);
  return {
    base,
    absence,
    base_due: baseDue,
    worked_days: r2(wd - absDays),
    hourly: r2(hourly),
    seniority_years: years,
    seniority_rate: sRate,
    seniority_base: sBase,
    seniority,
    overtime: ot,
    taxable_items: taxable,
    nontaxable_items: nontaxable,
    gross,
    sbi,
    cnss_base: cnssBase,
    cnss,
    amo,
    cimr,
    fp_rate: fpRate,
    fp,
    sni,
    ir_rate: b.rate,
    ir_gross: irGross,
    family_count: famCount,
    family_deduction: famDed,
    ir,
    total_gains: gross,
    total_deductions: r2(cnss + amo + cimr + ir + other),
    net,
    other_deductions: other,
    net_to_pay: r2(net - other),
    employer,
    cost: r2(gross + employer.total),
  };
}
