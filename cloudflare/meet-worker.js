// @ts-check
/**
 * "psiprod-meet": the rooms of PSIPROD Meet (video meetings at psiprod.com/meet/<code>, and the calls of the team chat).
 * It runs on PSIPROD's Cloudflare account and is not deployed with the site: see docs/VERCEL-SETUP.md, "PSIPROD Meet".
 *
 * Sound and pictures go through Cloudflare Realtime (SFU, with TURN for closed networks). This Worker holds its keys and
 * who is in each room: a browser never sees a key, and can only receive what the people of its own room send.
 *
 * For the site (api/_lib/meet.js), with the identity token Vercel signs for production, or SITE_TOKEN when it is set:
 *   POST /rooms/<code>/ticket  { name, photo, person, role, title, kind, lobby, notes }  -> { key, inside }
 *   POST /rooms/<code>/live                                          -> { people, startedAt, endedAt }
 *   POST /rooms/<code>/notes   { session? }                          -> what was said and written
 *   POST /rooms/<code>/end                                           everybody out
 * For the browsers, with the key of a ticket:
 *   GET  /rooms/<code>/ws      WebSocket, protocols ["psi", key]
 *   POST /rooms/<code>/voice?lang=ar   a sentence (WAV, base64), written down by the free AI
 *
 * Bindings: ROOM (Durable Object), AI (Workers AI). Secrets: SFU_APP, SFU_SECRET, TURN_KEY, TURN_SECRET.
 */
import { DurableObject } from 'cloudflare:workers';

const TEAM = 'samadbenbou';
const OWNER_ID = 'team_bgBhJnRbjFXbXDGzCTFonduI';
const PROJECT_ID = 'prj_D3m8wTRvAxONDNLb2gI1eZGyVskM';
const ISSUERS = [`https://oidc.vercel.com/${TEAM}`, 'https://oidc.vercel.com'];
const AUDIENCE = `https://vercel.com/${TEAM}`;
const KEYS_URL = 'https://oidc.vercel.com/.well-known/jwks';

