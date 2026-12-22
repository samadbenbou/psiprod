// @ts-check
/**
 * Groq (console.groq.com): the free AI service used for the texts of the website (articles, SEO, pages...).
 * Takes the same request as the Claude Messages API (system, messages, JSON-schema answer) and returns the same
 * shape, so ai.js can use either. Text only: no tools and no images.
 *
 * Needs GROQ_API_KEY; GROQ_MODEL optionally overrides the model and GROQ_BASE_URL the API address.
 * Free plan of openai/gpt-oss-120b, December 2026: 30 requests and 8,000 tokens per minute, 200,000 tokens per day.
 * The space reserved for the answer is kept inside the minute limit, and long texts are cut by the browser (admin/ai-correct.ts).
 */
import { HttpError, str } from './http.js';

export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
const TOKENS_PER_MINUTE = 8000;
/** Smallest answer worth asking for. */
const MIN_ANSWER = 600;
/** A wait longer than this (seconds) means that the daily quota is used up, not the minute one. */
const LONG_WAIT = 180;

export const groqEnabled = () => !!str(process.env.GROQ_API_KEY).trim();
export const groqModel = () => str(process.env.GROQ_MODEL).trim() || GROQ_DEFAULT_MODEL;
const groqUrl = () => `${(str(process.env.GROQ_BASE_URL).trim() || 'https://api.groq.com/openai/v1').replace(/\/+$/, '')}/chat/completions`;

/** Rough token count, on the high side (Arabic takes more tokens per character). */
export function estimateTokens(/** @type {string} */ s) {
  const arabic = (s.match(/[\u0600-\u06ff]/g) || []).length;
  return Math.ceil(arabic * 0.45 + (s.length - arabic) * 0.3);
}

const plain = (/** @type {any} */ content) => (typeof content === 'string' ? content : (content || []).map((/** @type {any} */ b) => str(b?.text)).join('\n'));

/**
 * @param {Record<string, any>} payload  Messages API body: max_tokens, system, messages, output_config
 * @param {{ timeout?: number }} [o]
 * @returns {Promise<any>} { content: [{ type: 'text', text }], stop_reason }
 */
export async function postGroq(payload, o = {}) {
  const messages = [
    ...(payload.system ? [{ role: 'system', content: plain(payload.system) }] : []),
    ...payload.messages.map((/** @type {any} */ m) => ({ role: m.role, content: plain(m.content) })),
  ];
  const schema = payload.output_config?.format?.schema;
  const used = messages.reduce((n, m) => n + estimateTokens(m.content) + 10, 60) + (schema ? estimateTokens(JSON.stringify(schema)) : 0);
  const room = TOKENS_PER_MINUTE - 200 - used;
  if (room < MIN_ANSWER) throw new HttpError(422, 'ai_too_long');

  let res;
  try {
    res = await fetch(groqUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${str(process.env.GROQ_API_KEY).trim()}` },
      body: JSON.stringify({
        model: groqModel(),
        messages,
        max_completion_tokens: Math.min(payload.max_tokens, room),
        reasoning_effort: 'low',
        ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } } : {}),
      }),
      signal: AbortSignal.timeout(o.timeout || 55_000),
    });
  } catch (e) {
    const timeout = /** @type {any} */ (e)?.name === 'TimeoutError';
    throw new HttpError(timeout ? 504 : 502, timeout ? 'ai_timeout' : 'ai_unreachable');
  }
  const data = /** @type {any} */ (await res.json().catch(() => null));
  if (!res.ok) {
    const message = str(data?.error?.message);
    console.error('[ai] Groq error', res.status, str(data?.error?.code), message.slice(0, 300));
    if (res.status === 401 || res.status === 403) throw new HttpError(503, 'ai_key_invalid');
    if (res.status === 413) throw new HttpError(422, 'ai_too_long');
    if (res.status === 429) {
      const wait = Math.ceil(Number(res.headers.get('retry-after')) || 20);
      if (/per day|\bTPD\b|\bRPD\b/i.test(message) || wait > LONG_WAIT) throw new HttpError(429, 'ai_quota');
      throw new HttpError(429, 'ai_busy', { retry_after: wait });
    }
    if (res.status === 503) throw new HttpError(503, 'ai_busy', { retry_after: 20 });
    throw new HttpError(502, 'ai_failed');
  }
  const choice = data?.choices?.[0];
  return { content: [{ type: 'text', text: str(choice?.message?.content) }], stop_reason: choice?.finish_reason === 'length' ? 'max_tokens' : 'end_turn' };
}
