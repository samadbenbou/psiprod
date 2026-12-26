// @ts-check
/**
 * Chat between colleagues (/chat): channels, private channels, direct messages, threads, reactions, files, voice messages.
 * Not the live chat of the website's visitors (chat.js).
 *
 * A person is an admin user ("u5") or a mailbox without one ("m3"). A mailbox belongs to an admin user when both have the
 * same address, or once somebody was signed in to both and they carry the same name: a name alone proves nothing, since
 * it would open the private messages of somebody else.
 *
 *   GET    /api/team-chat                      ?room=<id> the one on the screen: { me, people, rooms, ring }
 *   GET    /api/team-chat/summary              { unread, ring }: the red circle
 *   POST   /api/team-chat/rooms                { name, about, private, people }
 *   PATCH  /api/team-chat/rooms/<id>           { name, about, add, remove }, and for this person alone { muted, pinned, archived, unread }
 *   DELETE /api/team-chat/rooms/<id>           by its author or an administrator
 *   POST   /api/team-chat/direct               { person }
 *   GET    /api/team-chat/rooms/<id>/messages  ?since=<rev> changes, ?before=<id> older ones (&from=<id> all of them down to this one), ?thread=<id> answers
 *   POST   /api/team-chat/rooms/<id>/messages  { body, parent, quote, file: { name, mime, data | key, seconds } }
 *   POST   /api/team-chat/rooms/<id>/read      { id }
 *   POST   /api/team-chat/rooms/<id>/typing
 *   POST   /api/team-chat/rooms/<id>/clear     deletes the conversation for this person alone
 *   POST   /api/team-chat/rooms/<id>/upload    { name, mime, size }: where to send a file too large for a request
 *   GET    /api/team-chat/rooms/<id>/media     pictures, videos, documents and links
 *   GET    /api/team-chat/search               ?q=, ?room=
 *   GET    /api/team-chat/starred              ?room=
 *   PATCH, DELETE /api/team-chat/messages/<id> { body }: own messages only (administrators also delete)
 *   POST   /api/team-chat/messages/<id>/react  { emoji }: adds it, or takes it back
 *   POST   /api/team-chat/messages/<id>/star, /pin   the same. A star is seen by this person alone, a pin by the whole room
 *   POST   /api/team-chat/hide                 { ids }: deleted for this person alone
 *   POST   /api/team-chat/forward              { ids, rooms, people }
 *   GET    /api/team-chat/files/<id>
 *   Calls: team-calls.js. `ring`, in the first two answers, is the call that rings for this person.
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { currentUser } from './auth.js';
import { one, query, rateLimit, rows } from './db.js';
import { fail, header, jsonBody, originOf, queryOf, sendJson, str } from './http.js';
import { USER_PHOTO, colleagues } from './people.js';
import { samePerson } from './one-login.js';
import { pushToTeam } from './push.js';
import { presignUrl, s3Bucket, s3Config, s3EnsureCors, s3Request } from './s3.js';
import { CALL_OF, callsRoute, ringing, startCall } from './team-calls.js';
import { WEBSITE_MAILBOX, currentAccount } from './webmail.js';

/** @typedef {{ key: string, keys: string[], admin: boolean }} Me `keys`: every key this person may have written with */
/** @typedef {{ key: string, keys: string[], name: string, photo: string, email: string, phone: string, title: Record<string, string> }} Person */

