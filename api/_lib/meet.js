// @ts-check
/**
 * PSIPROD Meet: video meetings at /meet/<code>, without Google Meet or Jitsi. Clients come in from the link, with their name.
 *
 * The rooms themselves (who is in, chat, sound and pictures) are on Cloudflare: cloudflare/meet-worker.js. Here: who a
 * person is, who holds the meeting, the ticket that lets them in, and the report (meet-report.js).
 *
 *   GET  /api/meet                      the team: { me, items } past meetings and their reports
 *   POST /api/meet                      the team: { title } a meeting now, without calendar -> { code, url }
 *   GET  /api/meet/<code>               { title, host, kind, me }
 *   POST /api/meet/<code>/join          { name, lang } -> { url, key }: address and key of the room
 *   GET  /api/meet/<code>/report        ?session=&lang=&format=pdf|text
 *   POST /api/meet/<code>/report        { session, lang } writes the points; without lang, only what was said and the languages already written
 *
 * A code is good when an event of the calendar has it as its link, or when it was made here. The holder of a meeting is
 * the organiser of its event. For the other parts of the site: createCall, callState, endCall.
 *
 * Optional variables: MEET_WORKER_URL and MEET_WORKER_TOKEN, for a Worker other than the live one (tests).
 */
import { getVercelOidcToken } from '@vercel/oidc';
import { waitUntil } from '@vercel/functions';
import { one, query, rateLimit, rows } from './db.js';
import { HttpError, LANGS, clientIp, fail, header, jsonBody, queryOf, sendJson, str } from './http.js';
import { colleagues } from './people.js';
import { pushToTeam } from './push.js';
import { directory, whoIs } from './team-chat.js';
import { WEBSITE_MAILBOX } from './webmail.js';
import { isCode, meetUrl, newCode } from './meet-link.js';
import { reportPdf, reportText, writePoints } from './meet-report.js';

/** @typedef {import('node:http').IncomingMessage & { body?: unknown }} Req */
/** @typedef {import('node:http').ServerResponse} Res */
/** @typedef {{ key: string, keys: string[], admin: boolean, name: string, photo: string }} Me */
/** @typedef {{ code: string, title: string, kind: 'meeting' | 'call', host: string, hostKey: string }} Meet */

const clip = (/** @type {unknown} */ s, /** @type {number} */ n) => [...str(s).trim()].slice(0, n).join('');
const low = (/** @type {unknown} */ s) => str(s).trim().toLowerCase();
const LANG = (/** @type {unknown} */ v) => /** @type {'en' | 'fr' | 'ar'} */ (LANGS.includes(/** @type {any} */ (v)) ? v : 'fr');

/* ============================================================ the Worker */

const WORKER = () => (process.env.MEET_WORKER_URL || 'https://psiprod-meet.shy-sound-d094.workers.dev').trim().replace(/\/+$/, '');

