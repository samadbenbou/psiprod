// @ts-check
/**
 * The PSIPROD Google account (one for the whole team, connected by a calendar administrator).
 *   - Video calls: a Google Meet of that account, when somebody asks for one (the usual link is PSIPROD Meet, meet.js).
 *     Each one needs an event in its Google Calendar, which follows the PSIPROD event when it is changed or deleted
 *     (syncGoogleEvents).
 *   - Google calendars: the chosen ones are shown as read-only layers (kind "google"), read again every 5 minutes.
 * Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, see docs/VERCEL-SETUP.md. Tokens are stored encrypted.
 */
import crypto from 'node:crypto';
import { one, query, rows } from './db.js';
import { fail, str } from './http.js';
import { seal, unseal } from './security.js';
import { DAY, DEFAULT_TZ, MINUTE, isTimeZone, utcToWall, wallMs } from './calendar-time.js';

const SCOPES = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly'];
const API = 'https://www.googleapis.com/calendar/v3';
const env = (/** @type {string} */ k) => (process.env[k] || '').trim();
const enc = encodeURIComponent;

export const googleConfigured = () => !!(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET'));
export const googleAccount = () => one('SELECT account_id, email, error, connected_at FROM cal_google WHERE id = 1');
/** True when new video links can be Google Meet links. */
export async function meetReady() {
  const g = googleConfigured() ? await googleAccount() : null;
  return !!g && !g.error;
}
const redirectUri = (/** @type {string} */ origin) => `${origin}/api/calendar/google/callback`;

/** Error of a Google call, with the HTTP status. */
class GoogleError extends Error {
  /** @param {string} message @param {number} status */
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/* ============================================================ connection */

/** Address of Google's consent page. @param {number} accountId @param {string} origin */
export async function consentUrl(accountId, origin) {
  const state = await seal(JSON.stringify({ a: accountId, o: origin, t: Date.now() + 15 * MINUTE }));
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env('GOOGLE_CLIENT_ID'), redirect_uri: redirectUri(origin), response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent select_account', state,
  })}`;
}

/** @param {Record<string, string>} params */
async function tokenCall(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), ...params }),
  });
  /** @type {any} */
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) throw new GoogleError(str(data.error) || 'token_failed', r.status);
  return data;
}

/**
 * Ends the consent: keeps the tokens and shows the main calendar of the account.
 * @param {{ id: number }} me @param {string} origin @param {Record<string, any>} q query of the callback
 * @returns {Promise<string>} "ok" or an error code
 */
export async function finishConsent(me, origin, q) {
  /** @type {any} */
  let state = null;
  try {
    state = JSON.parse(await unseal(q.state));
  } catch {
    /* handled below */
  }
  // The answer must belong to a request made by this person, on this address, a few minutes ago.
  if (!state || state.a !== me.id || state.o !== origin || state.t < Date.now()) return 'expired';
  if (!q.code) return 'refused';
  try {
    const t = await tokenCall({ grant_type: 'authorization_code', code: str(q.code), redirect_uri: redirectUri(origin) });
    const granted = str(t.scope).split(' ');
    if (!t.refresh_token || !SCOPES.every((s) => granted.includes(s))) return 'permissions';
    const list = await calendarList(t.access_token);
    const main = list.find((c) => c.primary);
    if (!main) return 'failed';
    const before = await googleAccount();
    if (before && before.email !== main.id) await forget();
    await query(
      `INSERT INTO cal_google (id, account_id, email, refresh_token, access_token, expires_at) VALUES (1, $1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET account_id = $1, email = $2, refresh_token = $3, access_token = $4, expires_at = $5, error = '', connected_at = LOCALTIMESTAMP(0)`,
      [me.id, main.id, await seal(t.refresh_token), await seal(t.access_token), Date.now() + (Number(t.expires_in) || 3600) * 1000],
    );
    // Colleagues who reconnect the same account take over its calendars.
    await query(`UPDATE cal_calendars SET account_id = $1 WHERE kind = 'google'`, [me.id]);
    if (!(await one(`SELECT id FROM cal_calendars WHERE kind = 'google' LIMIT 1`))) await chooseCalendars(me.id, [main.id], list);
    return 'ok';
  } catch (e) {
    console.error('PSIPROD Google connection failed:', /** @type {Error} */ (e)?.message);
    return 'failed';
  }
}

async function forget() {
  await query(`DELETE FROM cal_calendars WHERE kind = 'google'`);
  await query('DELETE FROM cal_google_events');
  await query('DELETE FROM cal_google WHERE id = 1');
}

/** Removes the access at Google too. Meet links already sent keep working. */
export async function disconnectGoogle() {
  const g = await one('SELECT refresh_token FROM cal_google WHERE id = 1');
  const token = await unseal(g?.refresh_token);
  if (token) await fetch(`https://oauth2.googleapis.com/revoke?token=${enc(token)}`, { method: 'POST', signal: AbortSignal.timeout(8000) }).catch(() => {});
  await forget();
}

