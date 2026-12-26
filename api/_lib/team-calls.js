// @ts-check
/**
 * Calls of the team chat: who is called, who answers, and the line the call leaves in the conversation. The room where
 * people hear and see each other is PSIPROD Meet (meet.js): /meet/<code>.
 *
 *   POST /api/team-chat/rooms/<id>/call    { video } -> { code }: a new call, or the one already going on there
 *   GET  /api/team-chat/calls/<id>         { ringing }: asked often by a screen that rings
 *   POST /api/team-chat/calls/<id>/answer  { accept } -> { code, video }
 *
 * status: ringing -> live -> ended
 *                 -> missed (nobody came) | cancelled (the caller left first) | declined (everybody refused)
 * Nobody tells this server that a call is over: it asks the room each time a page of the team wants news.
 */
import { waitUntil } from '@vercel/functions';
import { one, query, rateLimit, rows } from './db.js';
import { HttpError, fail, sendJson } from './http.js';
import { callState, createCall, endCall } from './meet.js';
import { pushToTeam } from './push.js';
import { MINE, NEXT_REV, directory, roomOf, write } from './team-chat.js';

/** @typedef {import('./team-chat.js').Me} Me */
/** @typedef {import('./team-chat.js').Person} Person */

/** A phone rings this long. The page of the caller waits as long (meet/Meeting.tsx). */
const RING_MS = 60_000;
/** The page of the caller has this long to open the room. */
const START_MS = 25_000;
/** A reloaded page leaves the room and comes back. */
const BACK_MS = 5000;
/** The room is asked at most this often. */
const ASK_MS = 4000;
/** Without any answer of the room, a call is over. */
const LOST_MS = 5 * 60_000;

/** For FIELDS of team-chat.js: the call of the message `m`. */
export const CALL_OF = `(SELECT json_build_object('id', c.id, 'video', c.video, 'status', c.status, 'people', c.people, 'seconds', CASE WHEN c.ended_at > c.answered_at AND c.answered_at > 0 THEN (c.ended_at - c.answered_at) / 1000 ELSE 0 END) FROM team_chat_calls c WHERE c.message_id = m.id)`;

const WORDS = {
  audio: { fr: '📞 Appel audio…', en: '📞 Audio call…', ar: '📞 مكالمة صوتية…' },
  video: { fr: '🎥 Appel vidéo…', en: '🎥 Video call…', ar: '🎥 مكالمة فيديو…' },
  missed: { fr: '📞 Appel manqué', en: '📞 Missed call', ar: '📞 مكالمة فائتة' },
  answer: { fr: 'Décrocher', en: 'Answer', ar: 'رد' },
  decline: { fr: 'Refuser', en: 'Decline', ar: 'رفض' },
  main: { fr: 'Général', en: 'General', ar: 'عام' },
};

const has = (/** @type {Person} */ p, /** @type {string[]} */ keys) => p.keys.some((k) => keys.includes(k));

/** People whose phone rings: not the caller, nor in a channel those who muted it. @param {any} room @param {string[]} caller @param {Person[]} people */
async function calledIn(room, caller, people) {
  const state = await rows('SELECT person, muted FROM team_chat_members WHERE room_id = $1', [room.id]);
  return people.filter((p) => {
    if (has(p, caller)) return false;
    const mine = state.filter((s) => p.keys.includes(s.person));
    if (room.kind === 'direct') return mine.length > 0;
    return (room.kind === 'public' || mine.length > 0) && !mine.some((s) => s.muted);
  });
}

/** The line of the call has changed: pages that show it read it again. @param {number} id */
const touch = (id) => query(`UPDATE team_chat_messages SET rev = ${NEXT_REV} WHERE id = (SELECT message_id FROM team_chat_calls WHERE id = $1)`, [id]);

/** Only one server closes a call. @param {any} call @param {'missed' | 'cancelled' | 'declined' | 'ended'} status @param {number} [at] */
async function close(call, status, at = Date.now()) {
  const done = await one(`UPDATE team_chat_calls SET status = $2, ended_at = $3 WHERE id = $1 AND status = $4 RETURNING *`, [call.id, status, at, call.status]);
  if (!done) return;
  await touch(call.id);
  await endCall(call.code).catch(() => {});
  // Takes the place of "X is calling you" on their phones.
  if ((status === 'missed' || status === 'cancelled') && Date.now() - Number(call.at) < 10 * 60_000) await tell(done, true);
}