/** @param {string} code @param {'ticket' | 'live' | 'notes' | 'end'} action @param {any} [body] @returns {Promise<any>} */
async function worker(code, action, body = {}) {
  let token = (process.env.MEET_WORKER_TOKEN || '').trim();
  try {
    token ||= await getVercelOidcToken();
    const r = await fetch(`${WORKER()}/rooms/${code}/${action}`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch (e) {
    console.error('PSIPROD Meet:', action, /** @type {Error} */ (e)?.message);
    throw new HttpError(503, 'meet_unavailable');
  }
}

/* ============================================================ who, and which meeting */

/** Somebody of the team, or null for a client. The mailbox of the agency is welcome here. @param {Req} req @param {Res} res @returns {Promise<Me | null>} */
async function memberOf(req, res) {
  try {
    const me = await whoIs(req, res, { shared: true });
    const box = /^m(\d+)$/.exec(me.key);
    const p = (await directory()).find((x) => x.key === me.key) || (box && (await colleagues()).get(Number(box[1])));
    return { ...me, name: p?.name || 'PSIPROD', photo: p?.photo || '' };
  } catch (e) {
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) return null;
    throw e;
  }
}

/** @param {string} code @returns {Promise<Meet>} */
async function meetOf(code) {
  const event = isCode(code) && (await one(`SELECT title, account_id, host_name, is_private FROM cal_events WHERE video_url = $1 AND status <> 'cancelled' ORDER BY recurring_id NULLS FIRST, id LIMIT 1`, [meetUrl(code)]));
  if (event) {
    const box = event.account_id ? (await colleagues()).get(event.account_id) : null;
    return { code, title: event.title, kind: 'meeting', host: event.host_name || box?.name || 'PSIPROD', hostKey: event.account_id ? `m${event.account_id}` : '' };
  }
  const room = isCode(code) && (await one('SELECT * FROM meet_rooms WHERE code = $1', [code]));
  if (!room) fail(404, 'meet_not_found');
  return { code, title: room.title, kind: room.kind, host: room.host_name, hostKey: room.host_key };
}

/** The meeting is theirs. An event made from contact@ carries the name of the person: it is theirs, not of everybody who opens contact@. @param {Meet} meet @param {Me} me */
const holds = (meet, me) => {
  const boxes = me.keys.includes(meet.hostKey);
  return meet.host && low(meet.host) === low(me.name) ? true : boxes;
};

/* ============================================================ calls of the team chat */

/**
 * A call between colleagues: no calendar event, no waiting room, nothing written down unless somebody turns it on.
 * @param {{ by: string, name: string, people?: string[], audioOnly?: boolean, title?: string }} o keys of people as in team-chat.js ("u5", "m3")
 * @returns {Promise<{ code: string }>} the page is /meet/<code>?audio=1&back=/chat/12
 */
export async function createCall({ by, name, people = [], audioOnly = false, title = '' }) {
  const code = newCode();
  await query('INSERT INTO meet_rooms (code, title, kind, host_key, host_name, people, audio_only, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [
    code, clip(title, 200), 'call', by, clip(name, 190), people.map((p) => clip(p, 12)), !!audioOnly, Date.now(),
  ]);
  return { code };
}

/** Who is in the call now. `endedAt`: the last person has left, or endCall was used. @param {string} code @returns {Promise<{ people: { key: string, name: string }[], startedAt: number | null, endedAt: number | null }>} */
export async function callState(code) {
  const s = await worker(code, 'live');
  return { people: s.people.map((/** @type {any} */ p) => ({ key: p.key, name: p.name })), startedAt: s.startedAt, endedAt: s.endedAt };
}

/** Closes a call: refused, or nobody answered. Nobody can come in any more. @param {string} code */
export const endCall = (code) => worker(code, 'end').then(() => {});

/* ============================================================ reports */

/**
 * Copies what was said in a meeting from the room to the database. A report already written is kept until more is said.
 * @param {Meet} meet @param {number} [session] @returns {Promise<any>} meet_reports row, or null when nobody has met yet
 */
async function saveNotes(meet, session = 0) {
  const n = await worker(meet.code, 'notes', { session });
  if (!n.session || !n.people.length) return null;
  const keys = [...new Set([meet.hostKey, ...n.people.filter((/** @type {any} */ p) => p.role !== 'guest').map((/** @type {any} */ p) => p.person)])].filter(Boolean);
  return one(
    `INSERT INTO meet_reports (code, session, title, host_name, keys, people, lines, chat, said, ended_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (code, session) DO UPDATE SET title = $3, host_name = $4, keys = $5, people = $6, lines = $7, chat = $8, ended_at = $10,
       points = CASE WHEN meet_reports.said = $9 THEN meet_reports.points ELSE '{}' END, said = $9 RETURNING *`,
    [meet.code, n.session, clip(meet.title, 200), clip(meet.host, 190), keys, JSON.stringify(n.people.map((/** @type {any} */ p) => ({ name: p.name, guest: p.role === 'guest' }))), JSON.stringify(n.lines), JSON.stringify(n.chat), n.lines.length + n.chat.length, n.endedAt || 0],
  );
}

/** Reports of the meetings a person held or was in; administrators see them all. */
const MINE = '($2 OR r.keys && $1::text[])';

/** @param {any} r meet_reports row */
const summaryOf = (r) => ({ code: r.code, session: r.session, title: r.title, host: r.host_name, people: JSON.parse(r.people), endedAt: r.ended_at || null, said: r.said, langs: Object.keys(JSON.parse(r.points)) });

