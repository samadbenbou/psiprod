// @ts-check
/**
 * What PSIPROD does at each social network: sign-in (OAuth), publishing one post, reading its results.
 * The queue and the routes are in social.js. With ZERNIO_API_KEY, accounts are connected through social-zernio.js instead.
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
/** @typedef {{ path: string, mime: string, width: number, height: number, alt?: string, frame?: { path: string, width: number, height: number } }} Media  `alt`: what the picture shows, for blind people; `frame`: the same photo in a shape Instagram accepts */
/**
 * What goes with a post, besides its text and files.
 * @typedef {{ hashtags: string[], texts: Partial<Record<Network, string>>, stories: Network[], comment: string, collaborators: string[], cover: Media | null, visibility: 'public' | 'unlisted' | 'private' }} Options
 *   hashtags without #, `texts`: another text for one network, `stories`: networks where it is a story,
 *   `comment`: first comment, `collaborators`: Instagram names, `cover` of the video, `visibility` on YouTube
 */
/** @typedef {{ title: string, body: string, media: Media[], options: Options }} Post */
/** @typedef {{ access: string, refresh: string, expires_at: number }} Tokens  `expires_at` in ms, 0 = never */
/** @typedef {{ network: Network, external_id: string, name: string, handle: string, avatar: string, followers: number | null, tokens: Tokens }} Found */
/** @typedef {{ network: Network, external_id: string, token: string }} Account  `token`: a valid access token, not encrypted */
/** @typedef {Record<string, any>} Step  What was already done at the network, kept between two runs of the queue */
/** @typedef {{ state: 'published' | 'inbox', id: string, permalink?: string, note?: string } | { state: 'working', step: Step }} Outcome */
/** @typedef {{ likes?: number, comments?: number, shares?: number, views?: number }} Results */

/** @type {Record<string, string>} */
let apps = {};
/** The keys of PSIPROD's apps typed in the admin (social.js reads them): those set on Vercel come first. @param {Record<string, string>} keys */
export const useApps = (keys) => {
  apps = keys;
};
const env = (/** @type {string} */ k) => (process.env[k] || apps[k] || '').trim();
const enc = encodeURIComponent;
const META = 'https://graph.facebook.com/v26.0';
const LINKEDIN_VERSION = '202611';
const MB = 1024 * 1024;

/** What each network accepts. Also sent to the admin, which checks while the person is writing. `tags`: most hashtags in a text. */
export const RULES = /** @type {Record<Network, { text: number, tags: number, images: number, video: boolean, mix: boolean, needs: '' | 'media', title: boolean, story: boolean, comment: boolean, ratio?: [number, number] }>} */ ({
  facebook: { text: 60000, tags: 30, images: 10, video: true, mix: false, needs: '', title: false, story: true, comment: true },
  instagram: { text: 2200, tags: 5, images: 10, video: true, mix: true, needs: 'media', title: false, story: true, comment: true, ratio: [0.8, 1.91] },
  youtube: { text: 4900, tags: 15, images: 10, video: true, mix: false, needs: '', title: true, story: false, comment: false },
  linkedin: { text: 3000, tags: 30, images: 20, video: true, mix: false, needs: '', title: false, story: false, comment: false },
  tiktok: { text: 2200, tags: 30, images: 35, video: true, mix: false, needs: 'media', title: false, story: false, comment: false },
});

const isVideo = (/** @type {Media} */ m) => m.mime.startsWith('video/');

export const isStory = (/** @type {Network} */ network, /** @type {Post} */ p) => RULES[network].story && p.options.stories.includes(network);

