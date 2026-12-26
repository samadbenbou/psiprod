// @ts-check
/**
 * Social networks: PSIPROD's accounts, posts written once and published on several networks, now or at a chosen time.
 * What is said to each network is in social-networks.js, or in social-zernio.js for the accounts connected through Zernio.
 *
 *   admin   GET    /api/admin/social                       { rules, clients, accounts, posts, groups, providers, connect }. client_id: whose account or post it is, null for PSIPROD
 *           GET    /api/admin/social/posts/:id             one post (also moves the queue on)
 *           POST   /api/admin/social/posts                 { client_id, title, body, media[], options, accounts[], when: 'draft' | 'now' | ms, auto? }; `auto`: saved while writing, only a draft
 *           PUT    /api/admin/social/posts/:id             same, while nothing is published
 *           DELETE /api/admin/social/posts/:id             removed here only, never at the network
 *           POST   /api/admin/social/posts/:id/retry       the networks that failed, again
 *           POST   /api/admin/social/groups                { name, hashtags[] }: hashtags used together, saved again under the same name
 *           DELETE /api/admin/social/groups/:id
 *           GET    /api/admin/social/results               likes, comments, shares, views and followers, read again every hour
 *           POST   /api/admin/social/connect/:provider     { direct?, app?, client_id }: { url, state? }, consent page of the network. `direct`: with PSIPROD's own app instead of Zernio. `state`: kept by the page for the end. `app`: the sign-in opens beside the app
 *           POST   /api/admin/social/connect/app           { provider, id, secret, config? }: the keys of PSIPROD's own app at a network, administrators only; never sent back
 *           POST   /api/admin/social/connect/key           { key }: Zernio's key, administrators only; never sent back
 *           POST   /api/admin/social/connect/finish        { code, state, wait? }: { accounts } to choose from, or { pending } with `wait` while the person signs in beside the app
 *           POST   /api/admin/social/clients               { name }: a client PSIPROD publishes for; PUT and DELETE /clients/:id. Deleting needs its accounts removed first, and takes its posts
 *           PUT    /api/admin/social/accounts              { keep: [id] }: the ones to use, the other new ones are forgotten
 *           DELETE /api/admin/social/accounts/:id
 *   public  POST   /api/social/answer                      { state, code }: what the network answered in the browser beside the app, which signs nobody in here
 *           POST   /api/social/due                         publishes what is due: { next } (ms) is when to ask again
 *
 * Nothing runs on its own on Vercel: the Worker "psiprod-clock" (cloudflare/clock-worker.js) calls /api/social/due when
 * the next post is due. The open admin does the same, so a post still leaves if the Worker is off.
 */
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { logActivity } from './activity.js';
import { one, query, rows } from './db.js';
import { HttpError, fail, jsonBody, originOf, sendJson, str } from './http.js';
import { pushToAdmins } from './push.js';
import { can } from './roles.js';
import { seal, unseal } from './security.js';
import { NetworkError, PROVIDERS, RULES, accountToday, accountsOf, byHand, checkMeta, configured, consentUrl, forNetwork, isProvider, problemOf, publish, renew, resultsOf, useApps } from './social-networks.js';
import { connectedAccounts, connecting, disconnect, isZernio, openConnection, publishZernio, resultsZernio, saveKey, todayZernio, zernioOn } from './social-zernio.js';

/** @typedef {import('./social-networks.js').Network} Network */
/** @typedef {import('./social-networks.js').Provider} Provider */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Longer than a function can live: whoever held the work is gone. */
const HELD = 6 * MINUTE;
const MAX_AHEAD = 365 * 24 * HOUR;
const CLOCK = 'https://psiprod-clock.shy-sound-d094.workers.dev';

const clip = (/** @type {unknown} */ s, /** @type {number} */ n) => [...str(s)].slice(0, n).join('');
const json = (/** @type {unknown} */ s, /** @type {any} */ or) => {
  try {
    return JSON.parse(str(s)) ?? or;
  } catch {
    return or;
  }
};

/** What each network accepts here: Zernio also adds the first comment on YouTube and LinkedIn, but only on its own accounts. @param {boolean} zernio @param {{ network: string, direct: boolean }[]} accounts */
const rulesNow = (zernio, accounts) => {
  const comment = (/** @type {string} */ n) => zernio && !accounts.some((a) => a.network === n && a.direct);
  return { ...RULES, youtube: { ...RULES.youtube, comment: comment('youtube') }, linkedin: { ...RULES.linkedin, comment: comment('linkedin') } };
};

/** The keys of PSIPROD's own apps, kept encrypted. */
const appsKept = async () => json(await unseal((await one(`SELECT value FROM meta WHERE "key" = 'social_apps'`))?.value), {});
/** Before anything is said to a network: another copy of this function may have changed the keys. */
const readApps = async () => useApps(await appsKept());

/** Marks a sign-in opened beside the app: the website's page then hands the answer back instead of using it. */
const BESIDE = 'app.';
const answerId = (/** @type {string} */ state) => crypto.createHash('sha256').update(state).digest('hex');

/* ============================================================ accounts */

