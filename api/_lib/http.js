// @ts-check
/** Small HTTP helpers shared by the Vercel functions (plain Node req/res, no framework). */

export const LANGS = /** @type {const} */ (['en', 'fr', 'ar']);

export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code  error code returned to the client as { error: code }
   * @param {Record<string, unknown>} [extra]
   */
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/** @param {number} status @param {string} code @param {Record<string, unknown>} [extra] @returns {never} */
export function fail(status, code, extra) {
  throw new HttpError(status, code, extra);
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} data
 * @param {Record<string, string>} [headers]
 */
export function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', headers['Cache-Control'] || 'no-store');
  for (const [k, v] of Object.entries(headers)) if (k !== 'Cache-Control') res.setHeader(k, v);
  res.end(body);
}

/** @param {import('node:http').IncomingMessage} req @param {string} name */
export function header(req, name) {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] || '' : v || '';
}

/** Client IP as seen by Vercel (or the local dev server). */
export function clientIp(req) {
  const ip = header(req, 'x-real-ip') || header(req, 'x-forwarded-for').split(',')[0].trim() || req.socket?.remoteAddress || '0.0.0.0';
  return ip.slice(0, 45);
}

export function isHttps(req) {
  return header(req, 'x-forwarded-proto') === 'https' || !!(/** @type {any} */ (req.socket)?.encrypted);
}

/** Public origin of the request, e.g. https://www.psiprod.com */
export function originOf(req) {
  const host = header(req, 'x-forwarded-host') || header(req, 'host') || 'www.psiprod.com';
  return `${isHttps(req) ? 'https' : 'http'}://${host.replace(/[^a-z0-9.\-:]/gi, '')}`;
}

/** @param {import('node:http').IncomingMessage} req */
export function cookies(req) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const part of header(req, 'cookie').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      const k = part.slice(0, i).trim();
      try {
        out[k] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        out[k] = part.slice(i + 1).trim();
      }
    }
  }
  return out;
}

/** Read the raw request body (used when the platform has not parsed it). */
export function readRaw(req, limit = 80 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'file_too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * JSON body as an object. Vercel pre-parses JSON into req.body; the local server does the same.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 * @returns {Promise<Record<string, any>>}
 */
export async function jsonBody(req) {
  let body;
  try {
    body = req.body;
  } catch {
    return {}; // invalid JSON
  }
  if (body === undefined) {
    if (!/application\/json/i.test(header(req, 'content-type'))) return {};
    try {
      body = JSON.parse((await readRaw(req, 4 * 1024 * 1024)).toString('utf8') || '{}');
    } catch {
      return {};
    }
  }
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    try {
      body = JSON.parse(body.toString() || '{}');
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? /** @type {Record<string, any>} */ (body) : {};
}

/** Query parameters (Vercel provides req.query; fall back to parsing the URL). */
export function queryOf(req) {
  if (req.query && typeof req.query === 'object') return /** @type {Record<string, string | string[]>} */ (req.query);
  return Object.fromEntries(new URL(req.url || '/', 'http://x').searchParams);
}

/** @param {unknown} v */
export const str = (v) => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v));

export const isEmail = (/** @type {string} */ s) => s.length <= 190 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i.test(s);

/** Length in characters (like mb_strlen). */
export const charLength = (/** @type {string} */ s) => [...s].length;

export function slugify(text) {
  let t = String(text || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!t) t = 'item-' + Math.random().toString(16).slice(2, 8);
  return t.slice(0, 150);
}

export const escapeHtml = (/** @type {unknown} */ s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c] || c);