/** The text as this network gets it: its own version if there is one, then the hashtags it accepts. Same as textFor in the admin. @param {Network} network @param {Post} p */
export function textFor(network, p) {
  const text = (p.options.texts[network] ?? p.body).trim();
  const written = (text.match(/#[\p{L}\p{M}\p{N}_]+/gu) || []).map((t) => t.slice(1).toLowerCase());
  const tags = p.options.hashtags.filter((t) => !written.includes(t.toLowerCase())).slice(0, Math.max(0, RULES[network].tags - written.length));
  return [text, tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join('\n\n');
}

/**
 * The post as this network gets it: the text, the files made for it, and on YouTube, which wants a title, the first line of the
 * text or the name of the account. @param {Network} network @param {Post} p @param {string} name @returns {Post}
 */
export function forNetwork(network, p, name) {
  const body = textFor(network, p);
  if (network === 'instagram' && !isStory(network, p)) return { ...p, body, media: p.media.map((m) => ({ ...m, ...m.frame })) };
  if (network !== 'youtube') return { ...p, body };
  const line = (p.options.texts.youtube ?? p.body).split('\n').map((l) => l.trim()).find(Boolean) || name;
  return { ...p, body, title: p.title.trim() || [...line].slice(0, 100).join('') };
}

/** Why this network would refuse the post, or ''. Same checks as problemOf in frontend/src/admin/social/shared.tsx. @param {Network} network @param {Post} p */
export function problemOf(network, p) {
  const r = RULES[network];
  const videos = p.media.filter(isVideo);
  const images = p.media.length - videos.length;
  if (isStory(network, p)) return p.media.length !== 1 ? 'story_one' : videos.some((v) => v.mime !== 'video/mp4') ? 'mp4_only' : '';
  const text = textFor(network, p);
  if (!text && !p.media.length) return 'empty';
  if (r.needs === 'media' && !p.media.length) return 'needs_media';
  if ([...text].length > r.text) return 'text_too_long';
  if (!r.mix && videos.length && images) return 'no_mix';
  if (!r.mix && videos.length > 1) return 'one_video';
  if (p.media.length > Math.max(1, r.images)) return 'too_many';
  if (videos.some((v) => v.mime !== 'video/mp4')) return 'mp4_only';
  if (r.ratio && p.media.some((m) => !isVideo(m) && !m.frame && m.width && m.height && (m.width / m.height < /** @type {any} */ (r.ratio)[0] - 0.01 || m.width / m.height > /** @type {any} */ (r.ratio)[1] + 0.01))) return 'ratio';
  return '';
}

/* ============================================================ calls */

export class NetworkError extends Error {
  /** @param {string} message @param {{ status?: number, code?: string, reconnect?: boolean }} [o] `reconnect`: the access was withdrawn or has expired */
  constructor(message, o = {}) {
    super(message);
    this.status = o.status || 0;
    this.code = o.code || '';
    this.reconnect = !!o.reconnect;
  }
}

/**
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, json?: unknown, form?: Record<string, string>, body?: any, length?: number, timeout?: number, plain?: boolean }} [o] `plain`: only the HTTP status tells a failure
 * @returns {Promise<{ data: any, headers: Headers }>}
 */
export async function call(url, o = {}) {
  /** @type {Record<string, string>} */
  // A form without "charset=UTF-8", which Node adds by itself and TikTok refuses ("The request parameters are malformed").
  const headers = { ...(o.json ? { 'Content-Type': 'application/json; charset=UTF-8' } : o.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(o.length ? { 'Content-Length': String(o.length) } : {}), ...o.headers };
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
  const failed = !r.ok || (!o.plain && ((e && typeof e === 'object' && e.code !== undefined && e.code !== 'ok') || typeof e === 'string'));
  if (failed) {
    const code = typeof e === 'object' ? e?.code : e;
    const message = str(e?.error_user_msg || e?.message || data.error_description || data.message || code) || `HTTP ${r.status}`;
    throw new NetworkError(message, { status: r.status, code: str(code), reconnect: r.status === 401 || code === 190 || code === 'invalid_grant' || code === 'access_token_invalid' });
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

const SITE = 'https://psiprod.com'; // www redirects here, and TikTok does not follow
/** Address of a file of the media library as the networks see it. */
export const publicUrl = (/** @type {string} */ path) => (/^https:\/\//.test(path) ? path : `${env('SOCIAL_MEDIA_ORIGIN') || SITE}${path}`);

/** The file itself, after the redirect of /api/media/f/ to the storage. @param {string} path */
export async function directUrl(path) {
  let url = publicUrl(path);
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) }).catch(() => null);
    await r?.body?.cancel().catch(() => {});
    const to = r && r.status >= 300 && r.status < 400 ? r.headers.get('location') : '';
    if (!to) break;
    url = new URL(to, url).href;
  }
  return url;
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
/** Whether these keys belong to a Meta app: it answers with a token of its own. @param {string} id @param {string} secret */
export const checkMeta = (id, secret) => get(`${META}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' })}`);
export const configured = (/** @type {Provider} */ p) => PROVIDERS[p].keys.every((k) => env(k));

const META_SCOPES = ['pages_show_list', 'business_management', 'pages_read_engagement', 'pages_manage_posts', 'pages_read_user_content', 'pages_manage_engagement', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_insights'];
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

/** The first comment, under a post that is already public: when it is refused, the post stays published. @param {Account} a @param {Post} post @param {string} id */
async function firstComment(a, post, id) {
  if (!post.options.comment) return '';
  try {
    await meta(`${id}/comments`, a.token, { message: post.options.comment }, 'POST');
    return '';
  } catch {
    return 'comment_failed';
  }
}

/** @param {Account} a @param {Post} post @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function facebookStory(a, post, sending) {
  const m = post.media[0];
  let r;
  if (isVideo(m)) {
    const start = await meta(`${a.external_id}/video_stories`, a.token, { upload_phase: 'start' }, 'POST');
    if (!/^https:\/\/rupload\.facebook\.com\//.test(str(start.upload_url))) throw new NetworkError('facebook_refused');
    await call(start.upload_url, { method: 'POST', headers: { Authorization: `OAuth ${a.token}`, file_url: await directUrl(m.path) }, timeout: 120_000 });
    await sending({});
    r = await meta(`${a.external_id}/video_stories`, a.token, { upload_phase: 'finish', video_id: str(start.video_id) }, 'POST');
  } else {
    const photo = await meta(`${a.external_id}/photos`, a.token, { url: publicUrl(m.path), published: 'false' }, 'POST');
    await sending({});
    r = await meta(`${a.external_id}/photo_stories`, a.token, { photo_id: str(photo.id) }, 'POST');
  }
  const seen = await meta(`${a.external_id}/stories`, a.token, { fields: 'post_id,url', limit: '10' }).catch(() => ({}));
  return { state: 'published', id: str(r.post_id), permalink: str((seen.data || []).find((/** @type {any} */ x) => str(x.post_id) === str(r.post_id))?.url) };
}