const HOUR = 3_600_000;
const KEY_LIFE = 12 * HOUR;
/** What was said stays here for a month; the site keeps its own copy with the report. */
const KEEP = 30 * 24 * HOUR;
/** The room empty for longer than this: the next person starts another meeting, with its own report. */
const PAUSE = 10 * 60_000;
const MAX_PEOPLE = 30;
/** A sentence of 25 seconds at 16 kHz, in base64. */
const MAX_VOICE = 1_200_000;
const KINDS = ['audio', 'video', 'screen', 'screenAudio'];
const VOICE_MODEL = '@cf/openai/whisper-large-v3-turbo';
/** Words a meeting in Darija is likely to hold, written the way they should come out. */
const VOICE_HINT = 'اجتماع ديال PSIPROD: montage، tournage، vidéo، logo، site web، le client، devis، facture، deadline، واخا، نبداو نهار الاثنين.';
/** What Whisper makes up when it hears almost nothing. */
const MADE_UP = /^(sous-titres? .*|sous-titrage .*|merci d'avoir regardé.*|thanks? (you )?for watching.*|subtitles by .*|اشتركوا في القناة.*|ترجمة .*|شكرا على المشاهدة.*|نانسي قنقر)$/i;

/* ============================================================ identity of the site (same checks as ai-worker.js) */

/** @type {{ at: number, keys: any[] }} */
let cache = { at: 0, keys: [] };
async function publicKey(/** @type {string} */ kid) {
  const age = Date.now() - cache.at;
  let jwk = cache.keys.find((k) => k.kid === kid);
  if (age > HOUR || (!jwk && age > 60_000)) {
    const res = await fetch(KEYS_URL);
    if (!res.ok) throw new Error('keys');
    cache = { at: Date.now(), keys: /** @type {any} */ (await res.json()).keys || [] };
    jwk = cache.keys.find((k) => k.kid === kid);
  }
  return jwk ? crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']) : null;
}
const bytes = (/** @type {string} */ s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (/** @type {string} */ s) => JSON.parse(new TextDecoder().decode(bytes(s)));

/** True for a request of the production site. @param {string} token @param {any} env */
async function fromSite(token, env) {
  if (env.SITE_TOKEN) {
    const digest = (/** @type {string} */ s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    if (crypto.subtle.timingSafeEqual(await digest(token), await digest(env.SITE_TOKEN))) return true;
  }
  const [head, body, sign, more] = token.split('.');
  if (!head || !body || !sign || more !== undefined) return false;
  let header, claims, signature;
  try {
    header = json(head);
    claims = json(body);
    signature = bytes(sign);
  } catch {
    return false;
  }
  const now = Date.now() / 1000;
  if (header.alg !== 'RS256' || !ISSUERS.includes(claims.iss) || claims.aud !== AUDIENCE) return false;
  if (claims.owner_id !== OWNER_ID || claims.project_id !== PROJECT_ID || claims.environment !== 'production') return false;
  if (!(claims.exp > now) || claims.nbf > now + 60) return false;
  const key = await publicKey(String(header.kid));
  return !!key && crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, new TextEncoder().encode(`${head}.${body}`));
}

/* ============================================================ room */

const text = (/** @type {unknown} */ v, /** @type {number} */ n) => (typeof v === 'string' ? [...v.trim()].slice(0, n).join('') : '');
const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** An error whose code is meant for the browser. */
class Refused extends Error {}

/**
 * @typedef {{ name: string, live: boolean }} Track
 * @typedef {{ id: string, person: string, name: string, photo: string, role: 'host' | 'team' | 'guest' }} Person
 * @typedef {Person & { in: boolean, joined: number, on: Record<string, boolean>, hand: number, pub: string, sub: string, tracks: Record<string, Track> }} Seat what is kept with each WebSocket
 * @typedef {{ title: string, kind: 'meeting' | 'call', lobby: boolean, notes: boolean, session: number, endedAt: number, closed: boolean }} Meta
 */

export class Room extends DurableObject {
  /** @param {any} ctx @param {any} env */
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY, session INTEGER, kind TEXT, person TEXT, name TEXT, text TEXT, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS attended (session INTEGER, person TEXT, name TEXT, role TEXT, joined INTEGER, PRIMARY KEY (session, person))`);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** @returns {Meta} */
  get meta() {
    return this.ctx.storage.kv.get('meta') || { title: '', kind: 'meeting', lobby: true, notes: true, session: 0, endedAt: 0, closed: false };
  }
  /** @param {Partial<Meta>} change */
  keep(change) {
    const meta = { ...this.meta, ...change };
    this.ctx.storage.kv.put('meta', meta);
    return meta;
  }

  /** @returns {{ ws: WebSocket, seat: Seat }[]} */
  seats() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN).map((ws) => ({ ws, seat: /** @type {Seat} */ (ws.deserializeAttachment()) })).filter((s) => s.seat);
  }
  inside() {
    return this.seats().filter((s) => s.seat.in);
  }
  /** @param {WebSocket} ws @param {any} data */
  send(ws, data) {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      /* closing */
    }
  }
  /** @param {any} data */
  tell(data) {
    for (const { ws } of this.inside()) this.send(ws, data);
  }
  /** @param {WebSocket} ws @param {Partial<Seat>} change */
  change(ws, change) {
    const seat = { ...ws.deserializeAttachment(), ...change };
    ws.serializeAttachment(seat);
    return seat;
  }

  /** Who is there, for the people inside; who waits, for those who may open the door. */
  tellPeople() {
    const seats = this.seats();
    const people = seats.filter((s) => s.seat.in).sort((a, b) => a.seat.joined - b.seat.joined).map(({ seat: s }) => ({
      id: s.id, person: s.role === 'guest' ? '' : s.person, name: s.name, photo: s.photo, role: s.role, joined: s.joined, on: s.on, hand: s.hand,
      tracks: Object.fromEntries(Object.entries(s.tracks).filter(([, t]) => t.live).map(([k, t]) => [k, t.name])),
    }));
    const waiting = seats.filter((s) => !s.seat.in).map(({ seat: s }) => ({ id: s.id, name: s.name }));
    for (const { ws, seat } of seats) if (seat.in) this.send(ws, { t: 'people', people, waiting: seat.role === 'guest' ? [] : waiting });
  }
  tellRoom() {
    const { title, kind, lobby, notes, session } = this.meta;
    this.tell({ t: 'room', room: { title, kind, lobby, notes, session } });
  }

  /* -------------------------------------------------- the site */

  /** @param {any} o */
  async ticket(o) {
    const { closed, endedAt } = this.meta;
    // A call rings once; a meeting can be held again with the same link.
    if (o.kind === 'call' && (closed || (endedAt && Date.now() - endedAt > 60_000))) return { error: 'ended' };
    // The settings of a meeting are chosen in the room; the first ticket only gives the ones it starts with.
    const first = !this.ctx.storage.kv.get('meta');
    this.keep({ title: text(o.title, 200), kind: o.kind === 'call' ? 'call' : 'meeting', ...(first ? { lobby: o.lobby !== false, notes: o.notes !== false } : {}) });
    const key = random();
    /** @type {Person} */
    const person = { id: random().slice(0, 12), person: text(o.person, 40), name: text(o.name, 60) || '?', photo: text(o.photo, 500), role: ['host', 'team'].includes(o.role) ? o.role : 'guest' };
    this.ctx.storage.kv.put(`key:${key}`, { ...person, until: Date.now() + KEY_LIFE, admitted: false });
    await this.ctx.storage.setAlarm(Date.now() + KEEP);
    return { key, inside: this.inside().filter((s) => s.seat.role !== 'guest').length };
  }

  live() {
    const { session, endedAt } = this.meta;
    return { people: this.inside().map(({ seat }) => ({ key: seat.person, name: seat.name, role: seat.role })), startedAt: session || null, endedAt: endedAt || null };
  }

  /** @param {number} wanted */
  notes(wanted) {
    const session = wanted || this.meta.session;
    const list = (/** @type {string} */ kind) => [...this.sql.exec('SELECT name, text, at FROM log WHERE session = ? AND kind = ? ORDER BY id', session, kind)];
    return {
      session, title: this.meta.title, endedAt: session === this.meta.session ? this.meta.endedAt : 0,
      people: [...this.sql.exec('SELECT person, name, role, joined FROM attended WHERE session = ? ORDER BY joined', session)],
      lines: list('line'), chat: list('chat'),
    };
  }

  /** @param {string} [reason] */
  end(reason = 'ended') {
    for (const { ws } of this.seats()) {
      this.send(ws, { t: 'bye', reason });
      ws.close(4000, reason);
    }
    this.keep({ endedAt: this.meta.endedAt || Date.now(), closed: true });
  }

  async alarm() {
    if (this.seats().length) return this.ctx.storage.setAlarm(Date.now() + KEEP);
    await this.ctx.storage.deleteAll();
  }

  /* -------------------------------------------------- the browsers */

  /** Whose key it is. @param {string} key @returns {(Person & { until: number, admitted: boolean }) | null} */
  holder(key) {
    const p = /^[0-9a-f]{48}$/.test(key) ? this.ctx.storage.kv.get(`key:${key}`) : null;
    return p && p.until > Date.now() ? p : null;
  }

  /** @param {Request} request */
  async fetch(request) {
    const key = (request.headers.get('sec-websocket-protocol') || '').split(',')[1]?.trim() || '';
    const p = this.holder(key);
    const [client, server] = Object.values(new WebSocketPair());
    const answer = new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': 'psi' } });
    const refuse = (/** @type {string} */ reason) => {
      server.accept();
      server.send(JSON.stringify({ t: 'bye', reason }));
      server.close(4000, reason);
      return answer;
    };
    if (!p) return refuse('key');
    // The same person coming back after a cut: the old connection goes.
    for (const { ws, seat } of this.seats()) if (seat.id === p.id) this.drop(ws, 'replaced');
    if (this.inside().length >= MAX_PEOPLE) return refuse('full');
    this.ctx.acceptWebSocket(server);
    const { until: _until, admitted, ...person } = p;
    server.serializeAttachment({ ...person, in: false, joined: 0, on: {}, hand: 0, pub: '', sub: '', tracks: {} });
    if (person.role !== 'guest' || admitted || !this.meta.lobby) await this.enter(server);
    else {
      this.send(server, { t: 'waiting' });
      this.tellPeople();
    }
    return answer;
  }

  /** @param {WebSocket} ws */
  async enter(ws) {
    const now = Date.now();
    const ice = await this.ice();
    // Between the two, the person may have left.
    if (ws.readyState !== WebSocket.OPEN) return;
    let meta = this.meta;
    const empty = !this.inside().length;
    if (empty && (!meta.session || meta.closed || (meta.endedAt && now - meta.endedAt > PAUSE))) meta = this.keep({ session: now, endedAt: 0, closed: false });
    else if (meta.endedAt) meta = this.keep({ endedAt: 0 });
    const seat = this.change(ws, { in: true, joined: now });
    for (const [k, p] of this.ctx.storage.kv.list({ prefix: 'key:' })) if (p.id === seat.id && !p.admitted) this.ctx.storage.kv.put(k, { ...p, admitted: true });
    this.sql.exec('INSERT INTO attended (session, person, name, role, joined) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', meta.session, seat.person || seat.id, seat.name, seat.role, now);
    const chat = [...this.sql.exec(`SELECT id, person AS "from", name, text, at FROM log WHERE session = ? AND kind = 'chat' ORDER BY id`, meta.session)];
    this.send(ws, { t: 'welcome', id: seat.id, role: seat.role, ice, chat, room: { title: meta.title, kind: meta.kind, lobby: meta.lobby, notes: meta.notes, session: meta.session } });
    this.tellPeople();
  }

  /** Addresses that let a browser behind a closed network reach Cloudflare. */
  async ice() {
    const { TURN_KEY, TURN_SECRET, SFU_URL } = this.env;
    const stun = [{ urls: 'stun:stun.cloudflare.com:3478' }];
    if (!TURN_KEY) return SFU_URL ? [] : stun;
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${TURN_KEY}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { authorization: `Bearer ${TURN_SECRET}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: KEY_LIFE / 1000 }), signal: AbortSignal.timeout(4000),
      });
      const list = /** @type {any} */ (await r.json()).iceServers;
      // Browsers refuse port 53, and wait for it. More than four addresses slow Firefox down: these are ways in twice.
      if (r.ok && Array.isArray(list)) return list.map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:(53|5349)(\?|$)|:3478\?transport=tcp/.test(u)) }));
    } catch (e) {
      console.error('turn:', /** @type {Error} */ (e).message);
    }
    return stun;
  }

  /** @param {WebSocket} ws @param {string} reason */
  drop(ws, reason) {
    const seat = /** @type {Seat} */ (ws.deserializeAttachment());
    ws.serializeAttachment(null);
    this.send(ws, { t: 'bye', reason });
    ws.close(4000, reason);
    this.left(seat);
  }
  /** After somebody has gone. @param {Seat | null} seat */
  left(seat) {
    if (!seat) return;
    if (seat.in && !this.inside().length) {
      this.keep({ endedAt: Date.now() });
      // Nobody left to open the door is not a reason to send those who wait away.
    }
    this.tellPeople();
  }
  /** @param {WebSocket} ws */
  webSocketClose(ws) {
    const seat = ws.deserializeAttachment();
    ws.serializeAttachment(null);
    this.left(seat);
  }
  /** @param {WebSocket} ws */
  webSocketError(ws) {
    this.webSocketClose(ws);
  }

  /** @param {WebSocket} ws @param {string | ArrayBuffer} raw */
  async webSocketMessage(ws, raw) {
    /** @type {any} */
    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    const seat = /** @type {Seat | null} */ (ws.deserializeAttachment());
    if (!seat || !m) return;
    if (m.t === 'leave') {
      ws.serializeAttachment(null);
      ws.close(1000, 'left');
      return this.left(seat);
    }
    if (!seat.in) return;
    if (m.t === 'rpc') {
      try {
        this.send(ws, { t: 'rpc', id: m.id, ok: true, result: await this.media(ws, m) });
      } catch (e) {
        if (!(e instanceof Refused)) console.error('media:', m.op, /** @type {Error} */ (e).message);
        this.send(ws, { t: 'rpc', id: m.id, ok: false, error: e instanceof Refused ? e.message : 'failed' });
      }
      return;
    }
    const boss = seat.role !== 'guest';
    const other = () => this.seats().find((s) => s.seat.id === m.id);
    switch (m.t) {
      case 'on': {
        const on = { ...seat.on };
        for (const k of ['audio', 'video', 'screen']) if (typeof m.on?.[k] === 'boolean') on[k] = m.on[k];
        this.change(ws, { on });
        return this.tellPeople();
      }
      case 'hand':
        this.change(ws, { hand: m.up ? seat.hand || Date.now() : 0 });
        return this.tellPeople();
      case 'chat': {
        const body = text(m.text, 2000);
        if (body) this.tell({ t: 'chat', message: { ...this.write('chat', seat, body), from: seat.person || seat.id, sender: seat.id } });
        return;
      }
      case 'say':
        return this.say(seat, text(m.text, 2000));
      case 'notes':
        if (!boss) return;
        this.keep({ notes: !!m.on });
        return this.tellRoom();
      case 'lobby':
        if (!boss) return;
        this.keep({ lobby: !!m.on });
        this.tellRoom();
        if (!m.on) for (const s of this.seats()) if (!s.seat.in) await this.enter(s.ws);
        return;
      case 'admit': {
        const s = boss && other();
        if (!s || s.seat.in) return;
        if (m.yes) return this.enter(s.ws);
        return this.drop(s.ws, 'refused');
      }
      case 'mute': {
        const s = boss && other();
        if (s) this.send(s.ws, { t: 'mute', by: seat.name });
        return;
      }
      case 'remove': {
        const s = boss && other();
        // Colleagues are signed in: they would come straight back.
        if (!s || s.seat.role !== 'guest') return;
        for (const [k, p] of this.ctx.storage.kv.list({ prefix: 'key:' })) if (p.id === s.seat.id) this.ctx.storage.kv.delete(k);
        return this.drop(s.ws, 'removed');
      }
      case 'end':
        if (seat.role === 'host' || (boss && !this.inside().some((s) => s.seat.role === 'host'))) this.end();
        return;
    }
  }

  /** @param {'line' | 'chat'} kind @param {Person} who @param {string} body */
  write(kind, who, body) {
    const at = Date.now();
    const { id } = this.sql.exec('INSERT INTO log (session, kind, person, name, text, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', this.meta.session, kind, who.person || who.id, who.name, body, at).one();
    return { id, name: who.name, text: body, at };
  }
  /** Something somebody said. @param {Person} who @param {string} body */
  say(who, body) {
    if (!body || !this.meta.notes) return;
    this.write('line', who, body);
    this.tell({ t: 'line', id: who.id, name: who.name, text: body });
  }

  /** May this key send a sentence to write down? @param {string} key @returns {boolean} */
  speaks(key) {
    const p = this.holder(key);
    return !!p && this.meta.notes && this.inside().some((s) => s.seat.id === p.id);
  }
  /** @param {string} key @param {string} body */
  said(key, body) {
    const p = this.holder(key);
    if (p) this.say(p, text(body, 2000));
  }

  /* -------------------------------------------------- sound and pictures */

  /** @param {string} path @param {any} [body] @param {string} [method] @returns {Promise<any>} */
  async sfu(path, body, method = 'POST') {
    const { SFU_URL, SFU_APP, SFU_SECRET } = this.env;
    const r = await fetch(`${SFU_URL || 'https://rtc.live.cloudflare.com/v1'}/apps/${SFU_APP}/sessions/${path}`, {
      method, signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${SFU_SECRET}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    /** @type {any} */
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.errorCode) throw new Error(`${r.status} ${data.errorCode || ''} ${data.errorDescription || ''}`);
    return data;
  }

  /**
   * One step of the connection of a browser. It has two: `pub` sends, `sub` receives.
   * The browser never names a Cloudflare session: it asks for "the video of this person".
   * @param {WebSocket} ws @param {any} m
   */
  async media(ws, m) {
    const seat = () => /** @type {Seat} */ (ws.deserializeAttachment() || fail('gone'));
    const fail = (/** @type {string} */ code) => {
      throw new Refused(code);
    };
    const sdp = m.sdp && { type: m.sdp.type === 'answer' ? 'answer' : 'offer', sdp: String(m.sdp.sdp || '') };
    const which = m.which === 'sub' ? 'sub' : 'pub';
    switch (m.op) {
      case 'open': {
        const { sessionId } = await this.sfu('new');
        seat();
        this.change(ws, { [which]: sessionId, ...(which === 'pub' ? { tracks: {} } : {}) });
        if (which === 'pub') this.tellPeople();
        return {};
      }
      case 'publish': {
        const mine = seat();
        if (!mine.pub) fail('no_session');
        const wanted = (Array.isArray(m.tracks) ? m.tracks : []).filter((/** @type {any} */ t) => KINDS.includes(t?.kind)).slice(0, 4);
        const tracks = wanted.map((/** @type {any} */ t) => ({ kind: t.kind, mid: String(t.mid), name: `${t.kind}-${random().slice(0, 8)}` }));
        const r = await this.sfu(`${mine.pub}/tracks/new`, { sessionDescription: sdp, tracks: tracks.map((t) => ({ location: 'local', mid: t.mid, trackName: t.name })) });
        const bad = (r.tracks || []).find((/** @type {any} */ t) => t.errorCode);
        if (bad) throw new Error(`publish ${bad.errorCode} ${bad.errorDescription || ''}`);
        this.change(ws, { tracks: { ...seat().tracks, ...Object.fromEntries(tracks.map((t) => [t.kind, { name: t.name, live: false }])) } });
        return { sdp: r.sessionDescription };
      }
      // The media has started to flow: the others may ask for it.
      case 'live': {
        const tracks = { ...seat().tracks };
        for (const k of KINDS) if (tracks[k]) tracks[k] = { ...tracks[k], live: true };
        this.change(ws, { tracks });
        this.tellPeople();
        return {};
      }
      case 'unpublish': {
        const mine = seat();
        const tracks = { ...mine.tracks };
        for (const k of KINDS) if (m.kinds?.includes(k)) delete tracks[k];
        this.change(ws, { tracks });
        this.tellPeople();
        const r = await this.sfu(`${mine.pub}/tracks/close`, { tracks: (m.mids || []).slice(0, 4).map((/** @type {any} */ mid) => ({ mid: String(mid) })), sessionDescription: sdp, force: false }, 'PUT');
        return { sdp: r.sessionDescription };
      }
      case 'pull': {
        const mine = seat();
        if (!mine.sub) fail('no_session');
        const people = this.inside();
        /** @type {any[]} */
        const asked = [];
        for (const w of (Array.isArray(m.tracks) ? m.tracks : []).slice(0, 40)) {
          const from = people.find((s) => s.seat.id === w?.id)?.seat;
          const track = from && KINDS.includes(w.kind) ? from.tracks[w.kind] : null;
          if (!from || !track || track.name !== w.name) continue;
          asked.push({ id: from.id, kind: w.kind, name: track.name, sfu: { location: 'remote', sessionId: from.pub, trackName: track.name, ...(w.kind === 'video' ? { simulcast: this.layer(w.big) } : {}) } });
        }
        if (!asked.length) return { tracks: [] };
        const r = await this.sfu(`${mine.sub}/tracks/new`, { tracks: asked.map((a) => a.sfu) });
        const tracks = asked.map((a) => {
          const t = (r.tracks || []).find((/** @type {any} */ x) => x.trackName === a.name) || {};
          return { id: a.id, kind: a.kind, name: a.name, mid: t.errorCode ? null : t.mid ?? null, error: t.errorCode || '' };
        });
        return { tracks, sdp: r.requiresImmediateRenegotiation ? r.sessionDescription : undefined };
      }
      case 'answer':
        await this.sfu(`${seat()[which]}/renegotiate`, { sessionDescription: sdp }, 'PUT');
        return {};
      case 'drop':
        await this.sfu(`${seat().sub}/tracks/close`, { tracks: (m.mids || []).slice(0, 60).map((/** @type {any} */ mid) => ({ mid: String(mid) })), force: true }, 'PUT');
        return {};
      // The size of a picture on the screen has changed.
      case 'size':
        return { tracks: (await this.sfu(`${seat().sub}/tracks/update`, { tracks: (m.tracks || []).slice(0, 40).map((/** @type {any} */ t) => ({ mid: String(t.mid), simulcast: this.layer(t.big) })) }, 'PUT')).tracks };
    }
    return fail('unknown');
  }

  /** "a" is the full picture, "b" the small one. The page chooses: Cloudflare's own choice ("asciibetical") stays on "b" for minutes on a good connection. @param {unknown} big */
  layer(big) {
    return { preferredRid: big ? 'a' : 'b', priorityOrdering: 'none', ridNotAvailable: 'asciibetical' };
  }
}