/** An account with a token that works now. @param {any} row social_accounts */
async function opened(row) {
  let access = await unseal(row.token);
  if (Number(row.expires_at) && Number(row.expires_at) < Date.now() + 5 * MINUTE) {
    const t = await renew(row.network, await unseal(row.refresh_token));
    access = t.access;
    // The same sign-in can serve several accounts (LinkedIn pages): each keeps its own copy.
    await query('UPDATE social_accounts SET token = $2, refresh_token = $3, expires_at = $4 WHERE id = $1', [row.id, await seal(t.access), t.refresh ? await seal(t.refresh) : '', t.expires_at]);
  }
  if (!access) throw new NetworkError('expired', { reconnect: true });
  return { network: /** @type {Network} */ (row.network), external_id: str(row.external_id), token: access };
}

/** @param {any} a */
const accountOut = (a) => ({
  id: a.id, client_id: a.client_id, network: a.network, name: a.name, handle: a.handle, avatar: a.avatar, followers: a.followers, connected_by: a.connected_by, connected_at: a.connected_at,
  // Without a way to renew it, the day the access ends is known: LinkedIn, 60 days.
  ends_at: !a.refresh_token && Number(a.expires_at) ? Number(a.expires_at) : null, status: a.status === 'ok' && !a.refresh_token && Number(a.expires_at) && Number(a.expires_at) < Date.now() ? 'reconnect' : a.status,
});
const accountsAll = async () => Promise.all((await rows(`SELECT * FROM social_accounts WHERE status <> 'new' ORDER BY network, name, id`)).map(async (a) => ({ ...accountOut(a), direct: !isZernio(await unseal(a.token)) })));

const clientsAll = () => rows('SELECT id, name FROM social_clients ORDER BY LOWER(name), id');
/** The client named in a request, null for PSIPROD itself. @param {unknown} v @returns {Promise<number | null>} */
async function clientOf(v) {
  if (v === null || v === undefined || v === '') return null;
  const id = Number(v);
  if (!Number.isInteger(id) || !(await one('SELECT 1 AS found FROM social_clients WHERE id = $1', [id]))) fail(422, 'social_client_gone');
  return id;
}

/** @param {import('node:http').IncomingMessage} req */
const redirectUri = (req) => `${originOf(req)}/admin/social/connect`;

/** @type {Record<string, string>} */
const CONNECT_ERRORS = { permissions: 'social_permissions', zernio_refused: 'social_refused', zernio_expired: 'social_expired', zernio_limit: 'social_zernio_limit', zernio_key: 'social_zernio_key' };

/** Forgets the accounts this person signed in with but did not choose, and those nobody chose for a day. @param {{ name: string }} me @param {number[]} [but] */
async function forgetUnchosen(me, but = []) {
  const left = await rows(`SELECT id, token FROM social_accounts WHERE status = 'new' AND (connected_by = $1 OR connected_at < LOCALTIMESTAMP(0) - INTERVAL '1 day') AND NOT (id = ANY($2))`, [clip(me.name, 120), but]);
  for (const a of left) {
    const token = await unseal(a.token);
    try {
      if (isZernio(token)) await disconnect(token);
      await query(`DELETE FROM social_accounts WHERE id = $1 AND status = 'new'`, [a.id]);
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      // Stays hidden, and is closed the next time.
      console.error('PSIPROD Zernio account not closed:', e.message);
    }
  }
}

/** @param {{ id: number, name: string }} me @param {import('node:http').IncomingMessage} req @param {Record<string, any>} input */
async function finishConnect(me, req, input) {
  /** @type {any} */
  const beside = str(input.state).startsWith(BESIDE);
  const state = json(await unseal(beside ? str(input.state).slice(BESIDE.length) : input.state), null);
  // The answer must belong to a request made by this person, on this address, a few minutes ago.
  if (!state || state.u !== me.id || state.r !== redirectUri(req) || state.t < Date.now()) fail(422, 'social_expired');
  const zernio = state.p === 'zernio';
  let code = str(input.code);
  if (beside && !code) {
    const a = await one('DELETE FROM social_answers WHERE id = $1 RETURNING answer', [answerId(input.state)]);
    if (!a) return { pending: true };
    code = await unseal(a.answer);
  }
  if (!zernio && !code) fail(422, 'social_refused');
  let found;
  try {
    if (zernio && input.wait && (await connecting(state.c))) return { pending: true };
    found = zernio ? await connectedAccounts(state.c) : await accountsOf(state.p, code, state.r);
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    console.error('PSIPROD social connection failed:', state.p, e.message);
    return fail(422, CONNECT_ERRORS[e.message] || 'social_failed', { detail: clip(e.message, 200) });
  }
  if (zernio) found = found.filter((f) => Object.hasOwn(RULES, f.network));
  if (!found.length) fail(422, 'social_nothing');
  const client = await clientOf(state.k);
  const ids = [];
  /** Accounts that no longer go through Zernio, where they would still be counted. */
  const left = [];
  for (const f of found) {
    const before = zernio ? '' : await unseal((await one('SELECT token FROM social_accounts WHERE network = $1 AND external_id = $2', [f.network, clip(f.external_id, 190)]))?.token);
    if (isZernio(before)) left.push(before);
    const r = await query(
      `INSERT INTO social_accounts (network, external_id, name, handle, avatar, followers, token, refresh_token, expires_at, status, connected_by, client_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'new',$10,$11)
       ON CONFLICT (network, external_id) DO UPDATE SET name = EXCLUDED.name, handle = EXCLUDED.handle, avatar = EXCLUDED.avatar, followers = EXCLUDED.followers, token = EXCLUDED.token,
         refresh_token = EXCLUDED.refresh_token, expires_at = EXCLUDED.expires_at, status = CASE WHEN social_accounts.status = 'new' THEN 'new' ELSE 'ok' END,
         client_id = CASE WHEN social_accounts.status = 'new' THEN EXCLUDED.client_id ELSE social_accounts.client_id END, connected_by = EXCLUDED.connected_by, connected_at = LOCALTIMESTAMP(0) RETURNING id`,
      [f.network, clip(f.external_id, 190), clip(f.name, 190), clip(f.handle, 190), f.avatar, f.followers, await seal(f.tokens.access), f.tokens.refresh ? await seal(f.tokens.refresh) : '', f.tokens.expires_at, clip(me.name, 120), client],
    );
    ids.push(r.rows[0].id);
  }
  await forgetUnchosen(me, ids);
  for (const t of left) await disconnect(t).catch((e) => console.error('PSIPROD Zernio account not closed:', e?.message));
  // New ones wait, unseen, until the person says which to use.
  const accounts = (await rows('SELECT a.*, c.name AS client_name FROM social_accounts a LEFT JOIN social_clients c ON c.id = a.client_id WHERE a.id = ANY($1) ORDER BY a.network, a.name', [ids])).map((a) => ({ ...accountOut(a), is_new: a.status === 'new', client_name: a.client_name || 'PSIPROD' }));
  const again = accounts.filter((a) => !a.is_new);
  if (again.length) await logActivity(me, 'updated', 'social', null, again.map((a) => `${a.network} ${a.name}`).join(', '));
  return { accounts, again: zernio ? '' : `direct.${state.p}` };
}

