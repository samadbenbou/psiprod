// @ts-check
/**
 * What PSIPROD does at each social network: sign-in (OAuth), publishing one post, reading its results.
 * The queue and the routes are in social.js.
 *
 *   meta      one sign-in for the Facebook pages and the Instagram professional accounts linked to them
 *   youtube   the Google client of the calendar (GOOGLE_CLIENT_ID), with a sign-in of its own
 *   linkedin  the profile of the person who connects; company pages too with LINKEDIN_PAGES=1 (Community Management API)
 *   tiktok    videos and photos arrive as a draft in the TikTok app, where the person publishes them: TikTok does not
 *             accept public posts from a tool made for one company's own accounts
 *
 * Variables and set-up: docs/VERCEL-SETUP.md, "Social networks".
 */
import crypto from 'node:crypto';
import { str } from './http.js';

/** @typedef {'facebook' | 'instagram' | 'youtube' | 'linkedin' | 'tiktok'} Network */
/** @typedef {'meta' | 'youtube' | 'linkedin' | 'tiktok'} Provider */
/** @typedef {{ path: string, mime: string, width: number, height: number }} Media */
/** @typedef {{ title: string, body: string, media: Media[] }} Post */
/** @typedef {{ access: string, refresh: string, expires_at: number }} Tokens  `expires_at` in ms, 0 = never */
/** @typedef {{ network: Network, external_id: string, name: string, handle: string, avatar: string, followers: number | null, tokens: Tokens }} Found */
/** @typedef {{ network: Network, external_id: string, token: string }} Account  `token`: a valid access token, not encrypted */
/** @typedef {Record<string, any>} Step  What was already done at the network, kept between two runs of the queue */
/** @typedef {{ state: 'published' | 'inbox', id: string, permalink?: string } | { state: 'working', step: Step }} Outcome */
/** @typedef {{ likes?: number, comments?: number, shares?: number, views?: number }} Results */

const env = (/** @type {string} */ k) => (process.env[k] || '').trim();
const enc = encodeURIComponent;
const META = 'https://graph.facebook.com/v26.0';
const LINKEDIN_VERSION = '202611';
const MB = 1024 * 1024;

/** What each network accepts. Also sent to the admin, which checks while the person is writing. */
export const RULES = /** @type {Record<Network, { text: number, images: number, video: boolean, mix: boolean, needs: '' | 'media' | 'video', title: boolean, ratio?: [number, number] }>} */ ({
  facebook: { text: 60000, images: 10, video: true, mix: false, needs: '', title: false },
  instagram: { text: 2200, images: 10, video: true, mix: true, needs: 'media', title: false, ratio: [0.8, 1.91] },
  youtube: { text: 4900, images: 0, video: true, mix: false, needs: 'video', title: true },
  linkedin: { text: 3000, images: 20, video: true, mix: false, needs: '', title: false },
  tiktok: { text: 2200, images: 35, video: true, mix: false, needs: 'media', title: false },
});

const isVideo = (/** @type {Media} */ m) => m.mime.startsWith('video/');

/** Why this network would refuse the post, or ''. Same checks as problemOf in frontend/src/admin/social/shared.tsx. @param {Network} network @param {Post} p */
export function problemOf(network, p) {
  const r = RULES[network];
  const videos = p.media.filter(isVideo);
  const images = p.media.length - videos.length;
  if (!p.body.trim() && !p.media.length) return 'empty';
  if (r.needs === 'video' && !videos.length) return 'needs_video';
  if (r.needs === 'media' && !p.media.length) return 'needs_media';
  if (r.title && !p.title.trim()) return 'needs_title';
  if ([...p.body].length > r.text) return 'text_too_long';
  if (images && !r.images) return 'no_images';
  if (!r.mix && videos.length && images) return 'no_mix';
  if (!r.mix && videos.length > 1) return 'one_video';
  if (p.media.length > Math.max(1, r.images)) return 'too_many';
  if (videos.some((v) => v.mime !== 'video/mp4')) return 'mp4_only';
  if (r.ratio && p.media.some((m) => !isVideo(m) && m.width && m.height && (m.width / m.height < /** @type {any} */ (r.ratio)[0] - 0.01 || m.width / m.height > /** @type {any} */ (r.ratio)[1] + 0.01))) return 'ratio';
  return '';
}

