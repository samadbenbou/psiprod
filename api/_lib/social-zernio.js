// @ts-check
/**
 * Zernio (zernio.com) between PSIPROD and the social networks: its apps are already approved by them, so the team only
 * signs in with its accounts. Used as soon as a key is given, in the admin (Comptes) or as ZERNIO_API_KEY. Accounts connected this way keep `zernio:<id>`
 * where the others keep a token of the network.
 *
 * API: https://docs.zernio.com, version 2.
 */
import crypto from 'node:crypto';
import { one, query } from './db.js';
import { str } from './http.js';
import { seal, unseal } from './security.js';
import { NetworkError, call, directUrl, isStory } from './social-networks.js';

/** @typedef {import('./social-networks.js').Network} Network */
/** @typedef {import('./social-networks.js').Post} Post */
/** @typedef {import('./social-networks.js').Step} Step */
/** @typedef {import('./social-networks.js').Outcome} Outcome */

const env = (/** @type {string} */ k) => (process.env[k] || '').trim();
const enc = encodeURIComponent;
const API = 'https://api.zernio.com/v2';
const MARK = 'zernio:';

/** The key: Vercel's variable first, else the one pasted in the admin, kept encrypted. */
const keyNow = async () => env('ZERNIO_API_KEY') || (await unseal((await one(`SELECT value FROM meta WHERE "key" = 'zernio_key'`))?.value));
export const zernioOn = async () => !!(await keyNow());

/** Keeps the key pasted in the admin, once Zernio has accepted it. @param {string} key */
export async function saveKey(key) {
  await zernio('/profiles', { apiKey: key });
  await query(`INSERT INTO meta ("key", value) VALUES ('zernio_key', $1) ON CONFLICT ("key") DO UPDATE SET value = EXCLUDED.value`, [await seal(key)]);
}

export const isZernio = (/** @type {string} */ token) => token.startsWith(MARK);
const idOf = (/** @type {string} */ token) => token.slice(MARK.length);
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** The network no longer lets Zernio in. */
const LOST = ['reconnect_required', 'account_reconnect_required', 'account_not_found', 'account_scope_missing', 'account_read_only', 'account_not_enabled_for_posting'];

/**
 * `key`: the same request sent twice with the same key is done once.
 * @param {string} path @param {{ method?: string, json?: unknown, key?: string, apiKey?: string }} [o] @returns {Promise<any>}
 */
async function zernio(path, o = {}) {
  const apiKey = o.apiKey || (await keyNow());
  if (!apiKey) throw new NetworkError('zernio_key');
  try {
    return (await call(`${API}${path}`, { method: o.method, json: o.json, plain: true, headers: { Authorization: `Bearer ${apiKey}`, ...(o.key ? { 'Idempotency-Key': o.key } : {}) } })).data;
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    if (e.code === 'invalid_credentials') throw new NetworkError('zernio_key', { code: e.code });
    // Accounts beyond the free ones, or a payment that did not go through.
    if (e.status === 402) throw new NetworkError('zernio_limit', { code: e.code });
    if (e.code === 'duplicate_content') throw new NetworkError('duplicate', { code: e.code });
    // The first request with this key is still running: ask again later.
    if (e.code === 'idempotency_conflict') throw new NetworkError('unreachable', { code: e.code });
    throw new NetworkError(e.message, { status: e.status, code: e.code, reconnect: LOST.includes(e.code) });
  }
}

/* ============================================================ sign-in */

/** The profile that holds PSIPROD's accounts at Zernio. */
async function profile() {
  const list = (await zernio('/profiles')).data || [];
  const p = list.find((/** @type {any} */ x) => x.isDefault) || list[0];
  return str((p || (await zernio('/profiles', { method: 'POST', key: 'psiprod-profile', json: { name: 'PSIPROD' } }))).id);
}

/**
 * Opens a sign-in at the network. Pages are chosen on Zernio's screen, then the person comes back to `redirectUrl`; without one, Zernio shows the result.
 * Instagram: `pages` lists the professional accounts linked to the person's Facebook pages; without it, Instagram asks for the account
 * instead of taking the one already open in the browser, often a personal one.
 * @param {Network} network @param {{ redirectUrl?: string, pages?: boolean }} o
 */