/* ============================================================ posts */

const POSTS = `SELECT p.*, COALESCE((SELECT json_agg(json_build_object('id', t.id, 'account_id', t.account_id, 'network', t.network, 'name', t.account_name, 'status', t.status, 'permalink', t.permalink, 'error', t.error,
    'likes', t.likes, 'comments', t.comments, 'shares', t.shares, 'views', t.views) ORDER BY t.id) FROM social_targets t WHERE t.post_id = p.id), '[]') AS targets FROM social_posts p`;
/** @type {import('./social-networks.js').Options} */
const NO_OPTIONS = { hashtags: [], texts: {}, stories: [], comment: '', collaborators: [], cover: null, visibility: 'public' };
/** @param {unknown} s @returns {import('./social-networks.js').Options} */
const optionsOf = (s) => ({ ...NO_OPTIONS, ...json(s, {}) });
/** @param {any} p */
const postOut = (p) => ({ ...p, media: json(p.media, []), options: optionsOf(p.options), scheduled_at: p.scheduled_at === null ? null : Number(p.scheduled_at), published_at: p.published_at === null ? null : Number(p.published_at) });
/** @param {number} id */
const postOne = async (id) => {
  const p = await one(`${POSTS} WHERE p.id = $1`, [id]);
  return p ? postOut(p) : fail(404, 'not_found');
};

/** Hashtags without their #, each once. @param {unknown} list */
const hashtagsOf = (list) => {
  const out = new Map();
  for (const t of (Array.isArray(list) ? list : []).slice(0, 60).map((x) => clip(str(x).replace(/[^\p{L}\p{M}\p{N}_]/gu, ''), 100))) if (t && !out.has(t.toLowerCase())) out.set(t.toLowerCase(), t);
  return [...out.values()].slice(0, 30);
};
/** @param {any} m @returns {import('./social-networks.js').Media} */
const mediaOf = (m) => ({ path: clip(m?.path, 500), mime: clip(m?.mime, 60), width: Number(m?.width) || 0, height: Number(m?.height) || 0, alt: clip(m?.alt, 1000).trim(), ...(m?.frame?.path ? { frame: { path: clip(m.frame.path, 500), width: Number(m.frame.width) || 0, height: Number(m.frame.height) || 0 } } : {}) });
/** @param {any} o @returns {import('./social-networks.js').Options} */
function readOptions(o) {
  const networks = /** @type {Network[]} */ (Object.keys(RULES));
  return {
    hashtags: hashtagsOf(o?.hashtags),
    texts: Object.fromEntries(networks.filter((n) => typeof o?.texts?.[n] === 'string').map((n) => [n, clip(o.texts[n], 60000).trim()])),
    stories: networks.filter((n) => RULES[n].story && Array.isArray(o?.stories) && o.stories.includes(n)),
    comment: clip(o?.comment, 2000).trim(),
    collaborators: [...new Set((Array.isArray(o?.collaborators) ? o.collaborators : []).map((/** @type {unknown} */ c) => str(c).replace(/[^\w.]/g, '').slice(0, 30)).filter(Boolean))].slice(0, 3),
    cover: o?.cover?.path ? mediaOf(o.cover) : null,
    visibility: ['unlisted', 'private'].includes(o?.visibility) ? o.visibility : 'public',
  };
}