/* ============================================================ addresses */

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400' };
const answer = (/** @type {number} */ status, /** @type {any} */ data) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...CORS } });

/** A sentence into text. @param {any} env @param {string} audio base64 WAV @param {string} lang */
async function write(env, audio, lang) {
  const o = lang === 'ar' ? { language: 'ar', initial_prompt: VOICE_HINT } : ['fr', 'en'].includes(lang) ? { language: lang } : {};
  const r = await env.AI.run(VOICE_MODEL, { audio, vad_filter: true, ...o });
  const said = String(r?.text || '').replace(/\s+/g, ' ').trim();
  return MADE_UP.test(said) || said === VOICE_HINT ? '' : said;
}

export default {
  /** @param {Request} request @param {any} env */
  async fetch(request, env) {
    const url = new URL(request.url);
    const [, code, action] = /^\/rooms\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/(\w+)$/.exec(url.pathname) || [];
    if (!code) return answer(404, { error: 'not_found' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const room = env.ROOM.getByName(code);
    if (action === 'ws') {
      if (request.headers.get('upgrade') !== 'websocket') return answer(426, { error: 'websocket_expected' });
      return room.fetch(request);
    }
    if (request.method !== 'POST') return answer(405, { error: 'method_not_allowed' });
    const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');

    if (action === 'voice') {
      if (Number(request.headers.get('content-length')) > MAX_VOICE) return answer(413, { error: 'too_large' });
      if (!(await room.speaks(token))) return answer(403, { error: 'forbidden' });
      const audio = await request.text();
      if (audio.length > MAX_VOICE) return answer(413, { error: 'too_large' });
      try {
        const said = await write(env, audio, url.searchParams.get('lang') || '');
        if (said) await room.said(token, said);
        return answer(200, { text: said });
      } catch (e) {
        const message = String(/** @type {any} */ (e)?.message || e);
        const spent = /daily free allocation|3036/i.test(message);
        console.error('voice:', message.slice(0, 200));
        return answer(spent ? 429 : 502, { error: spent ? 'quota' : 'failed' });
      }
    }

    try {
      if (!(await fromSite(token, env))) return answer(401, { error: 'unauthorized' });
    } catch {
      return answer(503, { error: 'identity_unavailable' });
    }
    /** @type {any} */
    const input = await request.json().catch(() => ({}));
    if (action === 'ticket') return answer(200, await room.ticket(input || {}));
    if (action === 'live') return answer(200, await room.live());
    if (action === 'notes') return answer(200, await room.notes(Number(input?.session) || 0));
    if (action === 'end') {
      await room.end();
      return answer(200, { ok: true });
    }
    return answer(404, { error: 'not_found' });
  },
};
