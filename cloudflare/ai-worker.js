// @ts-check
/**
 * "psiprod-ai": the Cloudflare Worker that gives the site its free AI (Cloudflare Workers AI) without any key.
 * It runs on PSIPROD's Cloudflare account and is not deployed with the site: see docs/VERCEL-SETUP.md, "Free AI".
 *
 * Only the production site can use it. Every request carries the identity token that Vercel signs for the running
 * deployment (https://vercel.com/docs/oidc/reference), and the Worker checks the signature and whose token it is.
 *
 * Same paths and answers as Cloudflare's REST API: POST /v1/chat/completions and POST /run/{model}.
 * Binding: AI (Workers AI). Nothing is stored or logged.
 */
const TEAM = 'samadbenbou';
const OWNER_ID = 'team_bgBhJnRbjFXbXDGzCTFonduI';
const PROJECT_ID = 'prj_D3m8wTRvAxONDNLb2gI1eZGyVskM';
const ISSUERS = [`https://oidc.vercel.com/${TEAM}`, 'https://oidc.vercel.com'];
const AUDIENCE = `https://vercel.com/${TEAM}`;
const KEYS_URL = 'https://oidc.vercel.com/.well-known/jwks';
/** Two photos of an ID card at most, or a voice recording. */
const MAX_BODY = 8_000_000;

/** @type {{ at: number, keys: any[] }} */
let cache = { at: 0, keys: [] };

/** Vercel's public key with this id. Fetched again after an hour, or when the id is new (at most once a minute). */
async function publicKey(/** @type {string} */ kid) {
  const age = Date.now() - cache.at;
  let jwk = cache.keys.find((k) => k.kid === kid);
  if (age > 3_600_000 || (!jwk && age > 60_000)) {
    const res = await fetch(KEYS_URL);
    if (!res.ok) throw new Error('keys');
    cache = { at: Date.now(), keys: /** @type {any} */ (await res.json()).keys || [] };
    jwk = cache.keys.find((k) => k.kid === kid);
  }
  return jwk ? crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']) : null;
}

const bytes = (/** @type {string} */ s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (/** @type {string} */ s) => JSON.parse(new TextDecoder().decode(bytes(s)));

/** True for a valid token of the production site. */
async function allowed(/** @type {string} */ token) {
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

const answer = (/** @type {number} */ status, /** @type {any} */ data) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const refuse = (/** @type {number} */ status, /** @type {number} */ code, /** @type {string} */ message) => answer(status, { success: false, errors: [{ code, message }], result: null });

/** HTTP status of a Workers AI error: developers.cloudflare.com/workers-ai/platform/errors */
function statusOf(/** @type {number} */ code, /** @type {string} */ message) {
  if (code === 3036 || code === 3040 || /daily free allocation/i.test(message)) return 429;
  if (code === 3007 || code === 3046) return 408;
  return code >= 5000 && code < 6000 ? 400 : 502;
}

export default {
  /** @param {Request} request @param {{ AI: { run(model: string, input: any): Promise<any> } }} env */
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST') return refuse(405, 0, 'POST only');
    try {
      if (!(await allowed((request.headers.get('authorization') || '').replace(/^Bearer /, '')))) return refuse(401, 10000, 'Authentication error');
    } catch {
      return refuse(503, 0, 'Identity check unavailable');
    }
    if (Number(request.headers.get('content-length')) > MAX_BODY) return refuse(413, 0, 'Too large');

    /** @type {any} */
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== 'object') return refuse(400, 0, 'JSON expected');
    const chat = path === '/v1/chat/completions';
    const model = chat ? input.model : path.startsWith('/run/') ? path.slice(5) : '';
    if (!/^@cf\/[\w./-]+$/.test(model)) return refuse(404, 5007, 'No such model');
    delete input.model;
    try {
      const result = await env.AI.run(model, input);
      return answer(200, chat ? result : { success: true, errors: [], result });
    } catch (e) {
      const message = String(/** @type {any} */ (e)?.message || e).slice(0, 300);
      const code = Number(/\b[357]\d{3}\b/.exec(message)?.[0]) || 0;
      return refuse(statusOf(code, message), code, message);
    }
  },
};