/** @param {any} call @param {boolean} missed */
async function tell(call, missed) {
  const people = await directory();
  const room = await one('SELECT * FROM team_chat_rooms WHERE id = $1', [call.room_id]);
  const caller = people.find((p) => p.keys.includes(call.caller));
  if (!room) return;
  const keys = caller?.keys ?? [call.caller];
  const to = (await calledIn(room, keys, people)).filter((p) => !has(p, call.people) && !has(p, call.declined)).flatMap((p) => p.keys);
  const ids = (/** @type {string} */ kind) => to.filter((k) => k[0] === kind).map((k) => Number(k.slice(1)));
  const name = caller?.name || 'PSIPROD';
  await pushToTeam({ users: ids('u'), accounts: ids('m'), not: keys }, (lang) => ({
    title: room.kind === 'direct' ? name : `${name} · #${room.main ? WORDS.main[lang] : room.name}`,
    body: (missed ? WORDS.missed : call.video ? WORDS.video : WORDS.audio)[lang],
    url: `/chat/${room.id}`,
    tag: `team-call-${call.id}`,
    channel: 'chat',
    ...(missed ? {} : { call: { id: call.id, answer: WORDS.answer[lang], decline: WORDS.decline[lang] } }),
  }));
}

/** Asks the room of a call what became of it. @param {any} call @returns {Promise<void>} */
async function settle(call) {
  const now = Date.now();
  const age = now - Number(call.at);
  if (!(await one(`UPDATE team_chat_calls SET asked = $2 WHERE id = $1 AND asked < $3 AND status IN ('ringing', 'live') RETURNING id`, [call.id, now, now - ASK_MS]))) return;
  let state;
  try {
    state = await callState(call.code);
  } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    if (age > LOST_MS) await close(call, call.status === 'live' ? 'ended' : 'missed');
    return;
  }
  const left = !state.people.length && state.endedAt && now - state.endedAt > BACK_MS;
  if (call.status === 'live') {
    if (left) await close(call, 'ended', Number(state.endedAt));
    else if (state.people.length) await note(call, state.people.map((p) => p.key));
    // Answered, but nobody has ever come into the room.
    else if (!state.startedAt && now - Number(call.answered_at) > RING_MS) await close(call, 'ended', Number(call.answered_at));
    return;
  }
  // Somebody came in by the link, without "Answer".
  if (new Set(state.people.map((p) => p.key)).size > 1) return void (await note(call, state.people.map((p) => p.key)));
  if (left || (!state.startedAt && age > START_MS)) await close(call, 'cancelled');
  else if (age > RING_MS) await close(call, 'missed');
}

/** Keeps who took part. The first answer starts the call. @param {any} call @param {string[]} keys */
async function note(call, keys) {
  const list = [...new Set([...call.people, ...keys])].filter((k) => /^[um]\d+$/.test(k));
  if (call.status === 'live' && list.length === call.people.length) return;
  await query(
    `UPDATE team_chat_calls SET people = ARRAY(SELECT DISTINCT unnest(people || $2::text[])), status = 'live', answered_at = CASE WHEN answered_at = 0 THEN $3 ELSE answered_at END WHERE id = $1 AND status IN ('ringing', 'live')`,
    [call.id, list, Date.now()],
  );
  await touch(call.id);
}

/** Calls in progress where this person may go. @param {Me} me */
const openCalls = (me) => rows(`SELECT c.* FROM team_chat_calls c JOIN team_chat_rooms r ON r.id = c.room_id WHERE c.status IN ('ringing', 'live') AND ${MINE} ORDER BY c.id DESC LIMIT 20`, [me.keys]);

/** @param {any} call @param {Me} me */
const rings = (call, me) => call.status === 'ringing' && Date.now() - Number(call.at) < RING_MS && ![call.caller, ...call.people, ...call.declined].some((k) => me.keys.includes(k));

/**
 * The call that rings for this person, or null. Also finds out, after the answer has left, which calls are over.
 * @param {Me} me
 */
export async function ringing(me) {
  const list = await openCalls(me);
  if (!list.length) return null;
  waitUntil(Promise.all(list.map(settle)).catch((e) => console.error('PSIPROD call:', e?.message)));
  for (const call of list.filter((c) => rings(c, me))) {
    const people = await directory();
    const room = await one('SELECT * FROM team_chat_rooms WHERE id = $1', [call.room_id]);
    const caller = people.find((p) => p.keys.includes(call.caller));
    if (!(await calledIn(room, caller?.keys ?? [call.caller], people)).some((p) => has(p, me.keys))) continue;
    return { id: call.id, room: room.id, channel: room.kind === 'direct' ? '' : room.name, video: call.video, name: caller?.name || 'PSIPROD', photo: caller?.photo || '', until: Number(call.at) + RING_MS };
  }
  return null;
}

