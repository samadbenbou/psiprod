// @ts-check
/**
 * Chat between colleagues (/chat): channels, private channels, direct messages, threads, reactions, files, voice messages.
 * Not the live chat of the website's visitors (chat.js).
 *
 * A person is an admin user ("u5") or a mailbox without one ("m3"). A mailbox belongs to an admin user when both have the
 * same address, or once somebody was signed in to both and they carry the same name: a name alone proves nothing, since
 * it would open the private messages of somebody else.
 *
 *   GET    /api/team-chat                      ?room=<id> the one on the screen: { me, people, rooms }
 *   GET    /api/team-chat/summary              { unread }: the red circle
 *   POST   /api/team-chat/rooms                { name, about, private, people }
 *   PATCH  /api/team-chat/rooms/<id>           { name, about, add, remove, muted }
 *   DELETE /api/team-chat/rooms/<id>           by its author or an administrator
 *   POST   /api/team-chat/direct               { person }
 *   GET    /api/team-chat/rooms/<id>/messages  ?since=<rev> changes, ?before=<id> older ones, ?thread=<id> answers
 *   POST   /api/team-chat/rooms/<id>/messages  { body, parent, file: { name, mime, data, seconds } }
 *   POST   /api/team-chat/rooms/<id>/read      { id }
 *   PATCH, DELETE /api/team-chat/messages/<id> { body }: own messages only (administrators also delete)
 *   POST   /api/team-chat/messages/<id>/react  { emoji }: adds it, or takes it back
 *   GET    /api/team-chat/files/<id>
 */
import { waitUntil } from '@vercel/functions';
import { currentUser } from './auth.js';
import { one, query, rateLimit, rows } from './db.js';
import { fail, header, jsonBody, queryOf, sendJson, str } from './http.js';
import { USER_PHOTO, colleagues } from './people.js';
import { pushToTeam } from './push.js';
import { WEBSITE_MAILBOX, currentAccount } from './webmail.js';

/** @typedef {{ key: string, keys: string[], admin: boolean }} Me `keys`: every key this person may have written with */
/** @typedef {{ key: string, keys: string[], name: string, photo: string, email: string }} Person */

const PAGE = 40;
const MAX_TEXT = 6000;
/** Vercel refuses request bodies over 4.5 MB (base64 included), and jsonBody over 4 MB. */
const MAX_FILE = 2_900_000;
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
  'audio/webm': (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  'audio/mp4': (b) => b.toString('latin1', 4, 8) === 'ftyp',
  'audio/ogg': (b) => b.toString('latin1', 0, 4) === 'OggS',
});

const low = (/** @type {unknown} */ s) => str(s).trim().toLowerCase();
const clean = (/** @type {unknown} */ v, /** @type {number} */ n) => [...str(v).trim()].slice(0, n).join('');
const NEXT_REV = "nextval('team_chat_rev')";

/* ============================================================ people */

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @returns {Promise<Me>} */
async function whoIs(req, res) {
  const [user, account] = [await currentUser(req, res), await currentAccount(req, res)];
  if (!user && !account) fail(401, 'unauthorized');
  if (user) {
    const boxes = await rows('SELECT a.id FROM mail_accounts a WHERE lower(a.email) = lower($1) OR a.id IN (SELECT account_id FROM team_chat_links WHERE user_id = $2)', [user.email, user.id]);
    const keys = [`u${user.id}`, ...boxes.map((b) => `m${b.id}`)];
    if (account && account.email !== WEBSITE_MAILBOX && !keys.includes(`m${account.id}`) && low((await colleagues()).get(account.id)?.name) === low(user.name)) {
      await query('INSERT INTO team_chat_links (account_id, user_id) VALUES ($1, $2) ON CONFLICT (account_id) DO NOTHING', [account.id, user.id]);
      if (await one('SELECT 1 AS ok FROM team_chat_links WHERE account_id = $1 AND user_id = $2', [account.id, user.id])) keys.push(`m${account.id}`);
    }
    return { key: keys[0], keys, admin: user.role === 'admin' };
  }
  // The mailbox of the agency is opened by several people: it is nobody in particular.
  if (account.email === WEBSITE_MAILBOX) fail(403, 'shared_mailbox');
  const owner = await one('SELECT u.id, u.role FROM users u WHERE lower(u.email) = lower($1) OR u.id = (SELECT user_id FROM team_chat_links WHERE account_id = $2) ORDER BY u.id LIMIT 1', [account.email, account.id]);
  return owner ? { key: `u${owner.id}`, keys: [`u${owner.id}`, `m${account.id}`], admin: false } : { key: `m${account.id}`, keys: [`m${account.id}`], admin: false };
}

