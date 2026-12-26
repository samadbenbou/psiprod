// @ts-check
/**
 * Minimal S3-compatible client (AWS Signature V4, no SDK): used for the media library when the project has an
 * S3-compatible object storage connected instead of Vercel Blob — e.g. Neon storage (AWS_ENDPOINT_URL_S3),
 * Cloudflare R2, AWS S3, Tigris, MinIO.
 *
 * Environment (the first one set wins):
 *   endpoint  S3_ENDPOINT | AWS_ENDPOINT_URL_S3 | AWS_ENDPOINT_URL
 *   keys      S3_ACCESS_KEY_ID + S3_SECRET_ACCESS_KEY | AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY
 *   region    S3_REGION | AWS_REGION | "auto"
 *   bucket    S3_BUCKET | AWS_S3_BUCKET | BUCKET_NAME  (optional: otherwise the store's only/first bucket, or a new "psiprod-media")
 *   S3_PUBLIC_URL  optional public base URL of the bucket (CDN / public bucket); without it files are served through
 *                  short signed redirects, so the bucket can stay private.
 * Requests use path-style URLs (<endpoint>/<bucket>/<key>), which every S3-compatible service accepts.
 */
import crypto from 'node:crypto';
import { HttpError } from './http.js';

/** @typedef {{ endpoint: string, host: string, accessKeyId: string, secretAccessKey: string, region: string, sessionToken: string }} S3Config */

/** "br-x.storage.c-9.eu-central-1.aws.neon.tech" -> "eu-central-1". @param {string} host */
const regionOfHost = (host) => /(?:^|[.-])((?:us|eu|ap|sa|ca|me|af|il|mx)-(?:north|south|east|west|central|northeast|southeast|northwest|southwest)-\d)(?:\.|$)/.exec(host)?.[1] || '';

/** @returns {S3Config | null} */
export function s3Config() {
  const endpoint = (process.env.S3_ENDPOINT || process.env.AWS_ENDPOINT_URL_S3 || process.env.AWS_ENDPOINT_URL || '').trim().replace(/\/+$/, '');
  const own = !!process.env.S3_ACCESS_KEY_ID;
  const accessKeyId = ((own ? process.env.S3_ACCESS_KEY_ID : process.env.AWS_ACCESS_KEY_ID) || '').trim();
  const secretAccessKey = ((own ? process.env.S3_SECRET_ACCESS_KEY : process.env.AWS_SECRET_ACCESS_KEY) || '').trim();
  if (!endpoint || !accessKeyId || !secretAccessKey) return null;
  let host;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    host = u.host;
  } catch {
    return null;
  }
  return {
    endpoint,
    host,
    accessKeyId,
    secretAccessKey,
    // The region written in the endpoint host wins over AWS_REGION, which the hosting platform may set for itself.
    region: (process.env.S3_REGION || regionOfHost(host) || process.env.AWS_REGION || 'auto').trim(),
    // Only an explicit S3 session token: the hosting platform may set AWS_SESSION_TOKEN for its own role.
    sessionToken: (process.env.S3_SESSION_TOKEN || '').trim(),
  };
}

/** RFC 3986 encoding, as Signature V4 requires. @param {string} s */
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
/** @param {string} key */
const encodeKey = (key) => key.split('/').map(rfc3986).join('/');
/** @param {string | Buffer} data */
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
/** @param {crypto.BinaryLike} key @param {string} data */
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/** @param {Date} d */
function stamps(d) {
  const amzDate = d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return { amzDate, date: amzDate.slice(0, 8) };
}

/** @param {S3Config} cfg @param {string} date */
function signingKey(cfg, date) {
  return hmac(hmac(hmac(hmac(`AWS4${cfg.secretAccessKey}`, date), cfg.region), 's3'), 'aws4_request');
}

