// @ts-check
/**
 * Groq (console.groq.com): the free AI service used for the texts of the website (articles, SEO, pages...).
 * Takes the same request as the Claude Messages API (system, messages, JSON-schema answer) and returns the same
 * shape, so ai.js can use either (text only). postGroqVision reads photos, for the ID-card scan.
 *
 * Needs GROQ_API_KEY; GROQ_MODEL optionally overrides the model, GROQ_VISION_MODEL the one
 * that reads photos, and GROQ_BASE_URL the API address.
 * Limits of openai/gpt-oss-120b on its rate-limits page, December 2026: 10 requests and 8,000 tokens per minute, 100
 * requests and 200,000 tokens per day (exact values: console.groq.com/settings/limits).
 * The space reserved for the answer is kept inside the minute limit, and long texts are cut by the browser (admin/ai-correct.ts).
 */
import { HttpError, str } from './http.js';

export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';
/** The only model with image input open to every Groq account (December 2026); Groq calls it a preview, so it can change. */
export const GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';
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
 * One chat completion; turns Groq's errors into the ai_* codes of the admin.
 * @param {Record<string, any>} body @param {number} [timeout]
 * @returns {Promise<any>}
 */
export async function groqRequest(body, timeout) {
  let res;
  try {
    res = await fetch(groqUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${str(process.env.GROQ_API_KEY).trim()}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout || 55_000),
    });
  } catch (e) {
    const late = /** @type {any} */ (e)?.name === 'TimeoutError';
    throw new HttpError(late ? 504 : 502, late ? 'ai_timeout' : 'ai_unreachable');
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
  return data;
}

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

  const data = await groqRequest(
    {
      model: groqModel(),
      messages,
      max_completion_tokens: Math.min(payload.max_tokens, room),
      reasoning_effort: 'low',
      ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } } : {}),
    },
    o.timeout,
  );
  const choice = data?.choices?.[0];
  return { content: [{ type: 'text', text: str(choice?.message?.content) }], stop_reason: choice?.finish_reason === 'length' ? 'max_tokens' : 'end_turn' };
}

/**
 * Reads photos with a vision model and answers with a JSON object. The caller checks every value: this mode does not
 * enforce the schema, it only describes it to the model.
 * @param {{ text: string, images: { type: string, data: string }[], schema: object, maxTokens: number }} o  images: MIME type and base64
 * @returns {Promise<any>} the parsed object
 */
export async function postGroqVision({ text, images, schema, maxTokens }) {
  const data = await groqRequest({
    model: str(process.env.GROQ_VISION_MODEL).trim() || GROQ_VISION_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          ...images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.type};base64,${im.data}` } })),
          { type: 'text', text: `${text}\n\nAnswer with one JSON object that follows this JSON schema, and nothing else:\n${JSON.stringify(schema)}` },
        ],
      },
    ],
    max_completion_tokens: maxTokens,
    temperature: 0,
    reasoning_effort: 'none',
    response_format: { type: 'json_object' },
  });
  try {
    const out = JSON.parse(str(data?.choices?.[0]?.message?.content));
    if (out && typeof out === 'object' && !Array.isArray(out)) return out;
  } catch {
    /* not JSON: reported below */
  }
  throw new HttpError(502, 'ai_failed');
}