/** What the form sent, checked against the rules of each network. @param {Record<string, any>} input */
async function readPost(input) {
  /** @type {import('./social-networks.js').Media[]} */
  const media = (Array.isArray(input.media) ? input.media : []).slice(0, 35).map(mediaOf);
  const options = readOptions(input.options);
  const files = [...media, ...media.flatMap((m) => (m.frame ? { ...m.frame, mime: 'image/jpeg' } : [])), ...(options.cover ? [options.cover] : [])];
  // Only files of our own library: this server reads them and sends them to the networks.
  const known = new Set((await rows('SELECT path FROM media WHERE path = ANY($1)', [files.map((m) => m.path)])).map((m) => m.path));
  if (files.some((m) => !known.has(m.path) || !/^(image\/jpeg|video\/(mp4|webm))$/.test(m.mime)) || (options.cover && options.cover.mime !== 'image/jpeg')) fail(422, 'social_file');
  const post = { title: clip(input.title, 100).trim(), body: clip(input.body, 60000).trim(), media, options };
  const ids = (Array.isArray(input.accounts) ? input.accounts : []).map(Number).filter(Boolean);
  const client = await clientOf(input.client_id);
  const accounts = (await rows(`SELECT * FROM social_accounts WHERE id = ANY($1) AND status <> 'new' ORDER BY id`, [ids])).map(accountOut);
  // A client's post never leaves on the account of another.
  if (accounts.some((a) => a.client_id !== client)) fail(422, 'social_other_client');
  const when = input.when === 'now' || input.when === 'draft' ? input.when : Number(input.when);
  if (when !== 'draft') {
    if (!accounts.length) fail(422, 'social_no_account');
    const problems = accounts.map((a) => ({ network: a.network, name: a.name, code: a.status === 'ok' ? problemOf(a.network, post) : 'reconnect' })).filter((x) => x.code);
    if (problems.length) fail(422, 'social_problems', { problems });
    if (when !== 'now' && !(when > Date.now() && when < Date.now() + MAX_AHEAD)) fail(422, 'social_time');
  } else if (!post.body && !post.media.length && !post.title && !options.hashtags.length && !Object.values(options.texts).some(Boolean)) fail(422, 'social_empty');
  return { post, accounts, when, client };
}

/** @param {{ id: number, name: string }} me @param {number | null} id @param {Record<string, any>} input */
async function savePost(me, id, input) {
  const { post, accounts, when, client } = await readPost(input);
  // Saved while writing: never takes back a post that was scheduled or sent meanwhile.
  const auto = !!input.auto && when === 'draft';
  const status = when === 'draft' ? 'draft' : when === 'now' ? 'publishing' : 'scheduled';
  const at = when === 'draft' ? null : when === 'now' ? Date.now() : when;
  const values = [post.title, post.body, JSON.stringify(post.media), status, at];
  const options = JSON.stringify(post.options);
  const targets = JSON.stringify(accounts.map((a) => ({ id: a.id, network: a.network, name: a.name })));
  // One statement: the queue never sees a post without its networks. A post already leaving is not touched.
  const add = `INSERT INTO social_targets (post_id, account_id, network, account_name) SELECT p.id, t.id, t.network, t.name FROM p, json_to_recordset($6::json) AS t(id int, network text, name text)`;
  let saved = id;
  if (id) {
    const r = await query(
      `WITH p AS (UPDATE social_posts SET title = $1, body = $2, media = $3, status = $4, scheduled_at = $5, options = $8, client_id = $10, updated_at = LOCALTIMESTAMP(0) WHERE id = $7 AND status = ANY($9) RETURNING id),
            gone AS (DELETE FROM social_targets WHERE post_id IN (SELECT id FROM p)), added AS (${add}) SELECT id FROM p`,
      [...values, targets, id, options, auto ? ['draft'] : ['draft', 'scheduled', 'failed'], client],
    );
    if (!r.rowCount) fail((await one('SELECT 1 AS found FROM social_posts WHERE id = $1', [id])) ? 409 : 404, 'social_already_out');
  } else {
    const r = await query(`WITH p AS (INSERT INTO social_posts (title, body, media, status, scheduled_at, author_id, author_name, options, client_id) VALUES ($1,$2,$3,$4,$5,$7,$8,$9,$10) RETURNING id), added AS (${add}) SELECT id FROM p`, [...values, targets, me.id, clip(me.name, 120), options, client]);
    saved = r.rows[0].id;
  }
  if (!auto || !id) await logActivity(me, when === 'draft' ? (id ? 'updated' : 'created') : when === 'now' ? 'sent' : 'scheduled', 'social', saved, clip(post.title || post.body, 120));
  if (when === 'now') later();
  else if (when !== 'draft') await wakeAt(/** @type {number} */ (at));
  return postOne(/** @type {number} */ (saved));
}

const groupsAll = async () => (await rows('SELECT id, name, hashtags FROM social_hashtag_groups ORDER BY name, id')).map((g) => ({ ...g, hashtags: json(g.hashtags, []) }));

/* ============================================================ queue */

