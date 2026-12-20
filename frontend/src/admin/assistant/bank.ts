/**
 * IBAN (ISO 13616, mod 97), Moroccan RIB (24 digits: bank 3, city 3, account 16, key 2; the whole number is a
 * multiple of 97) and SWIFT / BIC. Same rules as api/_lib/bank-ids.js.
 */

export const compactIban = (v: string) => v.replace(/[\s.-]/g, "").toUpperCase();
export const digitsOnly = (v: string) => v.replace(/\D/g, "");

function mod97(digits: string) {
  let r = 0;
  for (let i = 0; i < digits.length; i += 7) r = Number(String(r) + digits.slice(i, i + 7)) % 97;
  return r;
}

export type BankCheck = "empty" | "ok" | "format" | "key";

/** IBAN check: "format" (wrong shape / length) or "key" (check digits do not match). */
export function checkIban(v: string): BankCheck {
  const s = compactIban(v);
  if (!s) return "empty";
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return "format";
  if (s.startsWith("MA") && !/^MA\d{26}$/.test(s)) return "format";
  const moved = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  return mod97(moved) === 1 ? "ok" : "key";
}

/** Moroccan RIB check. */
export function checkRib(v: string): BankCheck {
  const s = digitsOnly(v);
  if (!v.trim()) return "empty";
  if (s.length !== 24 || /[^\d\s.-]/.test(v)) return "format";
  return mod97(s) === 0 ? "ok" : "key";
}

export function checkSwift(v: string): BankCheck {
  const s = v.replace(/\s/g, "").toUpperCase();
  if (!s) return "empty";
  return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s) ? "ok" : "format";
}

/** Moroccan IBAN from a valid RIB: MA + check digits + RIB. */
export function ibanFromRib(rib: string): string {
  const r = digitsOnly(rib);
  if (r.length !== 24) return "";
  const check = 98 - mod97(`${r}2210` + "00"); // M = 22, A = 10
  return `MA${String(check).padStart(2, "0")}${r}`;
}

/** RIB contained in a Moroccan IBAN. */
export const ribFromIban = (iban: string) => {
  const s = compactIban(iban);
  return /^MA\d{26}$/.test(s) ? s.slice(4) : "";
};

/** "MA64 0115 1900 0001 2050 0053 4921" */
export const formatIban = (v: string) => compactIban(v).replace(/(.{4})(?=.)/g, "$1 ");

/** "011 519 0000012050005349 21" (bank, city, account, key) */
export function formatRib(v: string) {
  const s = digitsOnly(v);
  if (s.length !== 24) return v;
  return `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6, 22)} ${s.slice(22)}`;
}