/* ============================================================ calls */

export class NetworkError extends Error {
  /** @param {string} message @param {{ status?: number, reconnect?: boolean }} [o] `reconnect`: the access was withdrawn or has expired */
  constructor(message, o = {}) {
    super(message);
    this.status = o.status || 0;
    this.reconnect = !!o.reconnect;
  }
}

/**
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, json?: unknown, form?: Record<string, string>, body?: any, length?: number, timeout?: number }} [o]
 * @returns {Promise<{ data: any, headers: Headers }>}
 */
async function call(url, o = {}) {
  /** @type {Record<string, string>} */
  const headers = { ...(o.json ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}), ...(o.length ? { 'Content-Length': String(o.length) } : {}), ...o.headers };
  let r;
  try {
    r = await fetch(url, /** @type {any} */ ({
      method: o.method || (o.json || o.form || o.body ? 'POST' : 'GET'), headers, signal: AbortSignal.timeout(o.timeout || 30_000),
      body: o.json ? JSON.stringify(o.json) : o.form ? new URLSearchParams(o.form) : o.body, ...(o.body && typeof o.body.getReader === 'function' ? { duplex: 'half' } : {}),
    }));
  } catch {
    throw new NetworkError('unreachable');
  }
  const text = await r.text();
  /** @type {any} */
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON: the status says enough */
  }
  // Meta and Google: { error: { message } }, TikTok: { error: { code: 'ok' } }, LinkedIn: { message }, OAuth: { error, error_description }
  const e = data.error;
  const failed = !r.ok || (e && typeof e === 'object' && e.code !== undefined && e.code !== 'ok') || typeof e === 'string';
  if (failed) {
    const code = typeof e === 'object' ? e?.code : e;
    const message = str(e?.error_user_msg || e?.message || data.error_description || data.message || code) || `HTTP ${r.status}`;
    throw new NetworkError(message, { status: r.status, reconnect: r.status === 401 || code === 190 || code === 'invalid_grant' || code === 'access_token_invalid' });
  }
  return { data, headers: r.headers };
}
const get = async (/** @type {string} */ url, /** @type {Record<string, string>} */ headers = {}) => (await call(url, { headers })).data;
const bearer = (/** @type {string} */ token) => ({ Authorization: `Bearer ${token}` });
const linkedinHeaders = (/** @type {string} */ token) => ({ ...bearer(token), 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0' });

/** Meta's call, signed with the app secret so that a stolen token is useless elsewhere. */
const meta = async (/** @type {string} */ path, /** @type {string} */ token, /** @type {Record<string, string>} */ params = {}, method = 'GET') => {
  const all = { ...params, access_token: token, appsecret_proof: crypto.createHmac('sha256', env('META_APP_SECRET')).update(token).digest('hex') };
  return (await call(method === 'GET' ? `${META}/${path}?${new URLSearchParams(all)}` : `${META}/${path}`, method === 'GET' ? {} : { form: all })).data;
};

const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/* ============================================================ files */

const SITE = 'https://www.psiprod.com';
/** Address of a file of the media library as the networks see it. */
export const publicUrl = (/** @type {string} */ path) => (/^https:\/\//.test(path) ? path : `${env('SOCIAL_MEDIA_ORIGIN') || SITE}${path}`);

/** The file itself, after the redirect of /api/media/f/ to the storage. @param {string} path */
async function directUrl(path) {
  const url = publicUrl(path);
  const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) }).catch(() => null);
  await r?.body?.cancel().catch(() => {});
  const to = r && r.status >= 300 && r.status < 400 ? r.headers.get('location') : '';
  return to ? new URL(to, url).href : url;
}

/** @param {Media} m */
async function openFile(m) {
  const r = await fetch(publicUrl(m.path), { signal: AbortSignal.timeout(280_000) }).catch(() => null);
  const size = Number(r?.headers.get('content-length'));
  if (!r?.ok || !r.body || !size) throw new NetworkError('file_unreadable');
  return { body: r.body, size };
}