export async function openConnection(network, { redirectUrl, pages }) {
  const instagram = network !== 'instagram' ? {} : pages ? { loginMethod: 'facebook_login' } : { forceReauth: true };
  const c = await zernio('/connections', { method: 'POST', json: { platform: network, profileId: await profile(), ...instagram, ...(redirectUrl ? { redirectUrl, hostedSelection: true } : {}) } });
  // An account that was only switched off comes back at once, without a sign-in.
  return { id: str(c.id), url: str(c.authUrl) || redirectUrl || '' };
}

/** Whether the person is still signing in, in the browser opened by the app. @param {string} connection */
export async function connecting(connection) {
  try {
    return ['awaiting_authorization', 'awaiting_selection'].includes((await zernio(`/connections/${enc(connection)}`)).status);
  } catch (e) {
    // Zernio does not answer right now: asked again in a moment.
    if (e instanceof NetworkError && (e.message === 'unreachable' || e.status === 429 || e.status >= 500)) return true;
    throw e;
  }
}

/** The accounts of a finished sign-in. @param {string} connection @returns {Promise<import('./social-networks.js').Found[]>} */
export async function connectedAccounts(connection) {
  let c = await zernio(`/connections/${enc(connection)}`);
  for (let i = 0; i < 4 && c.status !== 'connected' && c.status !== 'failed' && c.status !== 'expired'; i++) {
    await wait(1500);
    c = await zernio(`/connections/${enc(connection)}`);
  }
  if (c.status === 'expired') throw new NetworkError('zernio_expired');
  if (c.status === 'failed') throw new NetworkError(/denied|cancel/i.test(str(c.error?.code)) ? 'zernio_refused' : str(c.error?.message) || 'failed', { code: str(c.error?.code) });
  if (c.status !== 'connected') throw new NetworkError('zernio_refused');
  const accounts = await Promise.all((c.accountIds || []).map((/** @type {string} */ id) => zernio(`/accounts/${enc(id)}`)));
  return accounts.map((a) => ({
    network: a.platform, external_id: str(a.platformUserId) || str(a.id), name: str(a.displayName) || str(a.username), handle: str(a.username).replace(/^@/, ''), avatar: str(a.profilePicture),
    followers: a.followersCount ?? null, tokens: { access: MARK + str(a.id), refresh: '', expires_at: 0 },
  }));
}

/** Closes the access at Zernio too, which also stops counting the account. @param {string} token */
export async function disconnect(token) {
  try {
    await zernio(`/accounts/${enc(idOf(token))}`, { method: 'DELETE', key: crypto.randomUUID() });
  } catch (e) {
    // Already gone, or the key was removed: nothing left to close from here.
    if (!(e instanceof NetworkError) || (e.message !== 'zernio_key' && e.status !== 404)) throw e;
  }
}

/* ============================================================ publishing */

/** What the post becomes on this network. @param {Network} network @param {Post} post */
async function optionsFor(network, post) {
  const { comment, collaborators, cover, visibility, hashtags } = post.options;
  const story = isStory(network, post);
  const first = comment && !story ? { firstComment: comment } : {};
  const thumb = cover && !story ? { thumbnailUrl: await directUrl(cover.path) } : {};
  const video = post.media.some((m) => m.mime.startsWith('video/'));
  switch (network) {
    case 'facebook':
      return { ...first, ...(story ? { contentType: 'story' } : {}) };
    case 'instagram':
      return { ...first, ...(story ? { contentType: 'story' } : collaborators.length ? { collaborators } : {}), ...(video ? thumb : {}) };
    case 'youtube': {
      let room = 500; // characters of keywords in all
      return { ...first, ...thumb, title: post.title.replace(/[<>]/g, '').slice(0, 100), visibility, madeForKids: false, tags: hashtags.filter((t) => (room -= t.length + 1) >= 0) };
    }
    case 'linkedin':
      return first;
    case 'tiktok':
      // The person has seen the post as it will be and pressed "Publish": TikTok asks for both confirmations.
      return { privacyLevel: 'PUBLIC_TO_EVERYONE', allowComment: true, contentPreviewConfirmed: true, expressConsentGiven: true, ...(video ? { allowDuet: true, allowStitch: true } : { autoAddMusic: true }) };
  }
}