/** Everybody of the team, once each. @returns {Promise<Person[]>} */
async function directory() {
  const [users, boxes, links, used] = await Promise.all([
    rows(`SELECT u.id, u.name, u.email, ${USER_PHOTO} AS photo FROM users u ORDER BY u.name, u.id`),
    colleagues(),
    rows('SELECT account_id, user_id FROM team_chat_links'),
    rows('SELECT person FROM team_chat_seen'),
  ]);
  const active = [...boxes.values()].filter((b) => b.active && b.email !== WEBSITE_MAILBOX);
  /** @type {Person[]} */
  const out = users.map((u) => {
    const own = active.filter((b) => low(b.email) === low(u.email) || links.some((l) => l.account_id === b.id && l.user_id === u.id));
    return { key: `u${u.id}`, keys: [`u${u.id}`, ...own.map((b) => `m${b.id}`)], name: str(u.name) || str(u.email).split('@')[0], photo: str(u.photo) || own.find((b) => b.photo)?.photo || '', email: str(u.email) };
  });
  const known = new Set(out.flatMap((p) => p.keys));
  const opened = new Set(used.map((r) => r.person));
  for (const b of active) {
    const key = `m${b.id}`;
    // A mailbox with the name of an admin user is most likely theirs: it is listed only if somebody uses the chat with it.
    if (known.has(key) || (!opened.has(key) && out.some((p) => low(p.name) === low(b.name)))) continue;
    out.push({ key, keys: [key], name: b.name, photo: b.photo, email: b.email });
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
const MINE = `(r.kind = 'public' OR EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)))`;
/** What is new for them in the room `r`. Muted rooms keep their count, but not in the red circle. */
const UNREAD = `(SELECT COUNT(*) FROM team_chat_messages m WHERE m.room_id = r.id AND NOT m.deleted AND NOT (m.person = ANY($1))
  AND m.id > COALESCE((SELECT MAX(last_read) FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)), 0))`;

/** @param {Me} me @param {string | undefined} id */
async function roomOf(me, id) {
  const r = /^\d{1,9}$/.test(id || '') ? await one(`SELECT r.* FROM team_chat_rooms r WHERE r.id = $2 AND ${MINE}`, [me.keys, Number(id)]) : null;
  if (!r) fail(404, 'not_found');
  return r;
}

const FIELDS = `m.id, m.rev, m.room_id, m.person, m.body, m.parent_id, m.at, m.edited, m.deleted, m.file_id, f.name AS file_name, f.mime AS file_mime, f.size AS file_size, f.seconds AS file_seconds,
  (SELECT json_agg(json_build_array(x.emoji, x.person) ORDER BY x.id) FROM team_chat_reactions x WHERE x.message_id = m.id) AS reactions,
  (SELECT json_agg(a.person ORDER BY a.id) FROM team_chat_messages a WHERE a.parent_id = m.id AND NOT a.deleted) AS answers`;
const FROM = 'FROM team_chat_messages m LEFT JOIN team_chat_files f ON f.id = m.file_id';

const messageOut = (/** @type {any} */ m) => ({
  id: m.id,
  rev: Number(m.rev),
  room: m.room_id,
  person: m.person,
  body: m.deleted ? '' : m.body,
  parent: m.parent_id,
  at: Number(m.at),
  edited: m.edited,
  deleted: m.deleted,
  file: m.file_id && !m.deleted ? { id: m.file_id, name: m.file_name, mime: m.file_mime, size: m.file_size, seconds: m.file_seconds } : null,
  reactions: m.deleted ? [] : m.reactions || [],
  answers: m.answers || [],
});

/** @param {Me} me */
async function roomList(me) {
  const list = await rows(
    `SELECT r.id, r.kind, r.name, r.about, r.created_by, ${UNREAD} AS unread,
        (SELECT COUNT(*) FROM team_chat_messages m WHERE m.room_id = r.id AND NOT m.deleted AND NOT (m.person = ANY($1)) AND m.id > COALESCE((SELECT MAX(last_read) FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)), 0)
          AND (m.body LIKE '%<@all>%' OR EXISTS (SELECT 1 FROM unnest($1::text[]) k WHERE POSITION('<@' || k || '>' IN m.body) > 0))) AS mentions,
        COALESCE((SELECT BOOL_OR(muted) FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)), false) AS muted,
        (SELECT json_agg(x.person) FROM team_chat_members x WHERE x.room_id = r.id) AS members,
        l.id AS last_id, l.person AS last_person, l.body AS last_body, l.at AS last_at, f.mime AS last_mime, f.name AS last_file
       FROM team_chat_rooms r
       LEFT JOIN LATERAL (SELECT * FROM team_chat_messages m WHERE m.room_id = r.id AND NOT m.deleted ORDER BY m.id DESC LIMIT 1) l ON true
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
    members: r.kind === 'public' ? [] : r.members || [],
    last: r.last_id ? { person: r.last_person, body: r.last_body, at: Number(r.last_at), mime: r.last_mime || '', file: r.last_file || '' } : null,
  }));
}

/** Keys of real people among the input. @param {unknown} input @param {Person[]} people */
const chosen = (input, people) => [...new Set((Array.isArray(input) ? input : []).map(str))].filter((k) => people.some((p) => p.key === k)).slice(0, 200);

/** @param {number} room @param {string[]} keys */
const addMembers = (room, keys) =>
  query('INSERT INTO team_chat_members (room_id, person, last_read) SELECT $1, k, COALESCE((SELECT MAX(id) FROM team_chat_messages WHERE room_id = $1), 0) FROM unnest($2::text[]) k ON CONFLICT (room_id, person) DO NOTHING', [room, keys]);

/* ============================================================ messages */

/** @param {any} input */
function readFile(input) {
  const b64 = str(input?.data);
  const mime = low(input?.mime).split(';')[0];
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail(422, 'validation', { field: 'data' });
  const data = Buffer.from(b64, 'base64');
  if (data.length > MAX_FILE) fail(413, 'file_too_large');
  const shown = Object.hasOwn(SHOWN, mime) && data.length > 16 && SHOWN[mime](data);
  const seconds = shown && mime.startsWith('audio/') ? Math.min(180, Math.max(1, Math.round(Number(input.seconds)) || 1)) : 0;
  return { name: clean(str(input.name).replace(/[\\/\r\n\t]/g, ' '), 150) || 'file', mime: shown ? mime : 'application/octet-stream', data, seconds };
}

const WORDS = {
  photo: { fr: '📷 Photo', en: '📷 Photo', ar: '📷 صورة' },
  voice: { fr: '🎤 Message vocal', en: '🎤 Voice message', ar: '🎤 رسالة صوتية' },
  main: { fr: 'Général', en: 'General', ar: 'عام' },
  all: { fr: 'équipe', en: 'team', ar: 'الفريق' },
};

/** Announces a message on the phones of the others. @param {Me} me @param {any} room @param {any} message @param {ReturnType<typeof readFile> | null} file */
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
    const what = text || (file?.mime.startsWith('image/') ? WORDS.photo[lang] : file?.mime.startsWith('audio/') ? WORDS.voice[lang] : `📎 ${file?.name ?? ''}`);
    return { title: room.kind === 'direct' ? author?.name || 'PSIPROD' : `${author?.name || 'PSIPROD'} · #${room.main ? WORDS.main[lang] : room.name}`, body: what, url: `/chat/${room.id}${message.parent_id ? `?thread=${message.parent_id}` : ''}`, tag: `team-${message.id}`, channel: 'chat' };
  });
}

/** @param {Me} me @param {string | undefined} id */
async function messageOf(me, id) {
  const m = /^\d{1,9}$/.test(id || '') ? await one(`SELECT m.* FROM team_chat_messages m JOIN team_chat_rooms r ON r.id = m.room_id WHERE m.id = $2 AND NOT m.deleted AND ${MINE}`, [me.keys, Number(id)]) : null;
  if (!m) fail(404, 'not_found');
  return m;
}
const again = async (/** @type {number} */ id) => messageOut(await one(`SELECT ${FIELDS} ${FROM} WHERE m.id = $1`, [id]));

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
    const [people, list, state] = await Promise.all([directory(), roomList(me), rows('SELECT person, at FROM team_chat_seen')]);
    const now = Date.now();
    const at = (/** @type {Person} */ p) => Math.max(0, ...state.filter((s) => p.keys.includes(s.person)).map((s) => Number(s.at)));
    return sendJson(res, 200, { me: me.key, admin: me.admin, people: people.map((p) => ({ ...p, online: now - at(p) < ONLINE_MS })), rooms: list });
  }
  if (method === 'GET' && what === 'summary') {
    // Asked by the other pages: the person is there, with no room open.
    await seen(me, 0);
    const r = await one(
      `SELECT COALESCE(SUM(${UNREAD}), 0) AS unread FROM team_chat_rooms r WHERE ${MINE} AND NOT EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1) AND x.muted)`,
      [me.keys],
    );
    return sendJson(res, 200, { unread: Number(r.unread) });
  }

  if (what === 'files' && method === 'GET') {
    const f = /^\d{1,9}$/.test(id || '')
      ? await one(`SELECT f.name, f.mime, f.data FROM team_chat_files f JOIN team_chat_messages m ON m.file_id = f.id JOIN team_chat_rooms r ON r.id = m.room_id WHERE f.id = $2 AND NOT m.deleted AND ${MINE}`, [me.keys, Number(id)])
      : null;
    if (!f) fail(404, 'not_found');
    const inline = Object.hasOwn(SHOWN, f.mime) && !queryOf(req).download;
    res.statusCode = 200;
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Length', String(f.data.length));
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    return void res.end(f.data);
  }

  const input = method === 'GET' ? {} : await jsonBody(req);

  if (what === 'direct' && method === 'POST') {
    const other = (await directory()).find((p) => p.key === str(input.person));
    if (!other || other.keys.some((k) => me.keys.includes(k))) fail(422, 'validation', { field: 'person' });
    const known = await one(
      `SELECT r.id FROM team_chat_rooms r WHERE r.kind = 'direct' AND EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($1)) AND EXISTS (SELECT 1 FROM team_chat_members x WHERE x.room_id = r.id AND x.person = ANY($2)) ORDER BY r.id LIMIT 1`,
      [me.keys, other.keys],
    );
    if (known) return sendJson(res, 200, { id: known.id });
    // Both may write to each other at the same moment: the pair is unique.
    const pair = [me.key, other.key].sort().join(':');
    const made = await one(`INSERT INTO team_chat_rooms (kind, pair, created_by, at) VALUES ('direct', $1, $2, $3) ON CONFLICT (pair) DO UPDATE SET pair = EXCLUDED.pair RETURNING id`, [pair, me.key, Date.now()]);
    await addMembers(made.id, [me.key, other.key]);
    return sendJson(res, 201, { id: made.id });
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
      if (typeof input.muted === 'boolean') {
        await addMembers(room.id, [me.key]);
        await query('UPDATE team_chat_members SET muted = $3 WHERE room_id = $1 AND person = ANY($2)', [room.id, me.keys, input.muted]);
      }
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
      await query('DELETE FROM team_chat_files WHERE id IN (SELECT file_id FROM team_chat_messages WHERE room_id = $1)', [room.id]);
      await query('DELETE FROM team_chat_rooms WHERE id = $1', [room.id]);
      return sendJson(res, 200, { ok: true });
    }
    if (sub === 'read' && method === 'POST') {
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
      const reads = (await rows('SELECT person, last_read FROM team_chat_members WHERE room_id = $1', [room.id])).map((r) => [r.person, r.last_read]);
      if (str(q.since)) {
        // Changes of the whole room, its threads included. Numbers may be written out of order: the page asks again for the last ones.
        const list = await rows(`SELECT ${FIELDS} ${FROM} WHERE m.room_id = $1 AND m.rev > $2 ORDER BY m.rev LIMIT 300`, [room.id, n(q.since)]);
        return sendJson(res, 200, { items: list.map(messageOut), reads });
      }
      if (thread) {
        const list = await rows(`SELECT ${FIELDS} ${FROM} WHERE m.room_id = $1 AND (m.id = $2 OR m.parent_id = $2) ORDER BY m.id LIMIT 500`, [room.id, thread]);
        return sendJson(res, 200, { items: list.map(messageOut), reads });
      }
      const list = await rows(`SELECT ${FIELDS} ${FROM} WHERE m.room_id = $1 AND m.parent_id IS NULL AND ($2 = 0 OR m.id < $2) ORDER BY m.id DESC LIMIT ${PAGE + 1}`, [room.id, before]);
      const rev = await one('SELECT COALESCE(MAX(rev), 0) AS rev, COALESCE(MAX(id), 0) AS last FROM team_chat_messages WHERE room_id = $1', [room.id]);
      return sendJson(res, 200, { items: list.slice(0, PAGE).reverse().map(messageOut), more: list.length > PAGE, rev: Number(rev.rev), last: rev.last, reads });
    }
    if (sub === 'messages' && method === 'POST') {
      if (!(await rateLimit('team_chat', me.key, 60, 60))) fail(429, 'too_many_requests');
      const file = input.file ? readFile(input.file) : null;
      const body = clean(input.body, MAX_TEXT);
      if (!body && !file) fail(422, 'validation', { field: 'body' });
      const parent = input.parent ? await one('SELECT id FROM team_chat_messages WHERE id = $1 AND room_id = $2 AND parent_id IS NULL AND NOT deleted', [Math.trunc(Number(input.parent)) || 0, room.id]) : null;
      if (input.parent && !parent) fail(404, 'not_found');
      const f = file && (await one('INSERT INTO team_chat_files (name, mime, size, seconds, data) VALUES ($1, $2, $3, $4, $5) RETURNING id', [file.name, file.mime, file.data.length, file.seconds, file.data]));
      const made = await one(`INSERT INTO team_chat_messages (room_id, person, body, parent_id, file_id, at, rev) VALUES ($1, $2, $3, $4, $5, $6, ${NEXT_REV}) RETURNING *`, [room.id, me.key, body, parent?.id ?? null, f?.id ?? null, Date.now()]);
      // The count of answers of the first message changes too.
      if (parent) await query(`UPDATE team_chat_messages SET rev = ${NEXT_REV} WHERE id = $1`, [parent.id]);
      await query(`INSERT INTO team_chat_members (room_id, person, last_read) VALUES ($1, $2, $3) ON CONFLICT (room_id, person) DO UPDATE SET last_read = GREATEST(team_chat_members.last_read, EXCLUDED.last_read)`, [room.id, me.key, made.id]);
      waitUntil(announce(me, room, made, file).catch((e) => console.error('PSIPROD team chat push failed:', e?.message)));
      return sendJson(res, 201, { item: await again(made.id) });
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
      return sendJson(res, 200, { item: await again(m.id) });
    }
    if (!sub && method === 'PATCH') {
      if (!own) fail(403, 'forbidden');
      const body = clean(input.body, MAX_TEXT);
      if (!body && !m.file_id) fail(422, 'validation', { field: 'body' });
      await query(`UPDATE team_chat_messages SET body = $2, edited = true, rev = ${NEXT_REV} WHERE id = $1`, [m.id, body]);
      return sendJson(res, 200, { item: await again(m.id) });
    }
    if (!sub && method === 'DELETE') {
      if (!own && !me.admin) fail(403, 'forbidden');
      await query(`UPDATE team_chat_messages SET body = '', deleted = true, file_id = NULL, rev = ${NEXT_REV} WHERE id = $1`, [m.id]);
      if (m.file_id) await query('DELETE FROM team_chat_files WHERE id = $1', [m.file_id]);
      if (m.parent_id) await query(`UPDATE team_chat_messages SET rev = ${NEXT_REV} WHERE id = $1`, [m.parent_id]);
      return sendJson(res, 200, { item: await again(m.id) });
    }
  }
  fail(404, 'not_found');
}
