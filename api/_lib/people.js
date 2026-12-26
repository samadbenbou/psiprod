// @ts-check
/** Names and photos of the colleagues, as in their profile (/admin > My account) and on the team page. */
import { one, query, rows } from './db.js';

/**
 * One photo per person: the one of their profile on the Team page (users.team_id), else the one of their account.
 * SQL for the user `u`; savePhoto and saveTeamPhoto keep both the same.
 */
export const USER_PHOTO = `COALESCE(NULLIF((SELECT p.photo FROM team p WHERE p.id = u.team_id), ''), u.avatar)`;

/** @param {number} userId @returns {Promise<string>} */
export const photoOf = async (userId) => String((await one(`SELECT ${USER_PHOTO} AS photo FROM users u WHERE u.id = $1`, [userId]))?.photo ?? '');

/** Mailboxes of a user: with the same address, or opened together with their admin account (team_chat_links). `u` is the user. */
const BOXES = `(lower(a.email) = lower(u.email) OR EXISTS (SELECT 1 FROM team_chat_links l WHERE l.account_id = a.id AND l.user_id = u.id))`;

/** A photo chosen in "Mon compte", in Mail or in Utilisateurs: also on the Team page and on the mailboxes of that person. @param {number} userId @param {string} photo */
export async function savePhoto(userId, photo) {
  await query(`UPDATE mail_accounts a SET photo = $1 FROM users u WHERE u.id = $2 AND ${BOXES}`, [photo, userId]);
  if (photo === (await photoOf(userId))) return;
  await query('UPDATE users SET avatar = $1 WHERE id = $2', [photo, userId]);
  await query('UPDATE team SET photo = $1 WHERE id = (SELECT team_id FROM users WHERE id = $2)', [photo, userId]);
}

/** A photo changed on the Team page: also in the accounts and mailboxes of that person. @param {number} teamId @param {string} photo */
export async function saveTeamPhoto(teamId, photo) {
  await query('UPDATE users SET avatar = $1 WHERE team_id = $2', [photo, teamId]);
  await query(`UPDATE mail_accounts a SET photo = $1 FROM users u WHERE u.team_id = $2 AND ${BOXES}`, [photo, teamId]);
}

/** @typedef {{ id: number, email: string, name: string, photo: string, active: boolean, admin: boolean }} Colleague */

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
    return { email: key(u.email), name: personal(u.name) || personal(t?.name), photo: u.avatar || t?.photo || '', admin: u.role === 'admin' };
  });
  const members = team.map((t) => ({ email: '', name: personal(t.name), photo: t.photo || '', admin: false }));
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
    // The photo saved for this mailbox, else of the profile, else of the team member with that name.
    const photo = a.photo || found.find((p) => p.photo)?.photo || members.find((m) => m.photo && key(m.name) === key(name))?.photo || '';
    return { id: a.id, email: a.email, name, photo, active: a.is_active, admin: a.role === 'admin' || found.some((p) => p.admin) };
  });
  // Two mailboxes of the same person are told apart by their address.
  return list.map((p) => (list.some((x) => x !== p && x.active && key(x.name) === key(p.name)) ? { ...p, name: `${p.name} (${local(p.email)})` } : p));
}

/** @returns {Promise<Map<number, Colleague>>} by mailbox id */
export async function colleagues() {
  const [accounts, users, team] = await Promise.all([
    rows('SELECT id, email, display_name, role, is_active, photo FROM mail_accounts ORDER BY email'),
    rows(`SELECT u.email, u.name, u.role, ${USER_PHOTO} AS avatar, u.team_id FROM users u ORDER BY u.id`),
    rows('SELECT id, name, photo FROM team ORDER BY sort, id'),
  ]);
  return new Map(matchColleagues(accounts, users, team).map((p) => [p.id, p]));
}

/** Mailboxes of the team that are not those of an administrator: administrators follow their tasks. */
export const staffIds = async () => [...(await colleagues()).values()].filter((p) => !p.admin).map((p) => p.id);