/** Asks the clock to call /api/social/due at that time. The clock keeps the earliest one. @param {number} at */
async function wakeAt(at) {
  if (process.env.VERCEL_ENV !== 'production') return;
  await fetch(`${CLOCK}/wake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ at }), signal: AbortSignal.timeout(5000) })
    .then((r) => !r.ok && console.error('PSIPROD clock refused:', r.status))
    .catch((e) => console.error('PSIPROD clock not reached:', e?.message));
}

/** Publishes what is due after the answer is sent. */
function later() {
  waitUntil(
    runDue()
      .then((next) => (next ? wakeAt(next) : undefined))
      .catch((e) => console.error('PSIPROD social queue failed:', e?.message)),
  );
}

/** @param {any} t social_targets joined to its post and account */
async function runTarget(t) {
  let step = json(t.step, {});
  const set = (/** @type {Record<string, any>} */ v) => {
    const keys = Object.keys(v);
    return query(`UPDATE social_targets SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [t.id, ...Object.values(v)]);
  };
  const failed = (/** @type {string} */ error) => set({ status: 'failed', error: clip(error, 500), step: '{}', claimed_at: 0 });
  // The run before this one stopped while the network was making the post public: it may be there.
  if (step.sending) return failed('unsure');
  if (!t.token) return failed('account_removed');
  let sending = false;
  try {
    const account = await opened({ ...t, id: t.account_id });
    const post = forNetwork(account.network, { title: t.title, body: t.body, media: json(t.media, []), options: optionsOf(t.options) }, t.account_name);
    /** @type {import('./social-networks.js').Outcome} */
    const out = byHand(account.network, post)
      ? { state: 'inbox', id: '' }
      : isZernio(account.token)
      ? await publishZernio(account, post, step, async (s) => {
          step = s;
          await set({ step: JSON.stringify(s) });
        })
      : await publish(account, post, step, async (s) => {
          sending = true;
          step = s;
          await set({ step: JSON.stringify({ ...s, sending: true }) });
        });
    if (out.state === 'working') {
      if (Date.now() - Number(t.scheduled_at) > 3 * HOUR) return failed(step.key || step.post ? 'unsure' : 'timeout');
      return set({ status: 'working', step: JSON.stringify(out.step), claimed_at: 0, next_at: Date.now() + 20_000 });
    }
    return set({ status: out.state, external_id: clip(out.id, 190), permalink: clip(out.permalink, 500), error: out.note || '', step: '{}', claimed_at: 0 });
  } catch (e) {
    const err = e instanceof NetworkError ? e : null;
    console.error('PSIPROD social post failed:', t.network, err?.status || '', err?.code || '', clip(/** @type {Error} */ (e)?.message, 200));
    if (err?.reconnect) {
      await query(`UPDATE social_accounts SET status = 'reconnect' WHERE id = $1`, [t.account_id]);
      return failed('reconnect');
    }
    const passing = !err || err.message === 'unreachable' || err.status === 429 || err.status >= 500;
    if (sending && passing && err?.status !== 429) return failed('unsure');
    if (passing && t.attempts < 3) return set({ status: 'waiting', attempts: t.attempts + 1, step: JSON.stringify(step), claimed_at: 0, next_at: Date.now() + [1, 5, 15][t.attempts] * MINUTE });
    // Zernio may have received it, even if it never answered.
    return failed(passing && (step.key || step.post) ? 'unsure' : err?.message || 'failed');
  }
}

/** Closes the posts whose networks have all answered, and tells their author. */
async function closePosts() {
  const list = await rows(
    `UPDATE social_posts p SET status = s.status, published_at = CASE WHEN s.status = 'failed' THEN NULL ELSE $1::bigint END
       FROM (SELECT post_id, CASE WHEN bool_and(status <> 'failed') THEN 'done' WHEN bool_or(status <> 'failed') THEN 'partial' ELSE 'failed' END AS status
               FROM social_targets GROUP BY post_id HAVING bool_and(status IN ('published', 'inbox', 'failed'))) s
      WHERE s.post_id = p.id AND p.status = 'publishing' RETURNING p.id, p.title, p.body, p.status, p.author_id`,
    [Date.now()],
  );
  for (const p of list) {
    if (!p.author_id) continue;
    pushToAdmins('social', p.status === 'done' ? 'social_done' : 'social_failed', { name: '', text: clip(p.title || p.body, 140), url: `/admin/social/${p.id}`, tag: `social-${p.id}`, only: p.author_id });
  }
}

/** Publishes what is due. @returns {Promise<number | null>} when to come back (ms) */
export async function runDue() {
  await readApps();
  const now = Date.now();
  await query(`UPDATE social_posts SET status = 'publishing' WHERE status = 'scheduled' AND scheduled_at <= $1`, [now]);
  // Each network of a post is claimed by one run only.
  const claimed = await rows(
    `UPDATE social_targets SET claimed_at = $1 WHERE id IN (
       SELECT t.id FROM social_targets t JOIN social_posts p ON p.id = t.post_id
        WHERE p.status = 'publishing' AND t.status IN ('waiting', 'working') AND t.next_at <= $1 AND t.claimed_at < $2 ORDER BY p.scheduled_at, t.id LIMIT 10 FOR UPDATE OF t SKIP LOCKED) RETURNING id`,
    [now, now - HELD],
  );
  if (claimed.length) {
    const list = await rows(
      `SELECT t.id, t.account_id, t.account_name, t.network, t.step, t.attempts, p.title, p.body, p.media, p.options, p.scheduled_at, a.external_id, a.token, a.refresh_token, a.expires_at
         FROM social_targets t JOIN social_posts p ON p.id = t.post_id LEFT JOIN social_accounts a ON a.id = t.account_id WHERE t.id = ANY($1)`,
      [claimed.map((c) => c.id)],
    );
    await Promise.all(list.map((t) => runTarget(t).catch((e) => console.error('PSIPROD social target failed:', t.id, e?.message))));
  }
  await closePosts();
  const next = await one(
    `SELECT LEAST((SELECT MIN(scheduled_at) FROM social_posts WHERE status = 'scheduled'),
                  (SELECT MIN(GREATEST(t.next_at, CASE WHEN t.claimed_at > 0 THEN t.claimed_at + $1 ELSE 0 END)) FROM social_targets t JOIN social_posts p ON p.id = t.post_id WHERE p.status = 'publishing' AND t.status IN ('waiting', 'working'))) AS at`,
    [HELD],
  );
  return next?.at ? Math.max(Number(next.at), Date.now() + 15_000) : null;
}