/** The file in pieces, without keeping it all in memory. `sizes`: length of each piece. @param {ReadableStream<Uint8Array>} body @param {number[]} sizes */
async function* pieces(body, sizes) {
  const reader = body.getReader();
  /** @type {Buffer} */
  let kept = Buffer.alloc(0);
  for (const size of sizes) {
    const parts = [kept];
    let n = kept.length;
    while (n < size) {
      const { done, value } = await reader.read();
      if (done) throw new NetworkError('file_unreadable');
      parts.push(Buffer.from(value));
      n += value.length;
    }
    const all = Buffer.concat(parts);
    kept = all.subarray(size);
    yield all.subarray(0, size);
  }
  await reader.cancel().catch(() => {});
}

/* ============================================================ sign-in */

/** Which variables a network needs. */
export const PROVIDERS = /** @type {Record<Provider, { keys: string[], networks: Network[] }>} */ ({
  meta: { keys: ['META_APP_ID', 'META_APP_SECRET'], networks: ['facebook', 'instagram'] },
  youtube: { keys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], networks: ['youtube'] },
  linkedin: { keys: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'], networks: ['linkedin'] },
  tiktok: { keys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'], networks: ['tiktok'] },
});
export const isProvider = (/** @type {string} */ p) => Object.hasOwn(PROVIDERS, p);
export const configured = (/** @type {Provider} */ p) => PROVIDERS[p].keys.every((k) => env(k));

const META_SCOPES = ['pages_show_list', 'business_management', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights'];
const GOOGLE_SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'];
const linkedinPages = () => env('LINKEDIN_PAGES') === '1';

/** Address of the consent page. @param {Provider} p @param {string} redirect_uri @param {string} state */
export function consentUrl(p, redirect_uri, state) {
  const q = (/** @type {Record<string, string>} */ o) => new URLSearchParams({ redirect_uri, state, response_type: 'code', ...o });
  switch (p) {
    case 'meta': {
      const config = env('META_LOGIN_CONFIG_ID'); // "Facebook Login for Business" keeps the permissions in a configuration
      return `https://www.facebook.com/v26.0/dialog/oauth?${q({ client_id: env('META_APP_ID'), ...(config ? { config_id: config } : { scope: META_SCOPES.join(',') }) })}`;
    }
    case 'youtube':
      return `https://accounts.google.com/o/oauth2/v2/auth?${q({ client_id: env('GOOGLE_CLIENT_ID'), scope: GOOGLE_SCOPES.join(' '), access_type: 'offline', prompt: 'consent select_account' })}`;
    case 'linkedin':
      return `https://www.linkedin.com/oauth/v2/authorization?${q({ client_id: env('LINKEDIN_CLIENT_ID'), scope: linkedinPages() ? 'r_basicprofile w_member_social w_organization_social r_organization_social rw_organization_admin' : 'openid profile w_member_social' })}`;
    case 'tiktok':
      return `https://www.tiktok.com/v2/auth/authorize/?${q({ client_key: env('TIKTOK_CLIENT_KEY'), scope: 'user.info.basic,video.upload' })}`;
  }
}

/** @param {any} t @returns {Tokens} */
const tokensOf = (t) => ({ access: str(t.access_token), refresh: str(t.refresh_token), expires_at: t.expires_in ? Date.now() + Number(t.expires_in) * 1000 : 0 });

const TOKEN_URL = { youtube: 'https://oauth2.googleapis.com/token', linkedin: 'https://www.linkedin.com/oauth/v2/accessToken', tiktok: 'https://open.tiktokapis.com/v2/oauth/token/' };
/** @param {'youtube' | 'linkedin' | 'tiktok'} p @returns {Record<string, string>} */
const client = (p) =>
  p === 'tiktok' ? { client_key: env('TIKTOK_CLIENT_KEY'), client_secret: env('TIKTOK_CLIENT_SECRET') } : p === 'youtube' ? { client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET') } : { client_id: env('LINKEDIN_CLIENT_ID'), client_secret: env('LINKEDIN_CLIENT_SECRET') };

/** A new access token, for the networks whose tokens are short. @param {Network} network @param {string} refresh_token @returns {Promise<Tokens>} */
export async function renew(network, refresh_token) {
  if (!refresh_token || (network !== 'youtube' && network !== 'linkedin' && network !== 'tiktok')) throw new NetworkError('expired', { reconnect: true });
  const { data } = await call(TOKEN_URL[network], { form: { ...client(network), grant_type: 'refresh_token', refresh_token } });
  const t = tokensOf(data);
  return { ...t, refresh: t.refresh || refresh_token };
}

/** The accounts the person has just opened to PSIPROD. @param {Provider} p @param {string} code @param {string} redirect_uri @returns {Promise<Found[]>} */
export async function accountsOf(p, code, redirect_uri) {
  if (p === 'meta') {
    const id = { client_id: env('META_APP_ID'), client_secret: env('META_APP_SECRET') };
    const short = await get(`${META}/oauth/access_token?${new URLSearchParams({ ...id, redirect_uri, code })}`);
    // Page tokens taken from a long-lived user token do not expire.
    const long = await get(`${META}/oauth/access_token?${new URLSearchParams({ ...id, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token })}`);
    /** @type {Found[]} */
    const out = [];
    let after = '';
    for (let i = 0; i < 5; i++) {
      const r = await meta('me/accounts', long.access_token, { limit: '100', fields: 'id,name,access_token,username,followers_count,picture{url},instagram_business_account{id,username,name,profile_picture_url,followers_count}', ...(after ? { after } : {}) });
      for (const pg of r.data || []) {
        if (!pg.access_token) continue;
        const tokens = { access: pg.access_token, refresh: '', expires_at: 0 };
        out.push({ network: 'facebook', external_id: str(pg.id), name: str(pg.name), handle: str(pg.username), avatar: str(pg.picture?.data?.url), followers: pg.followers_count ?? null, tokens });
        const ig = pg.instagram_business_account;
        if (ig) out.push({ network: 'instagram', external_id: str(ig.id), name: str(ig.name || ig.username), handle: str(ig.username), avatar: str(ig.profile_picture_url), followers: ig.followers_count ?? null, tokens });
      }
      after = r.paging?.next ? str(r.paging.cursors?.after) : '';
      if (!after) break;
    }
    return out;
  }

  const { data } = await call(TOKEN_URL[p], { form: { ...client(p), grant_type: 'authorization_code', code, redirect_uri } });
  const tokens = tokensOf(data);
  if (p === 'youtube') {
    if (!tokens.refresh || !GOOGLE_SCOPES.every((s) => str(data.scope).split(' ').includes(s))) throw new NetworkError('permissions');
    const r = await get('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', bearer(tokens.access));
    return (r.items || []).map((/** @type {any} */ c) => ({ network: 'youtube', external_id: str(c.id), name: str(c.snippet?.title), handle: str(c.snippet?.customUrl).replace(/^@/, ''), avatar: str(c.snippet?.thumbnails?.default?.url), followers: c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount) || 0, tokens }));
  }
  if (p === 'tiktok') {
    if (!str(data.scope).split(',').includes('video.upload')) throw new NetworkError('permissions');
    const u = (await get('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', bearer(tokens.access))).data?.user || {};
    return [{ network: 'tiktok', external_id: str(u.open_id || data.open_id), name: str(u.display_name) || 'TikTok', handle: '', avatar: str(u.avatar_url), followers: null, tokens }];
  }
  if (!linkedinPages()) {
    const u = await get('https://api.linkedin.com/v2/userinfo', bearer(tokens.access));
    return [{ network: 'linkedin', external_id: `urn:li:person:${u.sub}`, name: str(u.name), handle: '', avatar: str(u.picture), followers: null, tokens }];
  }
  const h = linkedinHeaders(tokens.access);
  const me = await get('https://api.linkedin.com/v2/me', bearer(tokens.access));
  /** @type {Found[]} */
  const out = [{ network: 'linkedin', external_id: `urn:li:person:${me.id}`, name: [me.localizedFirstName, me.localizedLastName].filter(Boolean).join(' '), handle: '', avatar: '', followers: null, tokens }];
  const acls = await get('https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=50', h);
  for (const a of acls.elements || []) {
    const urn = str(a.organization || a.organizationTarget);
    const org = await get(`https://api.linkedin.com/rest/organizations/${enc(urn.split(':').pop() || '')}`, h);
    out.unshift({ network: 'linkedin', external_id: urn, name: str(org.localizedName), handle: str(org.vanityName), avatar: '', followers: null, tokens });
  }
  return out;
}

/* ============================================================ publishing */

/**
 * Publishes one post on one account, as far as it can go now. `step` is what an earlier run left. Before the call that
 * makes the post public, `sending` is awaited: if the function stops right after, nobody publishes a second time.
 * @param {Account} a @param {Post} post @param {Step} step @param {(step: Step) => Promise<void>} sending
 * @returns {Promise<Outcome>}
 */
export async function publish(a, post, step, sending) {
  switch (a.network) {
    case 'facebook':
      return facebook(a, post, sending);
    case 'instagram':
      return instagram(a, post, step, sending);
    case 'youtube':
      return youtube(a, post, sending);
    case 'linkedin':
      return linkedin(a, post, step, sending);
    case 'tiktok':
      return tiktok(a, post, step, sending);
  }
}

/** @param {Account} a @param {Post} post @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function facebook(a, post, sending) {
  const video = post.media.find(isVideo);
  if (video) {
    const file_url = await directUrl(video.path);
    await sending({});
    const r = await meta(`${a.external_id}/videos`, a.token, { file_url, description: post.body, ...(post.title ? { title: post.title } : {}) }, 'POST');
    return { state: 'published', id: str(r.id), permalink: `https://www.facebook.com/${str(r.id)}` };
  }
  /** @type {Record<string, string>} */
  const attached = {};
  for (const [i, m] of post.media.entries()) {
    const photo = await meta(`${a.external_id}/photos`, a.token, { url: publicUrl(m.path), published: 'false' }, 'POST');
    attached[`attached_media[${i}]`] = JSON.stringify({ media_fbid: photo.id });
  }
  await sending({});
  // A link in a text without a picture gets its preview.
  const link = post.media.length ? '' : /https?:\/\/[^\s]+/.exec(post.body)?.[0] || '';
  const r = await meta(`${a.external_id}/feed`, a.token, { message: post.body, ...attached, ...(link ? { link } : {}) }, 'POST');
  const seen = await meta(str(r.id), a.token, { fields: 'permalink_url' }).catch(() => ({}));
  return { state: 'published', id: str(r.id), permalink: str(seen.permalink_url) || `https://www.facebook.com/${str(r.id)}` };
}

/** @param {Account} a @param {Post} post @param {Step} step @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function instagram(a, post, step, sending) {
  const file = async (/** @type {Media} */ m) => (isVideo(m) ? { video_url: await directUrl(m.path) } : { image_url: publicUrl(m.path) });
  const make = async (/** @type {Record<string, string>} */ p) => str((await meta(`${a.external_id}/media`, a.token, p, 'POST')).id);
  const several = post.media.length > 1;
  if (!step.parts && !step.container) {
    if (several) step = { parts: await Promise.all(post.media.map(async (m) => make({ ...(await file(m)), is_carousel_item: 'true', ...(isVideo(m) ? { media_type: 'VIDEO' } : {}) }))) };
    else step = { container: await make({ ...(await file(post.media[0])), caption: post.body, ...(isVideo(post.media[0]) ? { media_type: 'REELS' } : {}) }) };
  }
  // Pictures are ready at once; Instagram takes from seconds to minutes to prepare a video.
  const ready = async (/** @type {string[]} */ ids) => {
    for (const id of ids) {
      const { status_code, status } = await meta(id, a.token, { fields: 'status_code,status' });
      if (status_code === 'ERROR' || status_code === 'EXPIRED') throw new NetworkError(str(status) || 'instagram_refused');
      if (status_code !== 'FINISHED' && status_code !== 'PUBLISHED') return false;
    }
    return true;
  };
  for (let i = 0; i < 4; i++) {
    if (!step.container && (await ready(step.parts))) step = { container: await make({ media_type: 'CAROUSEL', children: step.parts.join(','), caption: post.body }) };
    if (step.container && (await ready([step.container]))) {
      await sending(step);
      const r = await meta(`${a.external_id}/media_publish`, a.token, { creation_id: step.container }, 'POST');
      const seen = await meta(str(r.id), a.token, { fields: 'permalink' }).catch(() => ({}));
      return { state: 'published', id: str(r.id), permalink: str(seen.permalink) };
    }
    await wait(2500);
  }
  return { state: 'working', step };
}

