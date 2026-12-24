// @ts-check
/** Names and photos of the colleagues, as in their profile (/admin > My account) and on the team page. */
import { rows } from './db.js';

/** @typedef {{ id: number, email: string, name: string, photo: string, active: boolean }} Colleague */

const key = (/** @type {unknown} */ s) => String(s ?? '').trim().toLowerCase();
/** Mailboxes often write to clients as "PSIPROD": the name of the agency says nothing about who it is. */
const ofAgency = (/** @type {unknown} */ s) => /^psi\s*prod\b/.test(key(s));
const personal = (/** @type {unknown} */ s) => (key(s) && !ofAgency(s) ? String(s).trim() : '');
const local = (/** @type {string} */ email) => email.split('@')[0];

/**
 * Every mailbox with the name and photo of its owner. In this order: the admin user with the same address, the one or the team member
 * with the same name, then the only one whose first name is the address ("youssef@"). Without any, the name of the mailbox or its address.
 * @param {any[]} accounts @param {any[]} users @param {any[]} team @returns {Colleague[]}
 */
export function matchColleagues(accounts, users, team) {
  const profiles = users.map((u) => {
    const t = team.find((x) => x.id === u.team_id);
    return { email: key(u.email), name: personal(u.name) || personal(t?.name), photo: u.avatar || t?.photo || '' };
  });
  const members = team.map((t) => ({ email: '', name: personal(t.name), photo: t.photo || '' }));
  const list = accounts.map((a) => {
    const said = key(personal(a.display_name));
    const first = key(local(a.email));
    const named = (/** @type {typeof profiles} */ from) => from.filter((p) => said && key(p.name) === said);
    const called = (/** @type {typeof profiles} */ from) => {
      const l = from.filter((p) => key(p.name).split(/\s+/)[0] === first);
      return new Set(l.map((p) => key(p.name))).size === 1 ? l : [];
    };
    const own = profiles.filter((p) => p.email === key(a.email));
    const found = [...own, ...named(profiles), ...named(members), ...(said && said !== first ? [] : [...called(profiles), ...called(members)])];
    const name = found.find((p) => p.name)?.name || personal(a.display_name) || first.charAt(0).toUpperCase() + first.slice(1);
    // The photo of the profile, else of the team member with that name.
    const photo = found.find((p) => p.photo)?.photo || members.find((m) => m.photo && key(m.name) === key(name))?.photo || '';
    return { id: a.id, email: a.email, name, photo, active: a.is_active };
  });
  // Two mailboxes of the same person are told apart by their address.
  return list.map((p) => (list.some((x) => x !== p && x.active && key(x.name) === key(p.name)) ? { ...p, name: `${p.name} (${local(p.email)})` } : p));
}

/** @returns {Promise<Map<number, Colleague>>} by mailbox id */
export async function colleagues() {
  const [accounts, users, team] = await Promise.all([
    rows('SELECT id, email, display_name, is_active FROM mail_accounts ORDER BY email'),
    rows('SELECT email, name, avatar, team_id FROM users ORDER BY id'),
    rows('SELECT id, name, photo FROM team ORDER BY sort, id'),
  ]);
  return new Map(matchColleagues(accounts, users, team).map((p) => [p.id, p]));
}