const PAGE = 40;
const MAX_TEXT = 6000;
/** Vercel refuses request bodies over 4.5 MB (base64 included), and jsonBody over 4 MB. */
const MAX_FILE = 2_900_000;
/** Larger files go from the browser to the object storage, when one is connected. */
const MAX_STORED = 100 * 1024 * 1024;
const STORE_KEY = /^team-chat\/(\d{1,9})\/[a-f0-9]{40}$/;
/** What the storage may show in a page. It answers from its own domain. */
const STORE_SHOWN = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime', 'audio/mpeg', 'audio/mp4'];
/** Somebody is writing for this long after their last letter. */
const TYPING_MS = 7000;
/** Somebody whose page has asked for news in the last moments. The page asks at least every 30 seconds. */
const ONLINE_MS = 75_000;
/** Messages of a room that is open on the screen of its reader are not announced on their phone. */
const READING_MS = 15_000;
/** Pictures and sounds shown in the page, checked on their first bytes. Everything else is only downloaded. */
const SHOWN = /** @type {Record<string, (b: Buffer) => boolean>} */ ({
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 4).toString('latin1') === '\x89PNG',
  'image/gif': (b) => b.subarray(0, 4).toString('latin1') === 'GIF8',
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  'video/mp4': (b) => b.toString('latin1', 4, 8) === 'ftyp',
  'video/quicktime': (b) => b.toString('latin1', 4, 8) === 'ftyp',
  'video/webm': (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  'audio/webm': (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  'audio/mp4': (b) => b.toString('latin1', 4, 8) === 'ftyp',
  'audio/ogg': (b) => b.toString('latin1', 0, 4) === 'OggS',
});

const low = (/** @type {unknown} */ s) => str(s).trim().toLowerCase();
const clean = (/** @type {unknown} */ v, /** @type {number} */ n) => [...str(v).trim()].slice(0, n).join('');
export const NEXT_REV = "nextval('team_chat_rev')";

/* ============================================================ people */

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {{ shared?: boolean }} [o] `shared`: the mailbox of the agency is accepted too @returns {Promise<Me>} */
export async function whoIs(req, res, { shared = false } = {}) {
  const [user, account] = [await currentUser(req, res), await currentAccount(req, res)];
  if (!user && !account) fail(401, 'unauthorized');
  if (user) {
    const boxes = await rows('SELECT a.id FROM mail_accounts a WHERE lower(a.email) = lower($1) OR a.id IN (SELECT account_id FROM team_chat_links WHERE user_id = $2)', [user.email, user.id]);
    const keys = [`u${user.id}`, ...boxes.map((b) => `m${b.id}`)];
    if (account && !keys.includes(`m${account.id}`) && (await samePerson(/** @type {any} */ (user), account))) keys.push(`m${account.id}`);
    return { key: keys[0], keys, admin: user.role === 'admin' };
  }
  // The mailbox of the agency is opened by several people: it is nobody in particular.
  if (account.email === WEBSITE_MAILBOX && !shared) fail(403, 'shared_mailbox');
  const owner = await one('SELECT u.id, u.role FROM users u WHERE lower(u.email) = lower($1) OR u.id = (SELECT user_id FROM team_chat_links WHERE account_id = $2) ORDER BY u.id LIMIT 1', [account.email, account.id]);
  return owner ? { key: `u${owner.id}`, keys: [`u${owner.id}`, `m${account.id}`], admin: false } : { key: `m${account.id}`, keys: [`m${account.id}`], admin: false };
}

/** Their own words, else what the Team page says. */
const titleOf = (/** @type {any} */ u, /** @type {string} */ lang) => str(u.job_title || u[`role_${lang}`] || u.role_fr || u.role_en);

/** Everybody of the team, once each. @returns {Promise<Person[]>} */
export async function directory() {
  const [users, boxes, links, used] = await Promise.all([
    rows(`SELECT u.id, u.name, u.email, u.phone, u.job_title, t.role_fr, t.role_en, t.role_ar, ${USER_PHOTO} AS photo FROM users u LEFT JOIN team t ON t.id = u.team_id ORDER BY u.name, u.id`),
    colleagues(),
    rows('SELECT account_id, user_id FROM team_chat_links'),
    rows('SELECT person FROM team_chat_seen'),
  ]);
  const active = [...boxes.values()].filter((b) => b.active && b.email !== WEBSITE_MAILBOX);
  /** @type {Person[]} */
  const out = users.map((u) => {
    const own = active.filter((b) => low(b.email) === low(u.email) || links.some((l) => l.account_id === b.id && l.user_id === u.id));
    return { key: `u${u.id}`, keys: [`u${u.id}`, ...own.map((b) => `m${b.id}`)], name: str(u.name) || str(u.email).split('@')[0], photo: str(u.photo) || own.find((b) => b.photo)?.photo || '', email: str(u.email), phone: str(u.phone), title: { fr: titleOf(u, 'fr'), en: titleOf(u, 'en'), ar: titleOf(u, 'ar') } };
  });
  const known = new Set(out.flatMap((p) => p.keys));
  const opened = new Set(used.map((r) => r.person));
  for (const b of active) {
    const key = `m${b.id}`;
    // A mailbox with the name of an admin user is most likely theirs: it is listed only if somebody uses the chat with it.
    if (known.has(key) || (!opened.has(key) && out.some((p) => low(p.name) === low(b.name)))) continue;
    out.push({ key, keys: [key], name: b.name, photo: b.photo, email: b.email, phone: '', title: {} });
  }
  return out;
}

/** Keeps that the person is there, and what they read. Written at most every 10 seconds. @param {Me} me @param {number} room */
async function seen(me, room) {
  const now = Date.now();
  const r = await query(
    `INSERT INTO team_chat_seen AS s (person, at, room_id) VALUES ($1, $2, $3)
     ON CONFLICT (person) DO UPDATE SET at = $2, room_id = $3 WHERE s.at < $2 - 10000 OR s.room_id <> $3 RETURNING (xmax = 0) AS first`,
    [me.key, now, room],
  );
  // Somebody new does not start with everything unread.
  if (r.rows[0]?.first) {
    await query(
      `INSERT INTO team_chat_members (room_id, person, last_read) SELECT r.id, $1, COALESCE((SELECT MAX(id) FROM team_chat_messages m WHERE m.room_id = r.id), 0) FROM team_chat_rooms r WHERE r.kind = 'public'
       ON CONFLICT (room_id, person) DO NOTHING`,
      [me.key],
    );
  }
}

/* ============================================================ rooms */

/** Rooms this person may open: SQL condition on `r`, with their keys as parameter $1. */
export const MINE = `(r.kind = 'public' OR EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)))`;
/** Messages `m` this person has not deleted for themselves, with their keys as parameter $1. */
const KEPT = `NOT EXISTS (SELECT 1 FROM team_chat_marks k WHERE k.message_id = m.id AND k.person = ANY($1) AND k.hidden)
  AND m.id > COALESCE((SELECT MAX(cleared) FROM team_chat_members x WHERE x.room_id = m.room_id AND x.person = ANY($1)), 0)`;
/** What is new for them in the room `r`. Muted rooms keep their count, but not in the red circle. */
const NEW = `m.room_id = r.id AND NOT m.deleted AND NOT (m.person = ANY($1)) AND m.id > COALESCE((SELECT MAX(last_read) FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)), 0)`;
const UNREAD = `GREATEST((SELECT COUNT(*) FROM team_chat_messages m WHERE ${NEW}), (SELECT COUNT(*) FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ($1::text[])[1] AND x.marked))`;

/** @param {Me} me @param {string | undefined} id */
export async function roomOf(me, id) {
  const r = /^\d{1,9}$/.test(id || '') ? await one(`SELECT r.* FROM team_chat_rooms r WHERE r.id = $2 AND ${MINE}`, [me.keys, Number(id)]) : null;
  if (!r) fail(404, 'not_found');
  return r;
}

/** Needs the keys of the reader as $1. A function: team-calls.js and this file read each other. */
const FIELDS = () => `m.id, m.rev, m.room_id, m.person, m.body, m.parent_id, m.at, m.edited, m.deleted, m.forwarded, m.pinned_at, m.file_id, f.name AS file_name, f.mime AS file_mime, f.size AS file_size, f.seconds AS file_seconds,
  EXISTS (SELECT 1 FROM team_chat_marks k WHERE k.message_id = m.id AND k.person = ANY($1) AND k.starred > 0) AS starred,
  (SELECT json_build_object('id', q.id, 'person', q.person, 'body', CASE WHEN q.deleted THEN '' ELSE LEFT(q.body, 300) END, 'deleted', q.deleted, 'file', CASE WHEN qf.id IS NULL THEN NULL ELSE json_build_object('id', qf.id, 'name', qf.name, 'mime', qf.mime) END)
     FROM team_chat_messages q LEFT JOIN team_chat_files qf ON qf.id = q.file_id WHERE q.id = m.quote_id) AS quote,
  (SELECT json_agg(json_build_array(x.emoji, x.person) ORDER BY x.id) FROM team_chat_reactions x WHERE x.message_id = m.id) AS reactions,
  ${CALL_OF} AS call,
  (SELECT json_agg(a.person ORDER BY a.id) FROM team_chat_messages a WHERE a.parent_id = m.id AND NOT a.deleted) AS answers`;
const FROM = 'FROM team_chat_messages m LEFT JOIN team_chat_files f ON f.id = m.file_id';

const messageOut = (/** @type {any} */ m) => ({
  id: m.id,
  rev: Number(m.rev),
  room: m.room_id,
  person: m.person,
  body: m.deleted ? '' : m.body,
  parent: m.parent_id,
  quote: m.deleted ? null : m.quote,
  at: Number(m.at),
  edited: m.edited,
  deleted: m.deleted,
  forwarded: m.forwarded,
  pinned: m.deleted ? 0 : Number(m.pinned_at),
  starred: m.starred && !m.deleted,
  file: m.file_id && !m.deleted ? { id: m.file_id, name: m.file_name, mime: m.file_mime, size: m.file_size, seconds: m.file_seconds } : null,
  call: m.deleted ? null : m.call,
  reactions: m.deleted ? [] : m.reactions || [],
  answers: m.answers || [],
});

/** @param {Me} me */
async function roomList(me) {
  const mine = (/** @type {string} */ what) => `(SELECT ${what} FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1))`;
  const list = await rows(
    `SELECT r.id, r.kind, r.name, r.about, r.created_by, ${UNREAD} AS unread,
        (SELECT COUNT(*) FROM team_chat_messages m WHERE ${NEW}
          AND (m.body LIKE '%<@all>%' OR EXISTS (SELECT 1 FROM unnest($1::text[]) k WHERE POSITION('<@' || k || '>' IN m.body) > 0))) AS mentions,
        COALESCE(${mine('BOOL_OR(muted)')}, false) AS muted, COALESCE(${mine('BOOL_OR(archived)')}, false) AS archived, COALESCE(${mine('MAX(pinned_at)')}, 0) AS pinned, COALESCE(${mine('MAX(cleared)')}, 0) AS cleared,
        (SELECT json_agg(x.person) FROM team_chat_members x WHERE x.room_id = r.id) AS members,
        l.id AS last_id, l.person AS last_person, l.body AS last_body, l.at AS last_at, l.deleted AS last_deleted, f.mime AS last_mime, f.name AS last_file, l.call AS last_call
       FROM team_chat_rooms r
       LEFT JOIN LATERAL (SELECT m.*, ${CALL_OF} AS call FROM team_chat_messages m WHERE m.room_id = r.id AND ${KEPT} ORDER BY m.id DESC LIMIT 1) l ON true
       LEFT JOIN team_chat_files f ON f.id = l.file_id
      WHERE ${MINE} ORDER BY COALESCE(l.at, r.at) DESC`,
    [me.keys],
  );
  return list.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    about: r.about,
    mine: me.admin || me.keys.includes(r.created_by),
    unread: Number(r.unread),
    mentions: Number(r.mentions),
    muted: r.muted,
    archived: r.archived,
    pinned: Number(r.pinned),
    // Deleted by this person, and nobody has written since.
    gone: r.kind === 'direct' && r.cleared > 0 && !r.last_id,
    members: r.kind === 'public' ? [] : r.members || [],
    last: r.last_id ? { id: r.last_id, person: r.last_person, body: r.last_body, at: Number(r.last_at), mime: r.last_mime || '', file: r.last_file || '', call: r.last_deleted ? null : r.last_call, deleted: r.last_deleted } : null,
  }));
}