/** A valid access token, or null when no account is connected. @param {boolean} [renew] */
async function accessToken(renew = false) {
  if (!googleConfigured()) return null;
  const g = await one('SELECT refresh_token, access_token, expires_at FROM cal_google WHERE id = 1');
  if (!g) return null;
  if (!renew && Number(g.expires_at) > Date.now() + MINUTE) {
    const kept = await unseal(g.access_token);
    if (kept) return kept;
  }
  try {
    const t = await tokenCall({ grant_type: 'refresh_token', refresh_token: await unseal(g.refresh_token) });
    await query(`UPDATE cal_google SET access_token = $1, expires_at = $2, error = '' WHERE id = 1`, [await seal(t.access_token), Date.now() + (Number(t.expires_in) || 3600) * 1000]);
    return /** @type {string} */ (t.access_token);
  } catch (e) {
    // The access was removed at Google, or it expired: somebody has to connect again.
    if (/** @type {GoogleError} */ (e).message === 'invalid_grant') await query(`UPDATE cal_google SET error = 'reconnect' WHERE id = 1`);
    throw e;
  }
}

/** @param {string} path @param {{ method?: string, body?: unknown, token?: string }} [o] @returns {Promise<any>} null when no account is connected */
async function google(path, o = {}) {
  for (let i = 0; ; i++) {
    const token = o.token || (await accessToken(i > 0));
    if (!token) return null;
    const r = await fetch(`${API}${path}`, {
      method: o.method || 'GET', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${token}`, ...(o.body ? { 'Content-Type': 'application/json' } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined,
    });
    if (r.status === 204) return {};
    /** @type {any} */
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    if (r.status === 401 && !o.token && i === 0) continue;
    throw new GoogleError(str(data?.error?.errors?.[0]?.reason || data?.error?.message) || 'google_failed', r.status);
  }
}

/* ============================================================ Google calendars shown here */

/** @typedef {{ id: string, name: string, color: string, primary: boolean }} Listed */

/** @param {string} [token] @returns {Promise<Listed[]>} */
async function calendarList(token) {
  const r = await google('/users/me/calendarList?maxResults=250&minAccessRole=reader', { token });
  return (r?.items || []).map((/** @type {any} */ c) => ({ id: str(c.id), name: str(c.summaryOverride || c.summary), color: /^#[0-9a-f]{6}$/i.test(str(c.backgroundColor)) ? c.backgroundColor : '#257de0', primary: !!c.primary }));
}

/** Calendars of the account, with the ones shown here. */
export async function googleCalendars() {
  const shown = new Set((await rows(`SELECT google_id FROM cal_calendars WHERE kind = 'google'`)).map((k) => k.google_id));
  try {
    return (await calendarList()).map((c) => ({ ...c, shown: shown.has(c.id) }));
  } catch {
    return fail(502, 'google_failed');
  }
}

/** @param {number} accountId owner of the layers @param {string[]} wanted Google calendar ids @param {Listed[]} [known] */
export async function chooseCalendars(accountId, wanted, known) {
  const list = (known || (await googleCalendars())).filter((c) => wanted.includes(c.id)).slice(0, 20);
  await query(`DELETE FROM cal_calendars WHERE kind = 'google' AND NOT (google_id = ANY($1))`, [list.map((c) => c.id)]);
  for (const c of list) {
    await query(`INSERT INTO cal_calendars (account_id, name, color, kind, google_id) VALUES ($1, $2, $3, 'google', $4) ON CONFLICT DO NOTHING`, [accountId, [...(c.primary ? 'Google Calendar' : c.name || 'Google')].slice(0, 120).join(''), c.primary ? '#0f9d8a' : c.color, c.id]);
  }
  await syncGoogle(true);
}

/** One Google event -> the shape of an external event. @param {any} e @param {string} zone */
function fromGoogle(e, zone) {
  const all_day = !!e.start?.date;
  const tz = isTimeZone(e.start?.timeZone) ? e.start.timeZone : zone;
  const wall = (/** @type {any} */ t) => (all_day ? `${t.date}T00:00:00` : utcToWall(Date.parse(t.dateTime), tz));
  return {
    start: wall(e.start), end: wall(e.end), tz, all_day, rrule: null, exdates: [], title: str(e.summary), description: str(e.description).slice(0, 8000), location: str(e.location), video_url: str(e.hangoutLink), link: str(e.htmlLink),
    busy: e.transparency !== 'transparent', cancelled: false,
  };
}

/**
 * Reads the Google calendars again when the copy is older than 5 minutes (or now, with force): from 60 days ago to
 * a year ahead, every occurrence on its own. The last good copy stays when Google does not answer.
 * @param {boolean} [force]
 */
export async function syncGoogle(force = false) {
  if (!googleConfigured()) return;
  const list = await rows(`SELECT id, google_id FROM cal_calendars WHERE kind = 'google' AND ($1 OR ics_synced_at IS NULL OR ics_synced_at < (now() AT TIME ZONE 'utc') - INTERVAL '5 minutes')`, [force]);
  await Promise.all(
    list.map(async (k) => {
      try {
        const q = { singleEvents: 'true', maxResults: '2500', timeMin: new Date(Date.now() - 60 * DAY).toISOString(), timeMax: new Date(Date.now() + 365 * DAY).toISOString() };
        /** @type {any[]} */
        const events = [];
        let page = '';
        for (let i = 0; i < 4; i++) {
          const r = await google(`/calendars/${enc(k.google_id)}/events?${new URLSearchParams({ ...q, ...(page ? { pageToken: page } : {}) })}`);
          if (!r) return;
          for (const e of r.items || []) {
            // Events made by PSIPROD for a Meet link are already in the calendar.
            if (e.status === 'cancelled' || !e.start || !e.end || e.extendedProperties?.private?.psiprod) continue;
            events.push(fromGoogle(e, isTimeZone(r.timeZone) ? r.timeZone : DEFAULT_TZ));
          }
          page = r.nextPageToken;
          if (!page) break;
        }
        await query(`UPDATE cal_calendars SET ics_data = $2, ics_synced_at = (now() AT TIME ZONE 'utc'), ics_error = '' WHERE id = $1`, [k.id, JSON.stringify(events).replace(/\\u0000/g, '')]);
      } catch (e) {
        await query(`UPDATE cal_calendars SET ics_error = $2, ics_synced_at = (now() AT TIME ZONE 'utc') WHERE id = $1`, [k.id, str(/** @type {Error} */ (e)?.message).slice(0, 60) || 'failed']);
      }
    }),
  );
}

/* ============================================================ Google Meet */

/** The PSIPROD event as Google keeps it. Guests are not sent, so Google never writes to them. @param {any} e cal_events row */
function toGoogle(e) {
  const at = (/** @type {string} */ utc, /** @type {string} */ wall) => (e.all_day ? { date: wall.slice(0, 10) } : { dateTime: `${utc.replace(' ', 'T')}Z`, timeZone: e.timezone });
  /** @type {string[]} */
  const recurrence = [];
  if (e.rrule) {
    recurrence.push(`RRULE:${e.rrule}`);
    const skip = /** @type {string[]} */ (JSON.parse(e.exdates || '[]')).map((d) => d.replace(/[-:]/g, ''));
    if (skip.length) recurrence.push(e.all_day ? `EXDATE;VALUE=DATE:${skip.map((d) => d.slice(0, 8)).join(',')}` : `EXDATE;TZID=${e.timezone}:${skip.join(',')}`);
  }
  return {
    summary: e.is_private ? 'PSIPROD' : e.title, description: e.is_private ? '' : e.description || '', location: e.is_private ? '' : e.location || '',
    start: at(e.start_at, e.start_wall), end: at(e.end_at, e.end_wall), recurrence, extendedProperties: { private: { psiprod: '1' } },
  };
}
const hashOf = (/** @type {unknown} */ v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 32);
const PRIMARY = '/calendars/primary/events';

/**
 * Replaces the automatic video link of a new event by a Google Meet. Without a connected account, or when Google does
 * not answer, the event keeps the link it has.
 * @param {any} row cal_events row, changed in place
 */
export async function useMeet(row) {
  try {
    if (!googleConfigured() || !(await googleAccount())) return row;
    const body = toGoogle(row);
    let e = await google(`${PRIMARY}?conferenceDataVersion=1&sendUpdates=none`, { method: 'POST', body: { ...body, conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } } });
    // Google may need a moment to make the call.
    for (let i = 0; i < 4 && e?.id && !e.hangoutLink; i++) {
      await new Promise((r) => setTimeout(r, 400));
      e = await google(`${PRIMARY}/${enc(e.id)}`);
    }
    if (!e?.id) return row;
    if (!/^https:\/\/meet\.google\.com\//.test(str(e.hangoutLink))) {
      await google(`${PRIMARY}/${enc(e.id)}?sendUpdates=none`, { method: 'DELETE' });
      return row;
    }
    await query('INSERT INTO cal_google_events (google_event_id, event_id, meet_url, hash) VALUES ($1, $2, $3, $4)', [e.id, row.id, e.hangoutLink, hashOf(body)]);
    await query('UPDATE cal_events SET video_url = $2 WHERE id = $1', [row.id, e.hangoutLink]);
    row.video_url = e.hangoutLink;
  } catch (e) {
    console.error('PSIPROD Google Meet failed:', /** @type {Error} */ (e)?.message);
  }
  return row;
}

/**
 * Makes the Google events that carry a Meet link match the PSIPROD events: moved, renamed, deleted, or one occurrence
 * changed on its own (it keeps the link of its series). What fails is tried again at the next call.
 * @param {<T>(name: string, fn: () => Promise<T>) => Promise<T>} lock
 */
export async function syncGoogleEvents(lock) {
  if (!googleConfigured() || !(await googleAccount())) return;
  await lock('google', async () => {
    const quiet = (/** @type {Promise<any>} */ p) => p.then(() => true, (/** @type {GoogleError} */ e) => e.status === 404 || e.status === 410);
    for (const g of await rows(`SELECT g.google_event_id FROM cal_google_events g LEFT JOIN cal_events e ON e.id = g.event_id WHERE e.id IS NULL OR e.status = 'cancelled' OR e.video_url <> g.meet_url LIMIT 50`)) {
      if (await quiet(google(`${PRIMARY}/${enc(g.google_event_id)}?sendUpdates=none`, { method: 'DELETE' }))) await query('DELETE FROM cal_google_events WHERE google_event_id = $1', [g.google_event_id]);
    }
    const open = `e.status <> 'cancelled' AND (e.end_at > (now() AT TIME ZONE 'utc') - INTERVAL '1 day' OR (e.rrule IS NOT NULL AND (e.series_end IS NULL OR e.series_end > (now() AT TIME ZONE 'utc'))))`;
    for (const e of await rows(`SELECT e.*, g.google_event_id, g.hash FROM cal_google_events g JOIN cal_events e ON e.id = g.event_id WHERE ${open}`)) {
      const body = toGoogle(e);
      if (hashOf(body) === e.hash) continue;
      if (await quiet(google(`${PRIMARY}/${enc(e.google_event_id)}?sendUpdates=none`, { method: 'PATCH', body }))) await query('UPDATE cal_google_events SET hash = $2 WHERE google_event_id = $1', [e.google_event_id, hashOf(body)]);
    }
    for (const e of await rows(`SELECT e.* FROM cal_events e WHERE ${open} AND e.video_url IN (SELECT meet_url FROM cal_google_events) AND NOT EXISTS (SELECT 1 FROM cal_google_events g WHERE g.event_id = e.id) LIMIT 20`)) {
      const body = toGoogle(e);
      const made = await google(`${PRIMARY}?sendUpdates=none`, { method: 'POST', body: { ...body, location: body.location || e.video_url } }).catch(() => null);
      if (made?.id) await query('INSERT INTO cal_google_events (google_event_id, event_id, meet_url, hash) VALUES ($1, $2, $3, $4)', [made.id, e.id, e.video_url, hashOf(body)]);
    }
  });
}