/** @param {Record<string, string>} params */
const canonicalQuery = (params) =>
  Object.keys(params)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(params[k])}`)
    .join('&');

/** @param {string} bucket @param {string} key */
const objectPath = (bucket, key) => `/${rfc3986(bucket)}${key ? `/${encodeKey(key)}` : ''}`;

/**
 * Presigned URL (query-string signature) for GET / PUT / HEAD / DELETE of one object.
 * @param {S3Config} cfg
 * @param {{ method: string, bucket: string, key: string, expires?: number, contentType?: string, date?: Date, query?: Record<string, string> }} o `query`: e.g. the name of a download.
 */
export function presignUrl(cfg, { method, bucket, key, expires = 900, contentType, date = new Date(), query: more = {} }) {
  const { amzDate, date: day } = stamps(date);
  const scope = `${day}/${cfg.region}/s3/aws4_request`;
  /** @type {Record<string, string>} */
  const headers = { host: cfg.host };
  if (contentType) headers['content-type'] = contentType;
  const signedHeaders = Object.keys(headers).sort().join(';');
  /** @type {Record<string, string>} */
  const params = {
    ...more,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(Math.max(1, Math.min(604800, Math.floor(expires)))),
    'X-Amz-SignedHeaders': signedHeaders,
  };
  if (cfg.sessionToken) params['X-Amz-Security-Token'] = cfg.sessionToken;
  const path = objectPath(bucket, key);
  const query = canonicalQuery(params);
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((h) => `${h}:${headers[h].trim()}\n`)
    .join('');
  const canonical = [method, path, query, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signature = crypto.createHmac('sha256', signingKey(cfg, day)).update(toSign).digest('hex');
  return `${cfg.endpoint}${path}?${query}&X-Amz-Signature=${signature}`;
}

/**
 * Signed request (Authorization header).
 * @param {S3Config} cfg
 * @param {{ method: string, bucket?: string, key?: string, query?: Record<string, string>, body?: Buffer | string, headers?: Record<string, string> }} o
 */
export async function s3Request(cfg, { method, bucket = '', key = '', query = {}, body, headers = {} }) {
  const { amzDate, date: day } = stamps(new Date());
  const scope = `${day}/${cfg.region}/s3/aws4_request`;
  const payload = body === undefined ? '' : body;
  const payloadHash = sha256(payload);
  /** @type {Record<string, string>} */
  const h = { host: cfg.host, 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash };
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = String(v);
  if (cfg.sessionToken) h['x-amz-security-token'] = cfg.sessionToken;
  const names = Object.keys(h).sort();
  const signedHeaders = names.join(';');
  const path = bucket ? objectPath(bucket, key) : '/';
  const q = canonicalQuery(query);
  const canonical = [method, path, q, names.map((n) => `${n}:${h[n].trim().replace(/\s+/g, ' ')}\n`).join(''), signedHeaders, payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signature = crypto.createHmac('sha256', signingKey(cfg, day)).update(toSign).digest('hex');
  const { host, ...send } = h;
  void host;
  send.authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const res = await fetch(`${cfg.endpoint}${path}${q ? `?${q}` : ''}`, {
    method,
    headers: send,
    body: body === undefined || method === 'GET' || method === 'HEAD' ? undefined : body,
    signal: AbortSignal.timeout(20000),
  });
  const text = method === 'HEAD' ? '' : await res.text();
  return { status: res.status, ok: res.ok, headers: res.headers, text };
}

/** Readable error code from an S3 XML error body. @param {{ status: number, text: string }} r */
export function s3Error(r) {
  const code = /<Code>([^<]+)<\/Code>/.exec(r.text)?.[1] || `HTTP ${r.status}`;
  const msg = /<Message>([^<]+)<\/Message>/.exec(r.text)?.[1] || '';
  return msg ? `${code}: ${msg}` : code;
}

const BUCKET_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const DEFAULT_BUCKET = 'psiprod-media';
/** @type {string | null} */
let bucketCache = null;

/**
 * Bucket used for uploads: from the environment, else the store's bucket (one named like the site first),
 * else a new private bucket "psiprod-media".
 * @param {S3Config} cfg
 */
export async function s3Bucket(cfg) {
  const env = (process.env.S3_BUCKET || process.env.AWS_S3_BUCKET || process.env.BUCKET_NAME || '').trim();
  if (env) return env;
  if (bucketCache) return bucketCache;
  // Asked twice: without the name of the bucket no uploaded file can be shown.
  let list = await s3Request(cfg, { method: 'GET' }).catch(() => null);
  if (!list || list.status >= 500) list = await s3Request(cfg, { method: 'GET' });
  if (list.ok) {
    const names = [...list.text.matchAll(/<Bucket>[\s\S]*?<Name>([^<]+)<\/Name>/g)].map((m) => m[1]);
    const pick = names.find((n) => /psiprod|media|upload/i.test(n)) || names[0];
    if (pick) return (bucketCache = pick);
  }
  const made = await s3Request(cfg, { method: 'PUT', bucket: DEFAULT_BUCKET });
  if (made.ok || /BucketAlreadyOwnedByYou/.test(made.text)) return (bucketCache = DEFAULT_BUCKET);
  throw new HttpError(503, 'storage_bucket_missing', { detail: list.ok ? s3Error(made) : s3Error(list) });
}

/** CORS rule so the browser can PUT files straight into the bucket (best effort: not every service supports it). */
let corsDone = false;
/** @param {S3Config} cfg @param {string} bucket @param {string[]} origins */
export async function s3EnsureCors(cfg, bucket, origins) {
  if (corsDone) return { ok: true, detail: 'cached' };
  const allowed = [...new Set(origins.filter(Boolean))];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?><CORSConfiguration><CORSRule>' +
    allowed.map((o) => `<AllowedOrigin>${o.replace(/[<>&"]/g, '')}</AllowedOrigin>`).join('') +
    '<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod>' +
    '<AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds>' +
    '</CORSRule></CORSConfiguration>';
  const r = await s3Request(cfg, {
    method: 'PUT',
    bucket,
    query: { cors: '' },
    body: xml,
    headers: { 'content-type': 'application/xml', 'content-md5': crypto.createHash('md5').update(xml).digest('base64') },
  }).catch((e) => ({ ok: false, status: 0, text: String(e?.message || e), headers: new Headers() }));
  if (r.ok) corsDone = true;
  return { ok: r.ok, detail: r.ok ? 'set' : s3Error(r) };
}

/** Public URL of an object when S3_PUBLIC_URL is configured, else ''. @param {string} key */
export function s3PublicUrl(key) {
  const base = (process.env.S3_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  return base ? `${base}/${encodeKey(key)}` : '';
}