/** Keys of real people among the input. @param {unknown} input @param {Person[]} people */
const chosen = (input, people) => [...new Set((Array.isArray(input) ? input : []).map(str))].filter((k) => people.some((p) => p.key === k)).slice(0, 200);

/** @param {number} room @param {string[]} keys */
const addMembers = (room, keys) =>
  query('INSERT INTO team_chat_members (room_id, person, last_read) SELECT $1, k, COALESCE((SELECT MAX(id) FROM team_chat_messages WHERE room_id = $1), 0) FROM unnest($2::text[]) k ON CONFLICT (room_id, person) DO NOTHING', [room, keys]);

/** Conversation of two people, made when they have none. @param {Me} me @param {Person} other @returns {Promise<{ id: number, made: boolean }>} */
async function directRoom(me, other) {
  const known = await one(
    `SELECT r.id FROM team_chat_rooms r WHERE r.kind = 'direct' AND EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)) AND EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($2)) ORDER BY r.id LIMIT 1`,
    [me.keys, other.keys],
  );
  if (known) return { id: known.id, made: false };
  // Both may write to each other at the same moment: the pair is unique.
  const pair = [me.key, other.key].sort().join(':');
  const made = await one(`INSERT INTO team_chat_rooms (kind, pair, created_by, at) VALUES ('direct', $1, $2, $3) ON CONFLICT (pair) DO UPDATE SET pair = EXCLUDED.pair RETURNING id`, [pair, me.key, Date.now()]);
  await addMembers(made.id, [me.key, other.key]);
  return { id: made.id, made: true };
}

