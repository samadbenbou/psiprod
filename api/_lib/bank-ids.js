// @ts-check
/**
 * Bank identifiers of the staff file: IBAN (ISO 13616, mod-97), Moroccan RIB (24 digits, key = mod 97) and SWIFT / BIC.
 * Same rules as frontend/src/admin/assistant/bank.ts (live checks in the staff form).
 */
import { fail, isEmail } from './http.js';

/** "ma64 0115 1900…" → "MA640115…" */
export const compactIban = (/** @type {unknown} */ v) => String(v ?? '').replace(/[\s.-]/g, '').toUpperCase();

/** Remainder of a long digit string modulo 97 (chunked, no BigInt needed). @param {string} digits */
function mod97(digits) {
  let r = 0;
  for (let i = 0; i < digits.length; i += 7) r = Number(String(r) + digits.slice(i, i + 7)) % 97;
  return r;
}

/** Valid IBAN: country + 2 check digits + BBAN, mod 97 = 1. Moroccan IBANs are 28 characters (MA + 2 + RIB of 24 digits). */
export function validIban(/** @type {string} */ iban) {
  const s = compactIban(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith('MA') && !/^MA\d{26}$/.test(s)) return false;
  const moved = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  return mod97(moved) === 1;
}

/** Moroccan RIB: 24 digits (bank 3, city 3, account 16, key 2) whose value is a multiple of 97. */
export function validRib(/** @type {string} */ rib) {
  const s = String(rib ?? '').replace(/\D/g, '');
  return s.length === 24 && mod97(s) === 0;
}

/** SWIFT / BIC: 8 or 11 characters. */
export const validSwift = (/** @type {string} */ v) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(String(v ?? '').replace(/\s/g, '').toUpperCase());

/**
 * Normalise and check the bank / contact identifiers of a staff payload (business.js cleanRow), in place.
 * IBAN and SWIFT are stored compact and upper-case; an invalid value is refused with a precise error code.
 * @param {Record<string, any>} out
 */
export function staffBankIds(out) {
  if ('iban' in out) {
    out.iban = compactIban(out.iban);
    if (out.iban && !validIban(out.iban)) fail(422, 'invalid_iban');
  }
  if ('swift' in out) {
    out.swift = String(out.swift || '').replace(/\s/g, '').toUpperCase();
    if (out.swift && !validSwift(out.swift)) fail(422, 'invalid_swift');
  }
  if ('personal_email' in out && out.personal_email && !isEmail(out.personal_email)) fail(422, 'invalid_email', { field: 'personal_email' });
  if ('cin' in out && out.cin) out.cin = String(out.cin).replace(/\s/g, '').toUpperCase();
}
