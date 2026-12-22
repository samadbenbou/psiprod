// @ts-check
/**
 * Two-step verification of webmail accounts: authenticator-app codes (TOTP) and single-use recovery codes.
 * Same algorithms and encrypted storage as the admin sign-in (security.js), kept in mail_accounts.
 */
import { one, query } from './db.js';
import { base32Encode, hashRecovery, newRecoveryCodes, normCode, recoveryList, seal, totpMatch, unseal } from './security.js';
import { fail } from './http.js';
import crypto from 'node:crypto';

/** @param {number} accountId */
export async function twoFactorStatus(accountId) {
  const a = await one('SELECT totp_enabled, recovery_codes FROM mail_accounts WHERE id = $1', [accountId]);
  return { enabled: !!a?.totp_enabled, recovery_left: recoveryList(a?.recovery_codes).length };
}

/** New secret, inactive until confirmed with a code. @param {{ id: number, email: string }} account */
export async function twoFactorSetup(account) {
  const secret = base32Encode(crypto.randomBytes(20));
  const r = await query('UPDATE mail_accounts SET totp_pending = $1 WHERE id = $2 AND totp_enabled = false', [await seal(secret), account.id]);
  if (r.rowCount !== 1) fail(409, 'two_factor_already_enabled');
  const label = encodeURIComponent(`PSIPROD Mail:${account.email}`);
  return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('PSIPROD Mail')}&algorithm=SHA1&digits=6&period=30` };
}

/** Confirm the pending secret. Returns the recovery codes, shown once. @param {number} accountId @param {string} code */
export async function twoFactorEnable(accountId, code) {
  const a = await one('SELECT totp_pending FROM mail_accounts WHERE id = $1 AND totp_enabled = false', [accountId]);
  const secret = await unseal(a?.totp_pending);
  if (!secret) fail(400, 'two_factor_setup_expired');
  const step = totpMatch(secret, code);
  if (step < 0) fail(422, 'invalid_code');
  const codes = newRecoveryCodes();
  await query('UPDATE mail_accounts SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled = true, totp_last_step = $1, recovery_codes = $2 WHERE id = $3', [
    step,
    JSON.stringify(codes.map(hashRecovery)),
    accountId,
  ]);
  return codes;
}

/** @param {number} accountId */
export async function twoFactorDisable(accountId) {
  await query('UPDATE mail_accounts SET totp_enabled = false, totp_secret = NULL, totp_pending = NULL, totp_last_step = 0, recovery_codes = NULL WHERE id = $1', [accountId]);
}

/** Check an authenticator or recovery code; each one works once. @param {number} accountId @param {string} code */
export async function twoFactorVerify(accountId, code) {
  const a = await one('SELECT totp_secret, totp_last_step, recovery_codes FROM mail_accounts WHERE id = $1 AND totp_enabled = true', [accountId]);
  if (!a) return false;
  const secret = await unseal(a.totp_secret);
  const step = secret ? totpMatch(secret, code, Number(a.totp_last_step) || 0) : -1;
  if (step >= 0) {
    return (await query('UPDATE mail_accounts SET totp_last_step = $1 WHERE id = $2 AND totp_last_step < $1', [step, accountId])).rowCount === 1;
  }
  if (normCode(code).length !== 8) return false;
  const list = recoveryList(a.recovery_codes);
  const i = list.indexOf(hashRecovery(code));
  if (i < 0) return false;
  list.splice(i, 1);
  return (await query('UPDATE mail_accounts SET recovery_codes = $1 WHERE id = $2 AND recovery_codes = $3', [JSON.stringify(list), accountId, a.recovery_codes])).rowCount === 1;
}