/** @param {any} r @param {'en' | 'fr' | 'ar'} lang */
const reportOut = (r, lang) => ({ ...summaryOf(r), lang, points: JSON.parse(r.points)[lang] || null });

/** @param {Req} req @param {Res} res @param {Meet} meet @param {Me} me @param {string} method */
async function reportRoute(req, res, meet, me, method) {
  const input = method === 'GET' ? queryOf(req) : await jsonBody(req);
  const session = Math.max(0, Math.floor(Number(str(input.session)) || 0));
  const lang = LANG(input.lang);
  const find = () => one(`SELECT r.* FROM meet_reports r WHERE ${MINE} AND r.code = $3 AND ($4::bigint = 0 OR r.session = $4::bigint) ORDER BY r.session DESC LIMIT 1`, [me.keys, me.admin, meet.code, session]);

  if (method === 'GET') {
    const row = await find();
    if (!row) fail(404, 'not_found');
    const format = str(input.format);
    if (!format) return sendJson(res, 200, { report: { ...reportOut(row, lang), lines: JSON.parse(row.lines), chat: JSON.parse(row.chat) } });
    const report = { ...reportOut(row, lang), lines: JSON.parse(row.lines), chat: JSON.parse(row.chat) };
    const day = new Date(row.session).toISOString().slice(0, 10);
    const name = `${row.title || 'PSIPROD Meet'} - ${day}`.replace(/[\\/:*?"<>|\r\n]+/g, ' ');
    const pdf = format === 'pdf';
    const file = pdf ? await reportPdf(report) : Buffer.from(reportText(report), 'utf8');
    res.statusCode = 200;
    res.setHeader('Content-Type', pdf ? 'application/pdf' : 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="report-${day}.${pdf ? 'pdf' : 'txt'}"; filename*=UTF-8''${encodeURIComponent(`${name}.${pdf ? 'pdf' : 'txt'}`)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return void res.end(file);
  }
  if (method !== 'POST') fail(405, 'method_not_allowed');
  // The room has the latest words; without it, what was saved is still good.
  await saveNotes(meet, session).catch((e) => {
    if (!(e instanceof HttpError)) throw e;
  });
  const row = await find();
  if (!row) fail(404, 'not_found');
  const points = JSON.parse(row.points);
  if (input.lang && !points[lang] && row.said) {
    if (!(await rateLimit('meet_report', me.key, 30, 3600))) fail(429, 'too_many_requests');
    points[lang] = await writePoints({ title: row.title, people: JSON.parse(row.people), lines: JSON.parse(row.lines), chat: JSON.parse(row.chat) }, lang);
    // Only if nothing more was said in the meantime.
    await query('UPDATE meet_reports SET points = (points::jsonb || $2::jsonb)::text WHERE id = $1 AND said = $3', [row.id, JSON.stringify({ [lang]: points[lang] }), row.said]);
  }
  return sendJson(res, 200, { report: { ...reportOut({ ...row, points: JSON.stringify(points) }, lang), lines: JSON.parse(row.lines), chat: JSON.parse(row.chat) } });
}

/* ============================================================ routes */

/** @param {Req} req @param {Res} res @param {string[]} seg ['meet', code, action] @param {string} method */
export async function meetRoute(req, res, seg, method) {
  if (method !== 'GET' && header(req, 'x-requested-with') !== 'psiprod') fail(403, 'csrf_check_failed');
  const [, code, action] = seg;

  if (!code) {
    const me = await memberOf(req, res);
    if (!me) return fail(401, 'unauthorized');
    if (method === 'POST') {
      const made = newCode();
      await query('INSERT INTO meet_rooms (code, title, kind, host_key, host_name, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [made, clip((await jsonBody(req)).title, 200), 'meeting', me.key, me.name, Date.now()]);
      return sendJson(res, 201, { code: made, url: meetUrl(made) });
    }
    if (method !== 'GET') fail(405, 'method_not_allowed');
    // Meetings whose page was closed without asking for the report: their words are fetched now.
    const late = await rows(`SELECT v.code FROM meet_visits v WHERE ($2 OR v.person = ANY($1)) AND NOT EXISTS (SELECT 1 FROM meet_reports r WHERE r.code = v.code AND r.ended_at >= v.at) AND v.at > $3 GROUP BY v.code ORDER BY MAX(v.at) DESC LIMIT 6`, [me.keys, me.admin, Date.now() - 25 * 24 * 3600_000]);
    await Promise.all(late.map((v) => meetOf(v.code).then(saveNotesOf).catch(() => null)));
    const items = await rows(`SELECT r.* FROM meet_reports r WHERE ${MINE} AND r.said > 0 ORDER BY r.session DESC LIMIT 100`, [me.keys, me.admin]);
    return sendJson(res, 200, { me: { name: me.name, photo: me.photo }, items: items.map(summaryOf) });
  }

  const meet = await meetOf(code);
  if (!action && method === 'GET') {
    const me = await memberOf(req, res);
    if (meet.kind === 'call' && !me) fail(401, 'unauthorized');
    return sendJson(res, 200, { title: meet.title, host: meet.host, kind: meet.kind, me: me && { name: me.name, photo: me.photo, holds: holds(meet, me) } });
  }

  if (action === 'join' && method === 'POST') {
    const me = await memberOf(req, res);
    if (!me && meet.kind === 'call') return fail(401, 'unauthorized');
    if (!me && !(await rateLimit('meet_join', clientIp(req), 40, 3600))) fail(429, 'too_many_requests');
    const input = await jsonBody(req);
    const name = me?.name || clip(input.name, 60);
    if (!name) return fail(422, 'validation', { fields: { name: 'required' } });
    const call = meet.kind === 'call';
    const t = await worker(code, 'ticket', { name, photo: me?.photo || '', person: me?.key || '', role: !me ? 'guest' : holds(meet, me) ? 'host' : 'team', title: meet.title, kind: meet.kind, lobby: !call, notes: !call });
    if (t.error) fail(410, 'meet_ended');
    if (me) await query('INSERT INTO meet_visits (code, person, at) VALUES ($1, $2, $3) ON CONFLICT (code, person) DO UPDATE SET at = $3', [code, me.key, Date.now()]);
    // A client in front of a closed door: the organiser is told on their phone.
    else if (!t.inside && (await rateLimit('meet_knock', code, 1, 300))) waitUntil(knock(meet, name).catch((e) => console.error('PSIPROD push failed:', e?.message)));
    return sendJson(res, 200, { url: `${WORKER().replace(/^http/, 'ws')}/rooms/${code}/ws`, voice: `${WORKER()}/rooms/${code}/voice`, key: t.key });
  }

  if (action === 'report') {
    const me = await memberOf(req, res);
    if (!me) return fail(401, 'unauthorized');
    return reportRoute(req, res, meet, me, method);
  }
  return fail(404, 'not_found');
}
const saveNotesOf = (/** @type {Meet} */ meet) => saveNotes(meet);

const KNOCK = {
  fr: (/** @type {string} */ n) => `${n} attend que vous ouvriez la réunion`,
  en: (/** @type {string} */ n) => `${n} is waiting for you to open the meeting`,
  ar: (/** @type {string} */ n) => `${n} كيتسناك تحل الاجتماع`,
};
/** @param {Meet} meet @param {string} name */
async function knock(meet, name) {
  const [kind, id] = [meet.hostKey[0], Number(meet.hostKey.slice(1))];
  if (!id) return;
  const shared = kind === 'm' && (await colleagues()).get(id)?.email === WEBSITE_MAILBOX;
  // An event of contact@ carries the name of its organiser.
  const person = shared ? (await directory()).find((p) => low(p.name) === low(meet.host)) : (await directory()).find((p) => p.keys.includes(meet.hostKey));
  const keys = person?.keys || [meet.hostKey];
  const of = (/** @type {string} */ k) => keys.filter((x) => x[0] === k).map((x) => Number(x.slice(1)));
  await pushToTeam({ users: of('u'), accounts: of('m'), not: [] }, (lang) => ({ title: meet.title || 'PSIPROD Meet', body: KNOCK[lang](name), url: `/meet/${meet.code}`, tag: `meet-${meet.code}`, channel: 'calendar' }));
}