/** @param {Account} a @param {Post} post @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function youtube(a, post, sending) {
  const video = /** @type {Media} */ (post.media.find(isVideo));
  const { body, size } = await openFile(video);
  const start = await call('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    headers: { ...bearer(a.token), 'X-Upload-Content-Type': video.mime, 'X-Upload-Content-Length': String(size) },
    // YouTube refuses < and > in both texts.
    json: { snippet: { title: post.title.replace(/[<>]/g, '').slice(0, 100), description: post.body.replace(/[<>]/g, '') }, status: { privacyStatus: 'public', selfDeclaredMadeForKids: false } },
  });
  const to = start.headers.get('location');
  if (!to) throw new NetworkError('youtube_refused');
  await sending({});
  const { data } = await call(to, { method: 'PUT', headers: { 'Content-Type': video.mime }, body, length: size, timeout: 280_000 });
  return { state: 'published', id: str(data.id), permalink: `https://www.youtube.com/watch?v=${enc(str(data.id))}` };
}

/** LinkedIn's "little text": its own signs are escaped, # stays so that hashtags work. */
const littleText = (/** @type {string} */ s) => s.replace(/[\\|{}@[\]()<>*_~]/g, '\\$&');

/** @param {Account} a @param {Post} post @param {Step} step @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function linkedin(a, post, step, sending) {
  const headers = linkedinHeaders(a.token);
  const rest = 'https://api.linkedin.com/rest';
  const video = post.media.find(isVideo);
  /** @type {any} */
  let content;
  if (video) {
    if (!step.video) {
      const { body, size } = await openFile(video);
      const { value } = (await call(`${rest}/videos?action=initializeUpload`, { headers, json: { initializeUploadRequest: { owner: a.external_id, fileSizeBytes: size, uploadCaptions: false, uploadThumbnail: false } } })).data;
      /** @type {{ uploadUrl: string, firstByte: number, lastByte: number }[]} */
      const parts = value.uploadInstructions;
      /** @type {string[]} */
      const tags = [];
      for await (const piece of pieces(body, parts.map((p) => p.lastByte - p.firstByte + 1))) {
        const r = await call(parts[tags.length].uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: piece, timeout: 60_000 });
        tags.push((r.headers.get('etag') || '').replace(/^"|"$/g, ''));
      }
      await call(`${rest}/videos?action=finalizeUpload`, { headers, json: { finalizeUploadRequest: { video: value.video, uploadToken: value.uploadToken || '', uploadedPartIds: tags } } });
      step = { video: value.video };
    }
    const { status, processingFailureReason } = await get(`${rest}/videos/${enc(step.video)}`, headers);
    if (status === 'PROCESSING_FAILED') throw new NetworkError(str(processingFailureReason) || 'linkedin_refused');
    if (status !== 'AVAILABLE') return { state: 'working', step };
    content = { media: { id: step.video, ...(post.title ? { title: post.title } : {}) } };
  } else if (post.media.length) {
    const images = [];
    for (const m of post.media) {
      const { value } = (await call(`${rest}/images?action=initializeUpload`, { headers, json: { initializeUploadRequest: { owner: a.external_id } } })).data;
      const { body, size } = await openFile(m);
      await call(value.uploadUrl, { method: 'PUT', headers: { ...bearer(a.token), 'Content-Type': m.mime }, body, length: size, timeout: 60_000 });
      images.push({ id: value.image });
    }
    content = images.length > 1 ? { multiImage: { images } } : { media: images[0] };
  }
  await sending(step);
  const r = await call(`${rest}/posts`, {
    headers,
    json: { author: a.external_id, commentary: littleText(post.body), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, ...(content ? { content } : {}), lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false },
  });
  const id = r.headers.get('x-restli-id') || '';
  return { state: 'published', id, permalink: id ? `https://www.linkedin.com/feed/update/${id}` : '' };
}