/** Changes what this person alone sees of a room, under each of their keys. @param {Me} me @param {number} room @param {Record<string, unknown>} values Columns of team_chat_members, never from outside. */
async function setMine(me, room, values) {
  await addMembers(room, [me.key]);
  const cols = Object.keys(values);
  await query(`UPDATE team_chat_members SET ${cols.map((c, i) => `${c} = $${i + 3}`).join(', ')} WHERE room_id = $1 AND person = ANY($2)`, [room, me.keys, ...Object.values(values)]);
}

/* ============================================================ files */

const storage = () => {
  const cfg = s3Config();
  if (!cfg) fail(413, 'file_too_large');
  return cfg;
};

/** Files that no message has any more: a forwarded one stays until its last copy is deleted. @param {number[]} ids */
async function dropFiles(ids) {
  if (!ids.length) return;
  const gone = await query('DELETE FROM team_chat_files f WHERE f.id = ANY($1) AND NOT EXISTS (SELECT 1 FROM team_chat_messages m WHERE m.file_id = f.id) RETURNING f.store', [ids]);
  const cfg = s3Config();
  const keys = gone.rows.map((f) => f.store).filter(Boolean);
  if (!cfg || !keys.length) return;
  const bucket = await s3Bucket(cfg);
  await Promise.all(keys.map((key) => s3Request(cfg, { method: 'DELETE', bucket, key }).catch((e) => console.error('PSIPROD team chat file not deleted:', e?.message))));
}

/** A file already sent to the storage, as the storage describes it. @param {any} input @param {number} room */
async function readStored(input, room) {
  const key = str(input.key);
  if (STORE_KEY.exec(key)?.[1] !== String(room)) fail(422, 'validation', { field: 'key' });
  const cfg = storage();
  const r = await s3Request(cfg, { method: 'HEAD', bucket: await s3Bucket(cfg), key });
  const size = Number(r.headers.get('content-length')) || 0;
  if (!r.ok || !size) fail(422, 'upload_failed');
  if (size > MAX_STORED) fail(413, 'file_too_large');
  const mime = low(r.headers.get('content-type')).split(';')[0];
  return { name: fileName(input.name), mime: STORE_SHOWN.includes(mime) ? mime : 'application/octet-stream', data: Buffer.alloc(0), size, seconds: 0, store: key };
}

/* ============================================================ messages */

const fileName = (/** @type {unknown} */ s) => clean(str(s).replace(/[\\/\r\n\t]/g, ' '), 150) || 'file';

/** @param {any} input */
function readFile(input) {
  const b64 = str(input?.data);
  const mime = low(input?.mime).split(';')[0];
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail(422, 'validation', { field: 'data' });
  const data = Buffer.from(b64, 'base64');
  if (data.length > MAX_FILE) fail(413, 'file_too_large');
  const shown = Object.hasOwn(SHOWN, mime) && data.length > 16 && SHOWN[mime](data);
  const seconds = shown && mime.startsWith('audio/') ? Math.min(180, Math.max(1, Math.round(Number(input.seconds)) || 1)) : 0;
  return { name: fileName(input.name), mime: shown ? mime : 'application/octet-stream', data, size: data.length, seconds, store: '' };
}

const WORDS = {
  video: { fr: '🎥 Vidéo', en: '🎥 Video', ar: '🎥 فيديو' },
  photo: { fr: '📷 Photo', en: '📷 Photo', ar: '📷 صورة' },
  voice: { fr: '🎤 Message vocal', en: '🎤 Voice message', ar: '🎤 رسالة صوتية' },
  main: { fr: 'Général', en: 'General', ar: 'عام' },
  all: { fr: 'équipe', en: 'team', ar: 'الفريق' },
};

/** Announces a message on the phones of the others. @param {Me} me @param {any} room @param {any} message @param {{ name: string, mime: string } | null} file */
async function announce(me, room, message, file) {
  const people = await directory();
  const author = people.find((p) => p.keys.includes(me.key));
  const state = await rows('SELECT person, muted FROM team_chat_members WHERE room_id = $1', [room.id]);
  const reading = await rows('SELECT person FROM team_chat_seen WHERE room_id = $1 AND at > $2', [room.id, Date.now() - READING_MS]);
  const named = (/** @type {Person} */ p) => message.body.includes('<@all>') || p.keys.some((k) => message.body.includes(`<@${k}>`));
  const to = people.filter((p) => {
    if (p.keys.some((k) => me.keys.includes(k)) || reading.some((r) => p.keys.includes(r.person))) return false;
    const mine = state.filter((s) => p.keys.includes(s.person));
    if (room.kind !== 'public' && !mine.length) return false;
    return named(p) || !mine.some((s) => s.muted);
  });
  if (!to.length) return;
  const keys = to.flatMap((p) => p.keys);
  const ids = (/** @type {string} */ kind) => keys.filter((k) => k[0] === kind).map((k) => Number(k.slice(1)));
  await pushToTeam({ users: ids('u'), accounts: ids('m'), not: me.keys }, (lang) => {
    const text = message.body.replace(/<@(\w+)>/g, (/** @type {string} */ _, /** @type {string} */ k) => `@${k === 'all' ? WORDS.all[lang] : people.find((p) => p.keys.includes(k))?.name ?? ''}`);
    const what = text || (file?.mime.startsWith('image/') ? WORDS.photo[lang] : file?.mime.startsWith('video/') ? WORDS.video[lang] : file?.mime.startsWith('audio/') ? WORDS.voice[lang] : `📎 ${file?.name ?? ''}`);
    return { title: room.kind === 'direct' ? author?.name || 'PSIPROD' : `${author?.name || 'PSIPROD'} · #${room.main ? WORDS.main[lang] : room.name}`, body: what, url: `/chat/${room.id}${message.parent_id ? `?thread=${message.parent_id}` : ''}`, tag: `team-${message.id}`, channel: 'chat' };
  });
}