/** @param {Account} a @param {Post} post @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function facebook(a, post, sending) {
  if (isStory('facebook', post)) return facebookStory(a, post, sending);
  const video = post.media.find(isVideo);
  if (video) {
    const file_url = await directUrl(video.path);
    await sending({});
    const r = await meta(`${a.external_id}/videos`, a.token, { file_url, description: post.body, ...(post.title ? { title: post.title } : {}) }, 'POST');
    return { state: 'published', id: str(r.id), permalink: `https://www.facebook.com/${str(r.id)}`, note: await firstComment(a, post, str(r.id)) };
  }
  /** @type {Record<string, string>} */
  const attached = {};
  for (const [i, m] of post.media.entries()) {
    const photo = await meta(`${a.external_id}/photos`, a.token, { url: publicUrl(m.path), published: 'false', ...(m.alt ? { alt_text_custom: m.alt } : {}) }, 'POST');
    attached[`attached_media[${i}]`] = JSON.stringify({ media_fbid: photo.id });
  }
  await sending({});
  // A link in a text without a picture gets its preview.
  const link = post.media.length ? '' : /https?:\/\/[^\s]+/.exec(post.body)?.[0] || '';
  const r = await meta(`${a.external_id}/feed`, a.token, { message: post.body, ...attached, ...(link ? { link } : {}) }, 'POST');
  const seen = await meta(str(r.id), a.token, { fields: 'permalink_url' }).catch(() => ({}));
  return { state: 'published', id: str(r.id), permalink: str(seen.permalink_url) || `https://www.facebook.com/${str(r.id)}`, note: await firstComment(a, post, str(r.id)) };
}

/** @param {Account} a @param {Post} post @param {Step} step @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function instagram(a, post, step, sending) {
  const story = isStory('instagram', post);
  const { cover, collaborators } = post.options;
  const file = async (/** @type {Media} */ m) => (isVideo(m) ? { video_url: await directUrl(m.path) } : { image_url: publicUrl(m.path), ...(m.alt && !story ? { alt_text: m.alt } : {}) });
  /** Of the whole post, not of one file. @type {Record<string, string>} */
  const about = story ? {} : { caption: post.body, ...(collaborators.length ? { collaborators: JSON.stringify(collaborators) } : {}) };
  const make = async (/** @type {Record<string, string>} */ p) => str((await meta(`${a.external_id}/media`, a.token, p, 'POST')).id);
  const several = post.media.length > 1;
  if (!step.parts && !step.container) {
    if (several) step = { parts: await Promise.all(post.media.map(async (m) => make({ ...(await file(m)), is_carousel_item: 'true', ...(isVideo(m) ? { media_type: 'VIDEO' } : {}) }))) };
    else step = { container: await make({ ...(await file(post.media[0])), ...about, ...(story ? { media_type: 'STORIES' } : isVideo(post.media[0]) ? { media_type: 'REELS', ...(cover ? { cover_url: publicUrl(cover.path) } : {}) } : {}) }) };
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
    if (!step.container && (await ready(step.parts))) step = { container: await make({ media_type: 'CAROUSEL', children: step.parts.join(','), ...about }) };
    if (step.container && (await ready([step.container]))) {
      await sending(step);
      const r = await meta(`${a.external_id}/media_publish`, a.token, { creation_id: step.container }, 'POST');
      const seen = await meta(str(r.id), a.token, { fields: 'permalink' }).catch(() => ({}));
      return { state: 'published', id: str(r.id), permalink: str(seen.permalink), note: story ? '' : await firstComment(a, post, str(r.id)) };
    }
    await wait(2500);
  }
  return { state: 'working', step };
}