/** Sizes of the pieces TikTok accepts: one up to 64 MB, else pieces of 10 MB and a longer last one. */
export function tiktokChunks(/** @type {number} */ size) {
  if (size <= 64 * MB) return { chunk: size, sizes: [size] };
  const chunk = 10 * MB;
  const n = Math.floor(size / chunk);
  return { chunk, sizes: Array.from({ length: n }, (_, i) => (i < n - 1 ? chunk : size - chunk * (n - 1))) };
}

/** @param {Account} a @param {Post} post @param {Step} step @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function tiktok(a, post, step, sending) {
  const base = 'https://open.tiktokapis.com/v2/post/publish';
  const headers = bearer(a.token);
  if (!step.publish_id) {
    const video = post.media.find(isVideo);
    await sending({});
    if (video) {
      const { body, size } = await openFile(video);
      const { chunk, sizes } = tiktokChunks(size);
      const { data } = (await call(`${base}/inbox/video/init/`, { headers, json: { source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunk, total_chunk_count: sizes.length } } })).data;
      let from = 0;
      for await (const piece of pieces(body, sizes)) {
        await call(data.upload_url, { method: 'PUT', headers: { 'Content-Type': video.mime, 'Content-Range': `bytes ${from}-${from + piece.length - 1}/${size}` }, body: piece, timeout: 120_000 });
        from += piece.length;
      }
      step = { publish_id: data.publish_id };
    } else {
      // TikTok reads the pictures itself: the address must be verified in its developer portal.
      const { data } = (await call(`${base}/content/init/`, { headers, json: { post_info: { title: [...(post.title || post.body)].slice(0, 90).join(''), description: post.body }, source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: post.media.map((m) => publicUrl(m.path)) }, post_mode: 'MEDIA_UPLOAD', media_type: 'PHOTO' } })).data;
      step = { publish_id: data.publish_id };
    }
  }
  const { data } = (await call(`${base}/status/fetch/`, { headers, json: { publish_id: step.publish_id } })).data;
  if (data?.status === 'FAILED') throw new NetworkError(str(data.fail_reason) || 'tiktok_refused');
  if (data?.status === 'SEND_TO_USER_INBOX' || data?.status === 'PUBLISH_COMPLETE') return { state: 'inbox', id: step.publish_id };
  return { state: 'working', step };
}

/* ============================================================ results */

