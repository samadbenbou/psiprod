// @ts-check
/**
 * Media library.
 *  - On Vercel with a Blob store (BLOB_READ_WRITE_TOKEN), files go straight from the browser to Vercel Blob
 *    (client uploads): this API only hands out short-lived upload tokens and records the uploaded file.
 *  - With an S3-compatible storage instead (e.g. Neon storage: AWS_ENDPOINT_URL_S3 + AWS_ACCESS_KEY_ID +
 *    AWS_SECRET_ACCESS_KEY), the browser PUTs the file to a short-lived signed URL (or through this API for
 *    files up to 4 MB when the storage refuses browser uploads), and files are served from /api/media/f/<key>
 *    (pictures directly, the rest by a redirect to a signed URL), so the bucket can stay private. See api/_lib/s3.js.
 *  - Locally (`npm run dev`), files are stored in .local-uploads/ and served from /uploads/.
 * Bundled site assets (/media/...) are listed read-only from a manifest generated at build time.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { handleUpload } from '@vercel/blob/client';
import { del, put } from '@vercel/blob';
import { one, query, rows } from './db.js';
import { HttpError, header, originOf, readRaw, slugify, str } from './http.js';
import { presignUrl, s3Bucket, s3Config, s3EnsureCors, s3Error, s3PublicUrl, s3Request } from './s3.js';
import bundled from './media-manifest.js';

export const UPLOAD_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
};
const MAX_UPLOAD = 200 * 1024 * 1024;

export const LOCAL_UPLOAD_DIR = path.join(process.cwd(), '.local-uploads');

/** Files up to this size can also go through the API (Vercel functions accept ~4.5 MB request bodies). */
export const PROXY_MAX = 4 * 1024 * 1024;

/**
 * 'blob' with a Vercel Blob store connected, 's3' with an S3-compatible storage (Neon storage, R2, S3...),
 * 'local' in local development, otherwise 'none'.
 */
export function uploadMode() {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'blob';
  if (s3Config()) return 's3';
  if (process.env.PSI_LOCAL_UPLOADS === '1') return 'local';
  return 'none';
}

/** Object keys we create: uploads/2026/12/<slug>-<8 hex>.<ext> */
const S3_KEY_RE = /^uploads\/\d{4}\/\d{2}\/[a-z0-9-]{1,80}-[a-f0-9]{8}\.[a-z0-9]{2,5}$/;
const S3_PREFIX = '/api/media/f/';
/** Path stored in the media table for an S3 object. @param {string} key */
const s3Path = (key) => s3PublicUrl(key) || `${S3_PREFIX}${key}`;
/** Key of a stored S3 media path, or ''. @param {string} p */
function s3KeyOf(p) {
  if (p.startsWith(S3_PREFIX)) return p.slice(S3_PREFIX.length);
  const pub = s3PublicUrl('x').slice(0, -1);
  if (pub && p.startsWith(pub)) {
    try {
      return decodeURIComponent(p.slice(pub.length));
    } catch {
      return '';
    }
  }
  return '';
}
/** @param {string} key */
function checkKey(key) {
  if (!S3_KEY_RE.test(key)) throw new HttpError(400, 'upload_failed');
  return key;
}
const s3 = () => {
  const cfg = s3Config();
  if (!cfg) throw new HttpError(503, 'storage_not_configured');
  return cfg;
};
/** Origins allowed to PUT into the bucket from the browser. @param {import('node:http').IncomingMessage} req */
const uploadOrigins = (req) => {
  const o = header(req, 'origin').trim();
  return [originOf(req), /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) ? o : '', 'https://www.psiprod.com', 'https://psiprod.com'];
};

/**
 * S3 step 1: a signed URL for one file (and the API fallback for small files).
 * @param {import('node:http').IncomingMessage} req @param {Record<string, any>} body
 */