/**
 * YouTube without a video is a post of the Community. Its API is reserved for a few partners until 2027
 * (developers.google.com/youtube/data/reference/rest/v3/posts): the person finishes it by hand, with the text and the photos.
 * @param {Network} network @param {Post} post
 */
export const byHand = (network, post) => network === 'youtube' && !post.media.some(isVideo);

/** @param {Account} a @param {Post} post @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function youtube(a, post, sending) {
  const video = /** @type {Media} */ (post.media.find(isVideo));
  const { body, size } = await openFile(video);
  // The hashtags are also the keywords of the video: 500 characters in all.
  let room = 500;
  const tags = post.options.hashtags.filter((t) => (room -= t.length + 1) >= 0);
  const start = await call('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    headers: { ...bearer(a.token), 'X-Upload-Content-Type': video.mime, 'X-Upload-Content-Length': String(size) },
    // YouTube refuses < and > in both texts.
    json: { snippet: { title: post.title.replace(/[<>]/g, '').slice(0, 100), description: post.body.replace(/[<>]/g, ''), ...(tags.length ? { tags } : {}) }, status: { privacyStatus: post.options.visibility, selfDeclaredMadeForKids: false } },
  });
  const to = start.headers.get('location');
  if (!to) throw new NetworkError('youtube_refused');
  await sending({});
  const { data } = await call(to, { method: 'PUT', headers: { 'Content-Type': video.mime }, body, length: size, timeout: 280_000 });
  let note = '';
  if (post.options.cover) {
    // Only channels verified by phone may choose their cover: without it, the video stays published.
    try {
      const pic = await openFile(post.options.cover);
      await call(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${enc(str(data.id))}`, { headers: { ...bearer(a.token), 'Content-Type': post.options.cover.mime }, body: pic.body, length: pic.size, timeout: 60_000 });
    } catch {
      note = 'cover_failed';
    }
  }
  return { state: 'published', id: str(data.id), permalink: `https://www.youtube.com/watch?v=${enc(str(data.id))}`, note };
}

/** LinkedIn's "little text": its own signs are escaped, # stays so that hashtags work. */
const littleText = (/** @type {string} */ s) => s.replace(/[\\|{}@[\]()<>*_~]/g, '\\$&');

/** @param {Account} a @param {Post} post @param {Step} step @param {(step: Step) => Promise<void>} sending @returns {Promise<Outcome>} */
async function linkedin(a, post, step, sending) {
  const headers = linkedinHeaders(a.token);
  const rest = 'https://api.linkedin.com/rest';
  const video = post.media.find(isVideo);
  const { cover } = post.options;
  /** @type {any} */
  let content;
  if (video) {
    if (!step.video) {
      const { body, size } = await openFile(video);
      const { value } = (await call(`${rest}/videos?action=initializeUpload`, { headers, json: { initializeUploadRequest: { owner: a.external_id, fileSizeBytes: size, uploadCaptions: false, uploadThumbnail: !!cover } } })).data;
      if (cover && value.thumbnailUploadUrl) {
        const pic = await openFile(cover);
        await call(value.thumbnailUploadUrl, { method: 'PUT', headers: { 'media-type-family': 'STILLIMAGE', 'Content-Type': 'application/octet-stream' }, body: pic.body, length: pic.size, timeout: 60_000 });
      }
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
      images.push({ id: value.image, ...(m.alt && post.media.length > 1 ? { altText: m.alt } : {}) });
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
