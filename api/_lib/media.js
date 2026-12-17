// @ts-check
/**
 * Media library.
 *  - On Vercel, files go straight from the browser to Vercel Blob (client uploads): this API only
 *    hands out short-lived upload tokens and records the uploaded file in the `media` table.
 *  - Locally (`npm run dev`), files are stored in .local-uploads/ and served from /uploads/.
 * Bundled site assets (/media/...) are listed read-only from a manifest generated at build time.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { handleUpload } from '@vercel/blob/client';
import { del } from '@vercel/blob';
import { one, query, rows } from './db.js';
import { HttpError, header, readRaw, slugify, str } from './http.js';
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

/** 'blob' on Vercel with a Blob store connected, 'local' in local development, otherwise 'none'. */
export function uploadMode() {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'blob';
  if (process.env.PSI_LOCAL_UPLOADS === '1') return 'local';
  return 'none';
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

/** Step 2: record a finished Blob upload in the media table. @param {Record<string, any>} body */
export async function registerUpload(body) {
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
  if (isBlobUrl(p) && process.env.BLOB_READ_WRITE_TOKEN) {
    await del(p).catch((e) => console.error('PSIPROD blob delete failed:', e?.message));
  } else if (p.startsWith('/uploads/') && !p.includes('..')) {
    fs.rmSync(path.join(LOCAL_UPLOAD_DIR, p.slice('/uploads/'.length)), { force: true });
  }
  await query('DELETE FROM media WHERE id = $1', [id]);
}