const num = (/** @type {unknown} */ v) => (v === undefined || v === null || Number.isNaN(Number(v)) ? undefined : Number(v));

/** Likes, comments, shares and views of a published post. Nothing for the networks that do not give them. @param {Account} a @param {string} id @returns {Promise<Results | null>} */
export async function resultsOf(a, id) {
  if (a.network === 'facebook') {
    const video = !id.includes('_');
    const r = await meta(id, a.token, { fields: video ? 'views,likes.summary(true).limit(0),comments.summary(true).limit(0)' : 'reactions.summary(total_count).limit(0),comments.summary(true).limit(0),shares' });
    return { likes: num((r.reactions || r.likes)?.summary?.total_count), comments: num(r.comments?.summary?.total_count), shares: video ? undefined : (num(r.shares?.count) ?? 0), views: num(r.views) };
  }
  if (a.network === 'instagram') {
    const r = await meta(id, a.token, { fields: 'like_count,comments_count' });
    const more = await meta(`${id}/insights`, a.token, { metric: 'views,shares' }).catch(() => ({ data: [] }));
    const of = (/** @type {string} */ name) => num((more.data || []).find((/** @type {any} */ m) => m.name === name)?.values?.[0]?.value);
    return { likes: num(r.like_count), comments: num(r.comments_count), shares: of('shares'), views: of('views') };
  }
  if (a.network === 'youtube') {
    const r = await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${enc(id)}`, bearer(a.token));
    const s = r.items?.[0]?.statistics;
    return s ? { likes: num(s.likeCount), comments: num(s.commentCount), views: num(s.viewCount) } : null;
  }
  return null;
}

/** Followers and picture of an account today. @param {Account} a @returns {Promise<{ followers?: number, avatar?: string } | null>} */
export async function accountToday(a) {
  if (a.network === 'facebook') {
    const r = await meta(a.external_id, a.token, { fields: 'followers_count,picture{url}' });
    return { followers: num(r.followers_count), avatar: str(r.picture?.data?.url) };
  }
  if (a.network === 'instagram') {
    const r = await meta(a.external_id, a.token, { fields: 'followers_count,profile_picture_url' });
    return { followers: num(r.followers_count), avatar: str(r.profile_picture_url) };
  }
  if (a.network === 'youtube') {
    const r = await get(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${enc(a.external_id)}`, bearer(a.token));
    const c = r.items?.[0];
    return c ? { followers: c.statistics?.hiddenSubscriberCount ? undefined : num(c.statistics?.subscriberCount), avatar: str(c.snippet?.thumbnails?.default?.url) } : null;
  }
  return null;
}