let looked = 0;
/** While the admin is open: what is due leaves even if the clock is off. At most twice a minute. */
export function socialTick() {
  if (Date.now() - looked < 30_000) return;
  looked = Date.now();
  waitUntil(
    (async () => {
      const due = await one(
        `SELECT 1 AS yes WHERE EXISTS (SELECT 1 FROM social_posts WHERE status = 'scheduled' AND scheduled_at <= $1) OR EXISTS (SELECT 1 FROM social_posts WHERE status = 'publishing')`,
        [Date.now()],
      );
      if (due) await runDue();
    })().catch((e) => console.error('PSIPROD social queue failed:', e?.message)),
  );
}

/**
 * Called by the clock, without a password: it only publishes what somebody of the team has already scheduled for now.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {string[]} seg @param {string} method
 */
export async function socialPublicRoute(req, res, seg, method) {
  if (seg[1] !== 'due' && seg[1] !== 'answer') fail(404, 'not_found');
  if (method !== 'POST') fail(405, 'method_not_allowed');
  if (seg[1] === 'answer') {
    const input = await jsonBody(req);
    const state = str(input.state);
    const s = state.startsWith(BESIDE) ? json(await unseal(state.slice(BESIDE.length)), null) : null;
    if (!s?.p || s.t < Date.now()) fail(422, 'social_expired');
    // The code is worth nothing without PSIPROD's secret, and only the person who opened the sign-in can collect it.
    await query('DELETE FROM social_answers WHERE at < $1', [Date.now() - HOUR]);
    await query('INSERT INTO social_answers (id, answer, at) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [answerId(state), await seal(clip(input.code, 4000)), Date.now()]);
    return sendJson(res, 200, { ok: true });
  }
  return sendJson(res, 200, { next: await runDue() });
}

/* ============================================================ results */

/** Reads the results again at the networks: posts of the last 60 days, at most once an hour. */
async function readResults() {
  await readApps();
  const now = Date.now();
  const stale = now - HOUR;
  const accounts = await rows(`SELECT * FROM social_accounts WHERE status = 'ok'`);
  const posts = await rows(
    `SELECT t.id, t.account_id, t.external_id FROM social_targets t JOIN social_posts p ON p.id = t.post_id
      WHERE t.status = 'published' AND t.external_id <> '' AND t.stats_at < $1 AND p.published_at > $2 AND (t.network IN ('facebook', 'instagram', 'youtube') OR $3) ORDER BY t.stats_at, t.id DESC LIMIT 60`,
    [stale, now - 60 * 24 * HOUR, await zernioOn()],
  );
  await Promise.all(
    accounts.map(async (row) => {
      const mine = posts.filter((p) => p.account_id === row.id);
      if (!mine.length && Number(row.stats_at) > stale) return;
      try {
        const a = await opened(row);
        if (Number(row.stats_at) <= stale) {
          const today = await (isZernio(a.token) ? todayZernio(a) : accountToday(a));
          await query('UPDATE social_accounts SET stats_at = $2, followers = COALESCE($3, followers), avatar = COALESCE(NULLIF($4, \'\'), avatar) WHERE id = $1', [row.id, now, today?.followers ?? null, today?.avatar ?? '']);
        }
        for (const p of mine) {
          // A post removed at the network keeps its last numbers.
          const r = await (isZernio(a.token) ? resultsZernio(p.external_id) : resultsOf(a, p.external_id)).catch((e) => {
            if (e instanceof NetworkError && e.reconnect) throw e;
            return null;
          });
          await query('UPDATE social_targets SET stats_at = $2, likes = COALESCE($3, likes), comments = COALESCE($4, comments), shares = COALESCE($5, shares), views = COALESCE($6, views) WHERE id = $1', [p.id, now, r?.likes ?? null, r?.comments ?? null, r?.shares ?? null, r?.views ?? null]);
        }
      } catch (e) {
        if (e instanceof NetworkError && e.reconnect) await query(`UPDATE social_accounts SET status = 'reconnect' WHERE id = $1`, [row.id]);
        else console.error('PSIPROD social results failed:', row.network, /** @type {Error} */ (e)?.message);
      }
    }),
  );
}

/* ============================================================ routes */

/**
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req @param {import('node:http').ServerResponse} res
 * @param {{ id: number, name: string, role?: string }} me @param {string[]} seg @param {string} method
 */
export async function socialAdminRoute(req, res, me, seg, method) {
  const part = seg[2] || '';
  const id = /^\d+$/.test(seg[3] || '') ? Number(seg[3]) : null;
  await readApps();

  if (!part && method === 'GET') {
    socialTick();
    const posts = (await rows(`${POSTS} ORDER BY COALESCE(p.published_at, p.scheduled_at, EXTRACT(EPOCH FROM p.updated_at)::bigint * 1000) DESC, p.id DESC LIMIT 300`)).map(postOut);
    const zernio = await zernioOn();
    const accounts = await accountsAll();
    return sendJson(res, 200, {
      rules: rulesNow(zernio, accounts), clients: await clientsAll(), accounts, posts, groups: await groupsAll(), connect: can(me.role, 'socialaccounts'), zernio,
      // First the networks where PSIPROD has its own app, then one sign-in per network through Zernio.
      providers: [
        ...Object.entries(PROVIDERS).map(([k, p]) => ({ id: k, networks: p.networks, direct: true, ready: configured(/** @type {Provider} */ (k)) })),
        ...(zernio ? Object.keys(RULES).map((n) => ({ id: n, networks: [n], direct: false, ready: true })) : []),
      ],
      redirect: redirectUri(req),
    });
  }

  if (part === 'posts') {
    if (method === 'GET' && id) {
      const p = await postOne(id);
      if (p.status === 'publishing' || (p.status === 'scheduled' && /** @type {number} */ (p.scheduled_at) <= Date.now())) later();
      return sendJson(res, 200, { item: p });
    }
    if (method === 'POST' && seg[4] === 'retry' && id) {
      // Not the ones that may already be public: the person looks first, then writes a new post if needed.
      const r = await query(
        `WITH p AS (UPDATE social_posts SET status = 'publishing', scheduled_at = $2 WHERE id = $1 AND status IN ('failed', 'partial') AND EXISTS (SELECT 1 FROM social_targets WHERE post_id = $1 AND status = 'failed' AND error <> 'unsure') RETURNING id)
         UPDATE social_targets SET status = 'waiting', error = '', step = '{}', attempts = 0, claimed_at = 0, next_at = 0 WHERE post_id IN (SELECT id FROM p) AND status = 'failed' AND error <> 'unsure'`,
        [id, Date.now()],
      );
      if (!r.rowCount) fail(409, 'social_already_out');
      later();
      return sendJson(res, 200, { item: await postOne(id) });
    }
    if (method === 'POST' && !seg[3]) return sendJson(res, 201, { item: await savePost(me, null, await jsonBody(req)) });
    if (method === 'PUT' && id) return sendJson(res, 200, { item: await savePost(me, id, await jsonBody(req)) });
    if (method === 'DELETE' && id) {
      const gone = await one(`DELETE FROM social_posts WHERE id = $1 AND status <> 'publishing' RETURNING title, body`, [id]);
      if (!gone) fail(409, 'social_already_out');
      await logActivity(me, 'deleted', 'social', id, clip(gone.title || gone.body, 120));
      return sendJson(res, 200, { ok: true });
    }
  }

  if (part === 'clients') {
    if ((method === 'POST' && !seg[3]) || (method === 'PUT' && id)) {
      const name = clip((await jsonBody(req)).name, 120).trim();
      if (!name) fail(422, 'validation', { field: 'name' });
      const same = await one('SELECT id FROM social_clients WHERE LOWER(name) = LOWER($1) AND id <> $2', [name, id || 0]);
      if (same || name.toLowerCase() === 'psiprod') fail(422, 'social_client_exists');
      const c = await one(id ? 'UPDATE social_clients SET name = $1 WHERE id = $2 RETURNING id, name' : 'INSERT INTO social_clients (name) VALUES ($1) RETURNING id, name', id ? [name, id] : [name]);
      if (!c) fail(404, 'not_found');
      await logActivity(me, id ? 'updated' : 'created', 'social', null, name);
      return sendJson(res, 200, { client: c });
    }
    if (method === 'DELETE' && id) {
      await forgetUnchosen(me);
      if (await one('SELECT 1 AS found FROM social_accounts WHERE client_id = $1', [id])) fail(409, 'social_client_accounts');
      if (await one(`SELECT 1 AS found FROM social_posts WHERE client_id = $1 AND status IN ('scheduled', 'publishing')`, [id])) fail(409, 'social_client_busy');
      const gone = await one('DELETE FROM social_clients WHERE id = $1 RETURNING name', [id]);
      if (!gone) fail(404, 'not_found');
      await logActivity(me, 'deleted', 'social', null, gone.name);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (part === 'groups') {
    if (method === 'POST' && !seg[3]) {
      const input = await jsonBody(req);
      const name = clip(input.name, 60).trim();
      const hashtags = hashtagsOf(input.hashtags);
      if (!name || !hashtags.length) fail(422, 'validation', { field: name ? 'hashtags' : 'name' });
      await query('INSERT INTO social_hashtag_groups (name, hashtags) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET hashtags = EXCLUDED.hashtags', [name, JSON.stringify(hashtags)]);
      return sendJson(res, 200, { groups: await groupsAll() });
    }
    if (method === 'DELETE' && id) {
      await query('DELETE FROM social_hashtag_groups WHERE id = $1', [id]);
      return sendJson(res, 200, { groups: await groupsAll() });
    }
  }

  if (part === 'results' && method === 'GET') {
    await readResults();
    return sendJson(res, 200, { ok: true });
  }

  if (part === 'connect' && method === 'POST') {
    if (seg[3] === 'finish') return sendJson(res, 200, await finishConnect(me, req, await jsonBody(req)));
    if (seg[3] === 'key') {
      if (!can(me.role, 'users')) fail(403, 'forbidden');
      const key = str((await jsonBody(req)).key).trim();
      if (!/^[\x21-\x7e]{10,300}$/.test(key)) fail(422, 'social_zernio_key');
      try {
        await saveKey(key);
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
        console.error('PSIPROD Zernio key refused:', e.status, e.code, clip(e.message, 200));
        fail(422, e.message === 'zernio_key' || e.status === 401 || e.status === 403 ? 'social_zernio_key' : 'social_failed', { detail: clip(e.message, 200) });
      }
      await logActivity(me, 'updated', 'social', null, 'Zernio');
      return sendJson(res, 200, { ok: true });
    }
    if (seg[3] === 'app') {
      if (!can(me.role, 'users')) fail(403, 'forbidden');
      const input = await jsonBody(req);
      const [name, value, config] = [input.id, input.secret, input.config].map((v) => str(v).trim());
      const provider = str(input.provider);
      if (!isProvider(provider)) fail(404, 'not_found');
      if (![name, value].every((v) => /^[\x21-\x7e]{5,300}$/.test(v)) || !/^\d{0,40}$/.test(config)) fail(422, 'social_app_keys');
      const keys = PROVIDERS[/** @type {Provider} */ (provider)].keys;
      if (provider === 'meta') {
        await checkMeta(name, value).catch((e) => {
          if (!(e instanceof NetworkError)) throw e;
          console.error('PSIPROD Meta app refused:', e.status, e.code);
          fail(422, e.message === 'unreachable' ? 'social_failed' : 'social_app_keys');
        });
      }
      const kept = { ...(await appsKept()), [keys[0]]: name, [keys[1]]: value, ...(provider === 'meta' ? { META_LOGIN_CONFIG_ID: config } : {}) };
      await query(`INSERT INTO meta ("key", value) VALUES ('social_apps', $1) ON CONFLICT ("key") DO UPDATE SET value = EXCLUDED.value`, [await seal(JSON.stringify(kept))]);
      await logActivity(me, 'updated', 'social', null, `App ${provider}`);
      return sendJson(res, 200, { ok: true });
    }
    const p = seg[3] || '';
    const { direct, app, pages, client_id } = await jsonBody(req);
    const k = await clientOf(client_id);
    if (!direct && (await zernioOn()) && Object.hasOwn(RULES, p)) {
      try {
        const c = await openConnection(/** @type {Network} */ (p), { redirectUrl: app ? undefined : redirectUri(req), pages: !!pages });
        return sendJson(res, 200, { url: c.url, state: await seal(JSON.stringify({ u: me.id, k, p: 'zernio', c: c.id, r: redirectUri(req), t: Date.now() + HOUR })) });
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
        console.error('PSIPROD Zernio connection failed:', p, e.message);
        return fail(502, CONNECT_ERRORS[e.message] || 'social_failed', { detail: clip(e.message, 200) });
      }
    }
    if (!isProvider(p)) fail(404, 'not_found');
    if (!configured(/** @type {Provider} */ (p))) fail(503, 'social_not_configured');
    const r = redirectUri(req);
    const state = (app ? BESIDE : '') + (await seal(JSON.stringify({ u: me.id, k, p, r, t: Date.now() + 15 * MINUTE })));
    return sendJson(res, 200, { url: consentUrl(/** @type {Provider} */ (p), r, state), ...(app ? { state } : {}) });
  }

  if (part === 'accounts') {
    if (method === 'PUT' && !seg[3]) {
      const { keep } = await jsonBody(req);
      const kept = (await query(`UPDATE social_accounts SET status = 'ok' WHERE status = 'new' AND id = ANY($1) RETURNING network, name`, [(Array.isArray(keep) ? keep : []).map(Number).filter(Boolean)])).rows;
      if (kept.length) await logActivity(me, 'updated', 'social', null, kept.map((a) => `${a.network} ${a.name}`).join(', '));
      await forgetUnchosen(me);
      return sendJson(res, 200, { accounts: await accountsAll() });
    }
    if (method === 'DELETE' && id) {
      const row = await one('SELECT token FROM social_accounts WHERE id = $1', [id]);
      const token = row ? await unseal(row.token) : '';
      if (isZernio(token)) {
        await disconnect(token).catch((e) => {
          console.error('PSIPROD Zernio account not closed:', e?.message);
          fail(502, 'social_not_removed');
        });
      }
      const gone = await one('DELETE FROM social_accounts WHERE id = $1 RETURNING network, name', [id]);
      if (!gone) fail(404, 'not_found');
      await logActivity(me, 'deleted', 'social', null, `${gone.network} ${gone.name}`);
      return sendJson(res, 200, { accounts: await accountsAll() });
    }
  }
  throw new HttpError(405, 'method_not_allowed');
}