/** The person has seen the call: it is not "unread" any more. @param {any} call @param {Me} me */
const readCall = (call, me) =>
  query('INSERT INTO team_chat_members (room_id, person, last_read) VALUES ($1, $2, $3) ON CONFLICT (room_id, person) DO UPDATE SET last_read = GREATEST(team_chat_members.last_read, EXCLUDED.last_read)', [call.room_id, me.key, call.message_id]);

/** @param {import('node:http').ServerResponse} res @param {Me} me @param {any} room @param {any} input */
export async function startCall(res, me, room, input) {
  if (!(await rateLimit('team_chat_call', me.key, 20, 600))) fail(429, 'too_many_requests');
  const going = await one(`SELECT * FROM team_chat_calls WHERE room_id = $1 AND status IN ('ringing', 'live') ORDER BY id DESC LIMIT 1`, [room.id]);
  if (going) {
    await settle(going);
    const call = await one(`SELECT * FROM team_chat_calls WHERE id = $1 AND status IN ('ringing', 'live')`, [going.id]);
    if (call) {
      // The caller comes back to their own call; anybody else answers it.
      if (!me.keys.includes(call.caller)) await note(call, [me.key]);
      return sendJson(res, 200, { code: call.code });
    }
  }
  const people = await directory();
  const self = people.find((p) => has(p, me.keys));
  const called = await calledIn(room, me.keys, people);
  if (!called.length) fail(409, 'nobody_to_call');
  const title = room.kind === 'direct' ? '' : `#${room.name}`;
  const { code } = await createCall({ by: me.key, name: self?.name || 'PSIPROD', people: [me.key, ...called.map((p) => p.key)], audioOnly: !input.video, title });
  const line = await write(me, room, { body: '', quiet: true });
  // Two people may press the button at the same moment: one call for the room.
  const call = await one(`INSERT INTO team_chat_calls (code, room_id, message_id, caller, video, at, people) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (room_id) WHERE status IN ('ringing', 'live') DO NOTHING RETURNING *`, [code, room.id, line.id, me.key, !!input.video, Date.now(), [me.key]]);
  if (!call) {
    await query('DELETE FROM team_chat_messages WHERE id = $1', [line.id]);
    const other = await one(`SELECT * FROM team_chat_calls WHERE room_id = $1 AND status IN ('ringing', 'live')`, [room.id]);
    if (!other) fail(409, 'nobody_to_call');
    await note(other, [me.key]);
    return sendJson(res, 200, { code: other.code });
  }
  // A page may have read the line before the call was known.
  await touch(call.id);
  waitUntil(tell(call, false).catch((e) => console.error('PSIPROD team chat push failed:', e?.message)));
  return sendJson(res, 201, { code });
}

/** @param {import('node:http').ServerResponse} res @param {Me} me @param {string | undefined} id @param {string | undefined} sub @param {string} method @param {any} input */
export async function callsRoute(res, me, id, sub, method, input) {
  const find = () => (/^\d{1,9}$/.test(id || '') ? one(`SELECT c.* FROM team_chat_calls c JOIN team_chat_rooms r ON r.id = c.room_id WHERE c.id = $2 AND ${MINE}`, [me.keys, Number(id)]) : null);
  let call = await find();
  if (!call) fail(404, 'not_found');
  await settle(call);
  call = await find();
  if (!sub && method === 'GET') return sendJson(res, 200, { ringing: rings(call, me) });
  if (sub !== 'answer' || method !== 'POST') fail(404, 'not_found');
  if (!['ringing', 'live'].includes(call.status)) fail(410, 'call_over');
  await readCall(call, me);
  if (input.accept) {
    await note(call, [me.key]);
    return sendJson(res, 200, { code: call.code, video: call.video });
  }
  const now = await one(`UPDATE team_chat_calls SET declined = ARRAY(SELECT DISTINCT unnest(declined || $2::text[])) WHERE id = $1 RETURNING *`, [call.id, [me.key]]);
  if (now.status === 'ringing') {
    const people = await directory();
    const room = await roomOf(me, String(call.room_id));
    const caller = people.find((p) => p.keys.includes(call.caller));
    if ((await calledIn(room, caller?.keys ?? [call.caller], people)).every((p) => has(p, now.declined))) await close(now, 'declined');
  }
  return sendJson(res, 200, { ok: true });
}