/** @param {Me} me @param {string | undefined} id */
async function messageOf(me, id) {
  const m = /^\d{1,9}$/.test(id || '') ? await one(`SELECT m.* FROM team_chat_messages m JOIN team_chat_rooms r ON r.id = m.room_id WHERE m.id = $2 AND NOT m.deleted AND ${MINE} AND ${KEPT}`, [me.keys, Number(id)]) : null;
  if (!m) fail(404, 'not_found');
  return m;
}
const again = async (/** @type {Me} */ me, /** @type {number} */ id) => messageOut(await one(`SELECT ${FIELDS()} ${FROM} WHERE m.id = $2`, [me.keys, id]));
/** Numbers of messages sent by the page. @param {unknown} input @param {number} max */
const idsOf = (input, max) => [...new Set((Array.isArray(input) ? input : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, max);

/** @param {Me} me @param {any} room @param {{ body: string, parent?: number | null, quote?: number | null, file?: { id: number, name: string, mime: string } | null, forwarded?: boolean, quiet?: boolean }} m */
export async function write(me, room, m) {
  const made = await one(
    `INSERT INTO team_chat_messages (room_id, person, body, parent_id, quote_id, file_id, forwarded, at, rev) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${NEXT_REV}) RETURNING *`,
    [room.id, me.key, m.body, m.parent ?? null, m.quote ?? null, m.file?.id ?? null, !!m.forwarded, Date.now()],
  );
  // The count of answers of the first message changes too.
  if (m.parent) await query(`UPDATE team_chat_messages SET rev = ${NEXT_REV} WHERE id = $1`, [m.parent]);
  await query(`INSERT INTO team_chat_members (room_id, person, last_read) VALUES ($1, $2, $3) ON CONFLICT (room_id, person) DO UPDATE SET last_read = GREATEST(team_chat_members.last_read, EXCLUDED.last_read)`, [room.id, me.key, made.id]);
  // An archived conversation comes back with a new message, unless it is muted.
  await query('UPDATE team_chat_members SET archived = false WHERE room_id = $1 AND archived AND NOT muted', [room.id]);
  await query('UPDATE team_chat_seen SET typing = 0 WHERE person = $1', [me.key]);
  if (!m.quiet) waitUntil(announce(me, room, made, m.file ?? null).catch((e) => console.error('PSIPROD team chat push failed:', e?.message)));
  return made;
}

/* ============================================================ routes */

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {string[]} seg @param {string} method
 */
export async function teamChatRoute(req, res, seg, method) {
  if (method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const me = await whoIs(req, res);
  const [, what, id, sub] = seg;

  if (method === 'GET' && !what) {
    const open = str(queryOf(req).room);
    await seen(me, /^\d{1,9}$/.test(open) ? Number(open) : 0);
    const [people, list, state, ring] = await Promise.all([directory(), roomList(me), rows('SELECT person, at FROM team_chat_seen'), ringing(me)]);
    const now = Date.now();
    const at = (/** @type {Person} */ p) => Math.max(0, ...state.filter((s) => p.keys.includes(s.person)).map((s) => Number(s.at)));
    return sendJson(res, 200, { me: me.key, admin: me.admin, people: people.map((p) => ({ ...p, seen: at(p), online: now - at(p) < ONLINE_MS })), rooms: list, ring });
  }
  if (method === 'GET' && what === 'summary') {
    // Asked by the other pages: the person is there, with no room open.
    await seen(me, 0);
    const r = await one(
      `SELECT COALESCE(SUM(${UNREAD}), 0) AS unread FROM team_chat_rooms r WHERE ${MINE} AND NOT EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1) AND x.muted)`,
      [me.keys],
    );
    return sendJson(res, 200, { unread: Number(r.unread), ring: await ringing(me) });
  }

  if (what === 'files' && method === 'GET') {
    const f = /^\d{1,9}$/.test(id || '')
      ? await one(`SELECT f.name, f.mime, f.data, f.store FROM team_chat_files f JOIN team_chat_messages m ON m.file_id = f.id JOIN team_chat_rooms r ON r.id = m.room_id WHERE f.id = $2 AND NOT m.deleted AND ${MINE} LIMIT 1`, [me.keys, Number(id)])
      : null;
    if (!f) fail(404, 'not_found');
    const download = !!queryOf(req).download;
    const disposition = (/** @type {string} */ how) => `${how}; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`;
    if (f.store) {
      const cfg = storage();
      const shown = STORE_SHOWN.includes(f.mime) && !download;
      res.statusCode = 302;
      res.setHeader('Location', presignUrl(cfg, { method: 'GET', bucket: await s3Bucket(cfg), key: f.store, expires: 3600, query: { 'response-content-disposition': disposition(shown ? 'inline' : 'attachment'), 'response-content-type': f.mime } }));
      // Less than the address lives.
      res.setHeader('Cache-Control', 'private, max-age=1800');
      return void res.end();
    }
    const inline = Object.hasOwn(SHOWN, f.mime) && !download;
    // Players ask for a video in parts: Safari shows none without them.
    const part = /^bytes=(\d+)-(\d*)$/.exec(header(req, 'range'));
    if (part && Number(part[1]) < f.data.length) {
      const to = Math.min(f.data.length - 1, part[2] ? Number(part[2]) : f.data.length - 1);
      res.setHeader('Content-Range', `bytes ${part[1]}-${to}/${f.data.length}`);
      f.data = f.data.subarray(Number(part[1]), to + 1);
      res.statusCode = 206;
    } else res.statusCode = 200;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Length', String(f.data.length));
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', disposition(inline ? 'inline' : 'attachment'));
    return void res.end(f.data);
  }

  if (method === 'GET' && (what === 'search' || what === 'starred')) {
    const q = queryOf(req);
    const room = str(q.room) ? (await roomOf(me, str(q.room))).id : 0;
    const words = clean(q.q, 100);
    if (what === 'search' && words.length < 2) return sendJson(res, 200, { items: [] });
    const like = `%${words.replace(/[\\%_]/g, '\\$&')}%`;
    const list = await rows(
      `SELECT ${FIELDS()} ${FROM} JOIN team_chat_rooms r ON r.id = m.room_id WHERE NOT m.deleted AND ($2 = 0 OR m.room_id = $2) AND ${MINE} AND ${KEPT}
        AND ${what === 'search' ? '(m.body ILIKE $3 OR (f.name ILIKE $3 AND f.seconds = 0))' : `$3 <> '' AND EXISTS (SELECT 1 FROM team_chat_marks k WHERE k.message_id = m.id AND k.person = ANY($1) AND k.starred > 0)`} ORDER BY m.id DESC LIMIT ${what === 'search' ? 80 : 300}`,
      [me.keys, room, like],
    );
    return sendJson(res, 200, { items: list.map(messageOut) });
  }

  const input = method === 'GET' ? {} : await jsonBody(req);

  if (what === 'calls') return callsRoute(res, me, id, sub, method, input);

  if (what === 'hide' && method === 'POST') {
    await query(
      `INSERT INTO team_chat_marks (message_id, person, hidden) SELECT m.id, $2, true FROM team_chat_messages m JOIN team_chat_rooms r ON r.id = m.room_id WHERE m.id = ANY($3) AND ${MINE}
       ON CONFLICT (message_id, person) DO UPDATE SET hidden = true, starred = 0`,
      [me.keys, me.key, idsOf(input.ids, 200)],
    );
    return sendJson(res, 200, { ok: true });
  }

  if (what === 'forward' && method === 'POST') {
    if (!(await rateLimit('team_chat_forward', me.key, 20, 60))) fail(429, 'too_many_requests');
    const list = await rows(
      `SELECT m.body, m.person, m.forwarded, f.id AS file_id, f.name AS file_name, f.mime AS file_mime FROM team_chat_messages m JOIN team_chat_rooms r ON r.id = m.room_id LEFT JOIN team_chat_files f ON f.id = m.file_id WHERE m.id = ANY($2) AND NOT m.deleted AND (m.body <> '' OR m.file_id IS NOT NULL) AND ${MINE} AND ${KEPT} ORDER BY m.id`,
      [me.keys, idsOf(input.ids, 30)],
    );
    const people = await directory();
    /** @type {Map<number, any>} */
    const to = new Map();
    for (const n of idsOf(input.rooms, 10)) to.set(n, await roomOf(me, String(n)));
    for (const key of chosen(input.people, people).slice(0, 10)) {
      const other = /** @type {Person} */ (people.find((p) => p.key === key));
      if (other.keys.some((k) => me.keys.includes(k))) continue;
      const { id: n } = await directRoom(me, other);
      to.set(n, await roomOf(me, String(n)));
    }
    if (!list.length || !to.size) fail(422, 'validation', { field: 'rooms' });
    for (const room of to.values())
      for (const [i, m] of list.entries()) {
        // Nobody is called by a message that was written somewhere else.
        const body = m.body.replace(/<@(\w+)>/g, (/** @type {string} */ _, /** @type {string} */ k) => `@${k === 'all' ? WORDS.all.fr : people.find((p) => p.keys.includes(k))?.name ?? ''}`);
        const file = m.file_id ? { id: m.file_id, name: m.file_name, mime: m.file_mime } : null;
        // One notification for all of them.
        await write(me, room, { body, file, forwarded: !me.keys.includes(m.person) || m.forwarded, quiet: i < list.length - 1 });
      }
    return sendJson(res, 201, { rooms: [...to.keys()] });
  }

  if (what === 'direct' && method === 'POST') {
    const other = (await directory()).find((p) => p.key === str(input.person));
    if (!other || other.keys.some((k) => me.keys.includes(k))) fail(422, 'validation', { field: 'person' });
    const { id: found, made } = await directRoom(me, other);
    return sendJson(res, made ? 201 : 200, { id: found });
  }

  if (what === 'rooms' && !id && method === 'POST') {
    const name = clean(input.name, 60).replace(/^#+\s*/, '');
    if (!name) fail(422, 'validation', { field: 'name' });
    if (await one(`SELECT 1 AS ok FROM team_chat_rooms WHERE kind = 'public' AND lower(name) = lower($1)`, [name])) fail(409, 'name_taken');
    const kind = input.private ? 'private' : 'public';
    const made = await one('INSERT INTO team_chat_rooms (kind, name, about, created_by, at) VALUES ($1, $2, $3, $4, $5) RETURNING id', [kind, name, clean(input.about, 200), me.key, Date.now()]);
    await addMembers(made.id, [me.key, ...(kind === 'private' ? chosen(input.people, await directory()) : [])]);
    return sendJson(res, 201, { id: made.id });
  }

  if (what === 'rooms') {
    const room = await roomOf(me, id);
    const owner = me.admin || me.keys.includes(room.created_by);

    if (!sub && method === 'PATCH') {
      /** @type {Record<string, unknown>} */
      const mine = {};
      if (typeof input.muted === 'boolean') mine.muted = input.muted;
      if (typeof input.pinned === 'boolean') mine.pinned_at = input.pinned ? Date.now() : 0;
      if (typeof input.archived === 'boolean') Object.assign(mine, { archived: input.archived, ...(input.archived ? { pinned_at: 0 } : {}) });
      if (input.unread === true) mine.marked = true;
      if (Object.keys(mine).length) await setMine(me, room.id, mine);
      if (room.kind !== 'direct' && (input.name !== undefined || input.about !== undefined)) {
        if (!owner) fail(403, 'forbidden');
        await query('UPDATE team_chat_rooms SET name = $2, about = $3 WHERE id = $1', [room.id, room.main ? room.name : clean(input.name ?? room.name, 60) || room.name, clean(input.about ?? room.about, 200)]);
      }
      if (room.kind === 'private') {
        if (input.add) await addMembers(room.id, chosen(input.add, await directory()));
        // Anybody may leave; only the author and administrators take somebody else out.
        const out = str(input.remove);
        if (out) {
          const person = (await directory()).find((p) => p.key === out);
          const self = me.keys.includes(out);
          if (!owner && !self) fail(403, 'forbidden');
          await query('DELETE FROM team_chat_members WHERE room_id = $1 AND person = ANY($2)', [room.id, self ? me.keys : person?.keys ?? [out]]);
        }
      }
      return sendJson(res, 200, { ok: true });
    }
    if (!sub && method === 'DELETE') {
      if (!owner || room.main || room.kind === 'direct') fail(403, 'forbidden');
      const files = await rows('SELECT DISTINCT file_id AS id FROM team_chat_messages WHERE room_id = $1 AND file_id IS NOT NULL', [room.id]);
      await query('DELETE FROM team_chat_rooms WHERE id = $1', [room.id]);
      await dropFiles(files.map((f) => f.id));
      return sendJson(res, 200, { ok: true });
    }
    if (sub === 'call' && method === 'POST') return startCall(res, me, room, input);
    if (sub === 'typing' && method === 'POST') {
      const now = Date.now();
      await query('INSERT INTO team_chat_seen (person, at, room_id, typing) VALUES ($1, $2, $3, $2) ON CONFLICT (person) DO UPDATE SET at = $2, room_id = $3, typing = $2', [me.key, now, room.id]);
      return sendJson(res, 200, { ok: true });
    }
    if (sub === 'clear' && method === 'POST') {
      const last = await one('SELECT COALESCE(MAX(id), 0) AS id FROM team_chat_messages WHERE room_id = $1', [room.id]);
      await setMine(me, room.id, { cleared: last.id, last_read: last.id, marked: false, ...(room.kind === 'direct' ? { archived: false, pinned_at: 0 } : {}) });
      return sendJson(res, 200, { ok: true });
    }
    if (sub === 'upload' && method === 'POST') {
      const size = Number(input.size) || 0;
      if (size <= 0 || size > MAX_STORED) fail(413, 'file_too_large');
      if (!(await rateLimit('team_chat_upload', me.key, 60, 3600))) fail(429, 'too_many_requests');
      const cfg = storage();
      const mime = low(input.mime).split(';')[0];
      const contentType = STORE_SHOWN.includes(mime) ? mime : 'application/octet-stream';
      const key = `team-chat/${room.id}/${crypto.randomBytes(20).toString('hex')}`;
      const bucket = await s3Bucket(cfg);
      await s3EnsureCors(cfg, bucket, [originOf(req), 'https://www.psiprod.com', 'https://psiprod.com']);
      return sendJson(res, 200, { key, url: presignUrl(cfg, { method: 'PUT', bucket, key, contentType, expires: 900 }), headers: { 'Content-Type': contentType } });
    }
    if (sub === 'media' && method === 'GET') {
      const list = await rows(`SELECT ${FIELDS()} ${FROM} WHERE m.room_id = $2 AND NOT m.deleted AND ${KEPT} AND ((m.file_id IS NOT NULL AND f.seconds = 0) OR m.body ~ 'https?://') ORDER BY m.id DESC LIMIT 600`, [me.keys, room.id]);
      return sendJson(res, 200, { items: list.map(messageOut) });
    }
    if (sub === 'read' && method === 'POST') {
      await query('UPDATE team_chat_members SET marked = false WHERE room_id = $1 AND person = ANY($2) AND marked', [room.id, me.keys]);
      await query(
        `INSERT INTO team_chat_members (room_id, person, last_read) VALUES ($1, $2, LEAST($3::int, COALESCE((SELECT MAX(id) FROM team_chat_messages WHERE room_id = $1), 0)))
         ON CONFLICT (room_id, person) DO UPDATE SET last_read = GREATEST(team_chat_members.last_read, EXCLUDED.last_read)`,
        [room.id, me.key, Math.max(0, Math.min(2_000_000_000, Math.trunc(Number(input.id)) || 0))],
      );
      return sendJson(res, 200, { ok: true });
    }
    if (sub === 'messages' && method === 'GET') {
      const q = queryOf(req);
      const n = (/** @type {unknown} */ v) => (/^\d{1,15}$/.test(str(v)) ? Number(v) : 0);
      const thread = n(q.thread);
      const before = n(q.before);
      await seen(me, room.id);
      // A call that has just ended here: its line changes.
      if (str(q.since)) await ringing(me);
      const reads = (await rows('SELECT person, last_read FROM team_chat_members WHERE room_id = $1', [room.id])).map((r) => [r.person, r.last_read]);
      const typing = (await rows('SELECT person FROM team_chat_seen WHERE room_id = $1 AND typing > $2 AND NOT (person = ANY($3))', [room.id, Date.now() - TYPING_MS, me.keys])).map((r) => r.person);
      if (str(q.since)) {
        // Changes of the whole room, its threads included. Numbers may be written out of order: the page asks again for the last ones.
        const list = await rows(`SELECT ${FIELDS()} ${FROM} WHERE m.room_id = $2 AND m.rev > $3 AND ${KEPT} ORDER BY m.rev LIMIT 300`, [me.keys, room.id, n(q.since)]);
        return sendJson(res, 200, { items: list.map(messageOut), reads, typing });
      }
      if (thread) {
        const list = await rows(`SELECT ${FIELDS()} ${FROM} WHERE m.room_id = $2 AND (m.id = $3 OR m.parent_id = $3) AND ${KEPT} ORDER BY m.id LIMIT 500`, [me.keys, room.id, thread]);
        return sendJson(res, 200, { items: list.map(messageOut), reads });
      }
      const older = `m.room_id = $2 AND m.parent_id IS NULL AND ($3 = 0 OR m.id < $3) AND ${KEPT}`;
      // To an old message that somebody wants to see: everything down to it, and a little before.
      const from = n(q.from);
      const many = from ? Math.min(3000, PAGE + Number((await one(`SELECT COUNT(*) AS n FROM team_chat_messages m WHERE ${older} AND m.id >= $4`, [me.keys, room.id, before, from])).n)) : PAGE;
      const list = await rows(`SELECT ${FIELDS()} ${FROM} WHERE ${older} ORDER BY m.id DESC LIMIT ${many + 1}`, [me.keys, room.id, before]);
      const rev = await one('SELECT COALESCE(MAX(rev), 0) AS rev, COALESCE(MAX(id), 0) AS last FROM team_chat_messages WHERE room_id = $1', [room.id]);
      const pins = before ? [] : await rows(`SELECT ${FIELDS()} ${FROM} WHERE m.room_id = $2 AND m.pinned_at > 0 AND NOT m.deleted AND ${KEPT} ORDER BY m.id`, [me.keys, room.id]);
      return sendJson(res, 200, { items: list.slice(0, many).reverse().map(messageOut), more: list.length > many, rev: Number(rev.rev), last: rev.last, reads, typing, pins: pins.map(messageOut) });
    }
    if (sub === 'messages' && method === 'POST') {
      if (!(await rateLimit('team_chat', me.key, 60, 60))) fail(429, 'too_many_requests');
      const file = input.file ? (input.file.key ? await readStored(input.file, room.id) : readFile(input.file)) : null;
      const body = clean(input.body, MAX_TEXT);
      if (!body && !file) fail(422, 'validation', { field: 'body' });
      const number = (/** @type {unknown} */ v) => Math.trunc(Number(v)) || 0;
      const parent = input.parent ? await one('SELECT id FROM team_chat_messages WHERE id = $1 AND room_id = $2 AND parent_id IS NULL AND NOT deleted', [number(input.parent), room.id]) : null;
      if (input.parent && !parent) fail(404, 'not_found');
      // An answer to a message deleted a moment ago is still sent, without it.
      const quote = input.quote ? await one(`SELECT m.id FROM team_chat_messages m WHERE m.id = $2 AND m.room_id = $3 AND NOT m.deleted AND ${KEPT}`, [me.keys, number(input.quote), room.id]) : null;
      const f = file && (await one('INSERT INTO team_chat_files (name, mime, size, seconds, data, store) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, name, mime', [file.name, file.mime, file.size, file.seconds, file.data, file.store]));
      const made = await write(me, room, { body, parent: parent?.id, quote: quote?.id, file: f });
      return sendJson(res, 201, { item: await again(me, made.id) });
    }
  }

  if (what === 'messages') {
    const m = await messageOf(me, id);
    const own = me.keys.includes(m.person);
    if (sub === 'react' && method === 'POST') {
      const emoji = str(input.emoji);
      if (!/^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]{0,10}$/u.test(emoji)) fail(422, 'validation', { field: 'emoji' });
      const had = await query('DELETE FROM team_chat_reactions WHERE message_id = $1 AND person = ANY($2) AND emoji = $3', [m.id, me.keys, emoji]);
      if (!had.rowCount) await query('INSERT INTO team_chat_reactions (message_id, person, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [m.id, me.key, emoji]);
      await query(`UPDATE team_chat_messages SET rev = ${NEXT_REV} WHERE id = $1`, [m.id]);
      return sendJson(res, 200, { item: await again(me, m.id) });
    }
    if (sub === 'star' && method === 'POST') {
      const had = await query('UPDATE team_chat_marks SET starred = 0 WHERE message_id = $1 AND person = ANY($2) AND starred > 0', [m.id, me.keys]);
      if (!had.rowCount) await query('INSERT INTO team_chat_marks (message_id, person, starred) VALUES ($1, $2, $3) ON CONFLICT (message_id, person) DO UPDATE SET starred = EXCLUDED.starred', [m.id, me.key, Date.now()]);
      return sendJson(res, 200, { item: await again(me, m.id) });
    }
    if (sub === 'pin' && method === 'POST') {
      if (m.parent_id) fail(422, 'validation', { field: 'id' });
      await query(`UPDATE team_chat_messages SET pinned_at = $2, rev = ${NEXT_REV} WHERE id = $1`, [m.id, Number(m.pinned_at) ? 0 : Date.now()]);
      return sendJson(res, 200, { item: await again(me, m.id) });
    }
    if (!sub && method === 'PATCH') {
      if (!own) fail(403, 'forbidden');
      const body = clean(input.body, MAX_TEXT);
      if (!body && !m.file_id) fail(422, 'validation', { field: 'body' });
      await query(`UPDATE team_chat_messages SET body = $2, edited = true, rev = ${NEXT_REV} WHERE id = $1`, [m.id, body]);
      return sendJson(res, 200, { item: await again(me, m.id) });
    }
    if (!sub && method === 'DELETE') {
      if (!own && !me.admin) fail(403, 'forbidden');
      await query(`UPDATE team_chat_messages SET body = '', deleted = true, file_id = NULL, pinned_at = 0, rev = ${NEXT_REV} WHERE id = $1`, [m.id]);
      if (m.file_id) await dropFiles([m.file_id]);
      if (m.parent_id) await query(`UPDATE team_chat_messages SET rev = ${NEXT_REV} WHERE id = $1`, [m.parent_id]);
      return sendJson(res, 200, { item: await again(me, m.id) });
    }
  }
  fail(404, 'not_found');
}