/**
 * Same contract as publish() in social-networks.js. `keep` saves the step before the request: a run that stops half-way
 * is followed by one that sends the same request with the same key, and Zernio publishes once.
 * @param {{ network: Network, token: string }} a @param {Post} post  `body` is already the text for this network
 * @param {Step} step @param {(step: Step) => Promise<void>} keep @returns {Promise<Outcome>}
 */
export async function publishZernio(a, post, step, keep) {
  let sent;
  if (!step.post) {
    if (!step.key) {
      // On Facebook and LinkedIn the cover goes with the file.
      const cover = post.options.cover && ['facebook', 'linkedin'].includes(a.network) && !isStory(a.network, post) ? await directUrl(post.options.cover.path) : '';
      const files = await Promise.all(post.media.map(async (m) => ({ type: m.mime.startsWith('video/') ? 'video' : 'image', url: await directUrl(m.path), mimeType: m.mime, ...(m.width && m.height ? { width: m.width, height: m.height } : {}), ...(m.alt ? { altText: m.alt } : {}), ...(cover && m.mime.startsWith('video/') ? { thumbnail: cover } : {}) })));
      // The whole request is kept: the same key with another content is refused.
      step = {
        key: crypto.randomUUID(),
        request: { content: isStory(a.network, post) ? '' : post.body, ...(files.length ? { mediaItems: files } : {}), publishNow: true, platforms: [{ platform: a.network, accountId: idOf(a.token), platformOptions: await optionsFor(a.network, post) }] },
      };
      await keep(step);
    }
    sent = await zernio('/posts', { method: 'POST', key: step.key, json: step.request });
    step = { post: str(sent.id) };
    await keep(step);
  }
  for (let i = 0; i < 6; i++) {
    const p = sent || (await zernio(`/posts/${enc(step.post)}`));
    sent = null;
    const leg = (p.platforms || [])[0] || {};
    if (leg.status === 'published') return { state: 'published', id: str(leg.platformPostId), permalink: str(leg.platformPostUrl) };
    if (leg.status === 'failed' || leg.status === 'cancelled') throw new NetworkError(str(leg.error?.message) || str(leg.platformError?.message) || 'failed', { reconnect: /reconnect/i.test(str(leg.error?.message)) });
    if (leg.hold) {
      // It would leave by itself, days later, when the account is connected again: here the person sends it again.
      await zernio(`/posts/${enc(step.post)}`, { method: 'DELETE' });
      throw new NetworkError('expired', { reconnect: true });
    }
    if (i < 5) await wait(2500);
  }
  return { state: 'working', step };
}

/* ============================================================ results */

const num = (/** @type {unknown} */ v) => (v === undefined || v === null || Number.isNaN(Number(v)) ? undefined : Number(v));

/** @param {string} id the network's id of the post @returns {Promise<import('./social-networks.js').Results | null>} */
export async function resultsZernio(id) {
  const q = new URLSearchParams({ platformPostId: id, metrics: 'likes,comments,shares,views,impressions' });
  const m = ((await zernio(`/metrics/posts?${q}`)).data || [])[0]?.metrics;
  return m ? { likes: num(m.likes), comments: num(m.comments), shares: num(m.shares), views: num(m.views) ?? num(m.impressions) } : null;
}

/** @param {{ token: string }} a */
export async function todayZernio(a) {
  const r = await zernio(`/accounts/${enc(idOf(a.token))}`);
  if (r.needsReconnection || r.status === 'disconnected') throw new NetworkError('expired', { reconnect: true });
  return { followers: num(r.followersCount), avatar: str(r.profilePicture) };
}