export async function s3Slot(req, body) {
  if (uploadMode() !== 's3') throw new HttpError(503, 'storage_not_configured');
  const cfg = s3();
  const mime = str(body.mime);
  const ext = /** @type {Record<string, string>} */ (UPLOAD_TYPES)[mime];
  if (!ext) throw new HttpError(415, 'file_type_not_allowed', { mime });
  const size = Number(body.size) || 0;
  if (size <= 0 || size > MAX_UPLOAD) throw new HttpError(413, 'file_too_large');
  const d = new Date();
  const base = slugify(str(body.name).replace(/\.[^.]+$/, '')).slice(0, 60) || 'file';
  const key = `uploads/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${base}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const bucket = await s3Bucket(cfg);
  const cors = await s3EnsureCors(cfg, bucket, uploadOrigins(req));
  return {
    key,
    url: presignUrl(cfg, { method: 'PUT', bucket, key, contentType: mime, expires: 900 }),
    headers: { 'Content-Type': mime },
    path: s3Path(key),
    proxyMax: PROXY_MAX,
    cors: cors.ok,
  };
}

/**
 * S3 fallback: the file body goes through the API (small files only), e.g. when the storage has no CORS for browsers.
 * @param {import('node:http').IncomingMessage} req @param {string} key
 */
export async function s3ProxyUpload(req, key) {
  if (uploadMode() !== 's3') throw new HttpError(503, 'storage_not_configured');
  const cfg = s3();
  checkKey(key);
  const mime = header(req, 'content-type').split(';')[0].trim();
  const ext = /** @type {Record<string, string>} */ (UPLOAD_TYPES)[mime];
  if (!ext || !key.endsWith(`.${ext}`)) throw new HttpError(415, 'file_type_not_allowed', { mime });
  let data = await readRaw(req, PROXY_MAX + 512 * 1024);
  if (!data.length) throw new HttpError(400, 'upload_failed');
  if (mime === 'image/svg+xml') data = Buffer.from(sanitizeSvg(data.toString('utf8')), 'utf8');
  const bucket = await s3Bucket(cfg);
  const r = await s3Request(cfg, { method: 'PUT', bucket, key, body: data, headers: { 'content-type': mime, 'cache-control': 'public, max-age=31536000, immutable' } });
  if (!r.ok) {
    console.error('PSIPROD S3 upload failed:', s3Error(r));
    throw new HttpError(502, 'storage_upload_failed', { detail: s3Error(r) });
  }
  return { ok: true, key, size: data.length };
}

/** Pictures sent by this API itself: any type but SVG, which stays on the storage's own address. */
const PICTURE_TYPES = /** @type {Record<string, string>} */ ({ jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' });

/**
 * A picture read from the storage, asked for a second time if it does not answer. null when it is too heavy for a
 * Vercel response or cannot be read.
 * @param {string} url
 */
async function readPicture(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        if (Number(r.headers.get('content-length')) > PROXY_MAX) {
          await r.body?.cancel();
          return null;
        }
        const data = Buffer.from(await r.arrayBuffer());
        return data.length && data.length <= PROXY_MAX ? data : null;
      }
      await r.body?.cancel();
      if (r.status < 500 && r.status !== 429) return null;
    } catch (e) {
      console.error('PSIPROD picture not read from storage:', /** @type {any} */ (e)?.message || e);
    }
  }
  return null;
}

/**
 * Public file URL for S3 storage: /api/media/f/<key>.
 * Pictures are sent from here and kept by Vercel's edge and the browser (a key is never reused), so a page does not
 * depend on the storage answering each visitor. Videos, PDF, SVG and pictures over 4 MB are redirected to a signed URL
 * (valid 7 days, the same for a whole hour so browsers and the CDN can cache it).
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {string} key
 */
export async function s3FileRoute(req, res, key) {
  const cfg = s3Config();
  if (!cfg || !S3_KEY_RE.test(key) || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.end('Not found');
    return;
  }
  const hour = new Date();
  hour.setUTCMinutes(0, 0, 0);
  const bucket = await s3Bucket(cfg);
  const signed = presignUrl(cfg, { method: 'GET', bucket, key, expires: 7 * 24 * 3600, date: hour });
  const type = PICTURE_TYPES[key.slice(key.lastIndexOf('.') + 1)];
  if (type && req.method === 'GET') {
    const data = await readPicture(signed);
    if (data) {
      res.statusCode = 200;
      res.setHeader('Content-Type', type);
      res.setHeader('Content-Length', String(data.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=604800, s-maxage=2592000');
      res.end(data);
      return;
    }
  }
  res.statusCode = 302;
  res.setHeader('Location', signed);
  res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600');
  res.end();
}

/**
 * Storage check for the admin: which storage is connected and whether a test file can be written, read and deleted.
 * Shows variable NAMES only, never values.
 * @param {import('node:http').IncomingMessage} req
 */
export async function storageDiagnostics(req) {
  const has = (/** @type {string} */ k) => !!(process.env[k] || '').trim();
  const env = Object.fromEntries(
    ['BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID', 'S3_ENDPOINT', 'AWS_ENDPOINT_URL_S3', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'AWS_REGION', 'S3_BUCKET', 'S3_PUBLIC_URL'].map((k) => [k, has(k)]),
  );
  const mode = uploadMode();
  /** @type {{ id: string, ok: boolean, detail?: string }[]} */
  const checks = [];
  /** @type {Record<string, string>} */
  const info = {};
  if (mode === 's3') {
    const cfg = s3();
    info.endpoint = cfg.host;
    info.region = cfg.region;
    let bucket = '';
    try {
      bucket = await s3Bucket(cfg);
      info.bucket = bucket;
      checks.push({ id: 'bucket', ok: true, detail: bucket });
    } catch (e) {
      checks.push({ id: 'bucket', ok: false, detail: /** @type {any} */ (e)?.extra?.detail || String(/** @type {any} */ (e)?.message || e) });
    }
    if (bucket) {
      const cors = await s3EnsureCors(cfg, bucket, uploadOrigins(req));
      checks.push({ id: 'cors', ok: cors.ok, detail: cors.ok ? undefined : cors.detail });
      const key = `uploads/check/psiprod-check-${crypto.randomBytes(4).toString('hex')}.txt`;
      const text = `PSIPROD storage check ${new Date().toISOString()}`;
      const put = await s3Request(cfg, { method: 'PUT', bucket, key, body: text, headers: { 'content-type': 'text/plain' } }).catch((e) => ({ ok: false, status: 0, text: String(e?.message || e) }));
      checks.push({ id: 'write', ok: put.ok, detail: put.ok ? undefined : s3Error(put) });
      if (put.ok) {
        const got = await fetch(presignUrl(cfg, { method: 'GET', bucket, key, expires: 120 }), { signal: AbortSignal.timeout(15000) })
          .then(async (r) => ({ ok: r.ok && (await r.text()) === text, status: r.status }))
          .catch((e) => ({ ok: false, status: 0, err: String(e?.message || e) }));
        checks.push({ id: 'read', ok: got.ok, detail: got.ok ? undefined : `HTTP ${got.status}` });
        const del = await s3Request(cfg, { method: 'DELETE', bucket, key }).catch((e) => ({ ok: false, status: 0, text: String(e?.message || e) }));
        checks.push({ id: 'delete', ok: del.ok || del.status === 204, detail: del.ok || del.status === 204 ? undefined : s3Error(del) });
      }
    }
  } else if (mode === 'blob') {
    checks.push({ id: 'blob_token', ok: true });
  }
  return { mode, env, info, checks, ok: mode !== 'none' && checks.every((c) => c.ok) };
}

const MIME_BY_EXT = /** @type {Record<string, string>} */ ({
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  svg: 'image/svg+xml', avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm',
});

export async function mediaList() {
  const items = (await rows('SELECT * FROM media ORDER BY created_at DESC, id DESC')).map((m) => ({
    id: Number(m.id), path: m.path, name: m.original_name, mime: m.mime, size: Number(m.size),
    width: Number(m.width), height: Number(m.height), created_at: m.created_at, bundled: false,
  }));
  const assets = bundled.map((/** @type {{ path: string, size: number }} */ f) => ({
    id: null, path: f.path, name: f.path.split('/').pop() || f.path,
    mime: MIME_BY_EXT[(f.path.split('.').pop() || '').toLowerCase()] || 'application/octet-stream',
    size: f.size, width: 0, height: 0, created_at: null, bundled: true,
  }));
  return [...items, ...assets];
}

const isBlobUrl = (/** @type {string} */ u) => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && url.hostname.endsWith('.blob.vercel-storage.com');
  } catch {
    return false;
  }
};

/**
 * Step 1 of a Vercel Blob client upload: the browser asks for a token for one file.
 * @param {import('node:http').IncomingMessage} req @param {Record<string, any>} body
 */
export async function blobToken(req, body) {
  if (uploadMode() !== 'blob') throw new HttpError(503, 'storage_not_configured');
  if (body?.type !== 'blob.generate-client-token') throw new HttpError(400, 'upload_failed');
  return handleUpload({
    body: /** @type {any} */ (body),
    request: /** @type {any} */ (req),
    onBeforeGenerateToken: async (pathname) => {
      if (!/^uploads\/\d{4}\/\d{2}\/[a-z0-9-]{1,80}\.[a-z0-9]{2,5}$/.test(pathname)) throw new HttpError(400, 'upload_failed');
      return { allowedContentTypes: Object.keys(UPLOAD_TYPES), maximumSizeInBytes: MAX_UPLOAD, addRandomSuffix: true };
    },
  });
}

/** Step 2: record a finished Blob / S3 upload in the media table. @param {Record<string, any>} body */
export async function registerUpload(body) {
  if (uploadMode() === 's3') {
    const cfg = s3();
    const key = checkKey(str(body.key));
    const mime = str(body.mime);
    if (!(mime in UPLOAD_TYPES) || !key.endsWith(`.${/** @type {Record<string, string>} */ (UPLOAD_TYPES)[mime]}`)) throw new HttpError(415, 'file_type_not_allowed', { mime });
    const bucket = await s3Bucket(cfg);
    const head = await s3Request(cfg, { method: 'HEAD', bucket, key });
    if (!head.ok) throw new HttpError(400, 'upload_failed', { detail: `HTTP ${head.status}` });
    const size = Number(head.headers.get('content-length')) || Number(body.size) || 0;
    return insertMedia(s3Path(key), str(body.name).slice(0, 250) || key.split('/').pop() || 'file', mime, size, Number(body.width) || 0, Number(body.height) || 0);
  }
  if (uploadMode() !== 'blob') throw new HttpError(503, 'storage_not_configured');
  const url = str(body.url);
  const mime = str(body.mime);
  if (!isBlobUrl(url) || !new URL(url).pathname.startsWith('/uploads/')) throw new HttpError(400, 'upload_failed');
  if (!(mime in UPLOAD_TYPES)) throw new HttpError(415, 'file_type_not_allowed', { mime });
  return insertMedia(url, str(body.name).slice(0, 250) || url.split('/').pop() || 'file', mime, Number(body.size) || 0, Number(body.width) || 0, Number(body.height) || 0);
}

/**
 * Local development upload: raw file body, name and type in headers.
 * @param {import('node:http').IncomingMessage} req
 */
export async function localUpload(req) {
  if (uploadMode() !== 'local') throw new HttpError(503, 'storage_not_configured');
  const mime = header(req, 'content-type').split(';')[0].trim();
  if (!(mime in UPLOAD_TYPES)) throw new HttpError(415, 'file_type_not_allowed', { mime });
  let data = await readRaw(req, MAX_UPLOAD);
  if (!data.length) throw new HttpError(400, 'upload_failed');
  if (mime === 'image/svg+xml') data = Buffer.from(sanitizeSvg(data.toString('utf8')), 'utf8');
  let name = 'file';
  try {
    name = decodeURIComponent(header(req, 'x-file-name')) || 'file';
  } catch {
    /* keep default */
  }
  const ext = /** @type {Record<string, string>} */ (UPLOAD_TYPES)[mime];
  const d = new Date();
  const sub = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const base = `${slugify(name.replace(/\.[^.]+$/, '')).slice(0, 60)}-${crypto.randomBytes(4).toString('hex')}`;
  fs.mkdirSync(path.join(LOCAL_UPLOAD_DIR, sub), { recursive: true });
  fs.writeFileSync(path.join(LOCAL_UPLOAD_DIR, sub, `${base}.${ext}`), data);
  return insertMedia(`/uploads/${sub}/${base}.${ext}`, name.slice(0, 250), mime, data.length, Number(header(req, 'x-width')) || 0, Number(header(req, 'x-height')) || 0);
}

/**
 * Small image or PDF sent through the API (webmail signatures), whichever storage is connected.
 * Raw body, name in x-file-name. SVG is refused: mail programs do not show it.
 * @param {import('node:http').IncomingMessage} req
 */
export async function apiUpload(req) {
  const mime = header(req, 'content-type').split(';')[0].trim();
  const ext = /** @type {Record<string, string>} */ (UPLOAD_TYPES)[mime];
  if (!ext || !/^image\/(?!svg)|^application\/pdf$/.test(mime)) throw new HttpError(415, 'file_type_not_allowed', { mime });
  const mode = uploadMode();
  if (mode === 'none') throw new HttpError(503, 'storage_not_configured');
  if (Number(header(req, 'content-length')) > PROXY_MAX) throw new HttpError(413, 'file_too_large');
  if (mode === 'local') return localUpload(req);
  let name = 'file';
  try {
    name = decodeURIComponent(header(req, 'x-file-name')).slice(0, 250) || 'file';
  } catch {
    /* keep default */
  }
  if (mode === 's3') {
    const slot = await s3Slot(req, { mime, name, size: 1 });
    const done = await s3ProxyUpload(req, slot.key);
    return insertMedia(slot.path, name, mime, done.size, 0, 0);
  }
  const data = await readRaw(req, PROXY_MAX);
  if (!data.length) throw new HttpError(400, 'upload_failed');
  const d = new Date();
  const base = slugify(name.replace(/\.[^.]+$/, '')).slice(0, 60) || 'file';
  const blob = await put(`uploads/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${base}.${ext}`, data, { access: 'public', contentType: mime, addRandomSuffix: true });
  return insertMedia(blob.url, name, mime, data.length, 0, 0);
}

/**
 * Remove active content from an SVG (scripts, event handlers, javascript: links, embedded HTML).
 * Logos are shown with <img>, where scripts never run, but a sanitised file is also safe to open directly.
 * @param {string} svg
 */
export function sanitizeSvg(svg) {
  let out = String(svg)
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<(script|foreignObject|iframe|object|embed)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|foreignObject|iframe|object|embed)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("|')\s*(javascript|data:text\/html)[^"']*\2/gi, '');
  if (!/<svg[\s>]/i.test(out)) throw new HttpError(415, 'file_type_not_allowed', { mime: 'image/svg+xml' });
  return out;
}

/** @param {string} p @param {string} name @param {string} mime @param {number} size @param {number} width @param {number} height */
async function insertMedia(p, name, mime, size, width, height) {
  const r = await query('INSERT INTO media (path, original_name, mime, size, width, height) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at', [p, name, mime, size, width, height]);
  return { id: Number(r.rows[0].id), path: p, name, mime, size, width, height, created_at: r.rows[0].created_at, bundled: false };
}

export async function mediaDelete(/** @type {number} */ id) {
  const m = await one('SELECT path FROM media WHERE id = $1', [id]);
  if (!m) throw new HttpError(404, 'not_found');
  const p = String(m.path);
  const s3Key = s3KeyOf(p);
  if (isBlobUrl(p) && process.env.BLOB_READ_WRITE_TOKEN) {
    await del(p).catch((e) => console.error('PSIPROD blob delete failed:', e?.message));
  } else if (s3Key && S3_KEY_RE.test(s3Key) && s3Config()) {
    const cfg = s3();
    const r = await s3Request(cfg, { method: 'DELETE', bucket: await s3Bucket(cfg), key: s3Key }).catch((e) => ({ ok: false, status: 0, text: String(e?.message || e) }));
    if (!r.ok && r.status !== 204 && r.status !== 404) console.error('PSIPROD S3 delete failed:', s3Error(r));
  } else if (p.startsWith('/uploads/') && !p.includes('..')) {
    fs.rmSync(path.join(LOCAL_UPLOAD_DIR, p.slice('/uploads/'.length)), { force: true });
  }
  await query('DELETE FROM media WHERE id = $1', [id]);
}
