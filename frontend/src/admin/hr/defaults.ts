/** What a new HR document starts with: the employee's file, a full month of work, the usual signatory. */
import { today } from "../biz/calc";
import type { Staff } from "../biz/types";
import { defaultDependants, periodEnd, serviceYears } from "./payroll";
import type { Employee, HrContext, HrLang, PayslipInput } from "./types";

export function employeeFromStaff(s: Staff | null | undefined): Employee {
  return {
    name: s?.name || "",
    gender: s?.gender || "",
    matricule: s?.matricule || "",
    cin: s?.cin || "",
    cnss_number: s?.cnss_number || "",
    birth_date: s?.birth_date || "",
    birth_place: s?.birth_place || "",
    nationality: s?.nationality || "",
    address: s?.address || "",
    city: s?.city || "",
    job_title: s?.role || "",
    department: s?.department || "",
    category: s?.category || "",
    contract: s?.contract || "",
    start_date: s?.start_date || "",
    end_date: s?.end_date || "",
    base_salary: s?.base_salary || 0,
    family_status: s?.family_status || "",
    children: s?.children || 0,
    bank_name: s?.bank_name || "",
    rib: s?.rib || "",
  };
}

export function defaultPayslip(e: Employee, ctx: HrContext, period: string): PayslipInput {
  const sc = ctx.settings.payroll;
  return {
    base_salary: e.base_salary || 0,
    working_days: sc.working_days,
    absence_days: 0,
    seniority_years: serviceYears(e.start_date, periodEnd(period) || today()),
    seniority_rate: null,
    overtime_day: 0,
    overtime_night: 0,
    overtime_rest: 0,
    items: [],
    dependants: defaultDependants(e, sc),
    cimr_rate: 0,
    deductions: [],
    leave_taken: 0,
    leave_balance: 0,
    payment_method: "transfer",
    payment_date: periodEnd(period) || today(),
  };
}

export const signatoryOf = (ctx: HrContext, lang: HrLang) => ({ name: ctx.settings.signatory.name || ctx.biz.contract.representative || "", title: ctx.settings.signatory.title[lang] || "" });
