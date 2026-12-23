// @ts-check
/**
 * Groq (console.groq.com): the free AI service used for the texts of the website (articles, SEO, pages...).
 * Takes the same request as the Claude Messages API (system, messages, JSON-schema answer) and returns the same
 * shape, so ai.js can use either. postGroqTools is the admin assistant's request (assistant-free.js) and
 * groqTranscribe turns a voice recording into text. postGroqVision reads
 * photos, for the ID-card scan.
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
const GROQ_VOICE_MODEL = 'whisper-large-v3';
const TOKENS_PER_MINUTE = 8000;
/** Smallest answer worth asking for. */
const MIN_ANSWER = 600;
/** A wait longer than this (seconds) means that the daily quota is used up, not the minute one. */
const LONG_WAIT = 180;

/** The key as Groq expects it: spaces and quotes that came along with the paste are dropped. */
const groqKey = () => str(process.env.GROQ_API_KEY).trim().replace(/^["']+|["']+$/g, '').trim();
export const groqEnabled = () => !!groqKey();
export const groqVisionModel = () => str(process.env.GROQ_VISION_MODEL).trim() || GROQ_VISION_MODEL;
export const groqModel = () => str(process.env.GROQ_MODEL).trim() || GROQ_DEFAULT_MODEL;
const groqUrl = (path = '/chat/completions') => `${(str(process.env.GROQ_BASE_URL).trim() || 'https://api.groq.com/openai/v1').replace(/\/+$/, '')}${path}`;

/** Rough token count, on the high side (Arabic takes more tokens per character). */
export function estimateTokens(/** @type {string} */ s) {
  const arabic = (s.match(/[\u0600-\u06ff]/g) || []).length;
  return Math.ceil(arabic * 0.45 + (s.length - arabic) * 0.3);
}

const plain = (/** @type {any} */ content) => (typeof content === 'string' ? content : (content || []).map((/** @type {any} */ b) => str(b?.text)).join('\n'));

/**
 * One call to Groq. Throws HttpError ai_* codes.
 * @param {string} path @param {Record<string, any> | FormData} body @param {number} [timeout]
 * @returns {Promise<any>}
 */
async function request(path, body, timeout = 55_000) {
  const form = body instanceof FormData;
  let res;
  try {
    res = await fetch(groqUrl(path), {
      method: 'POST',
      headers: { authorization: `Bearer ${groqKey()}`, ...(form ? {} : { 'content-type': 'application/json' }) },
      body: form ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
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
    // The model wrote a tool call that does not parse: worth one more try (see postGroqTools).
    if (res.status === 400 && data?.error?.failed_generation !== undefined) throw new HttpError(502, 'ai_failed', { retry: true });
    if (res.status === 404) throw new HttpError(502, 'ai_model');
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

  const data = await request('/chat/completions', {
    model: groqModel(),
    messages,
    max_completion_tokens: Math.min(payload.max_tokens, room),
    reasoning_effort: 'low',
    ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } } : {}),
  }, o.timeout);
  const choice = data?.choices?.[0];
  return { content: [{ type: 'text', text: str(choice?.message?.content) }], stop_reason: choice?.finish_reason === 'length' ? 'max_tokens' : 'end_turn' };
}

/**
 * A chat request with function tools, for the admin assistant.
 * @param {{ system: string, messages: { role: string, content: string }[], tools: any[], maxTokens: number }} o
 * @returns {Promise<{ text: string, calls: { name: string, input: any }[] }>}
 */
export async function postGroqTools({ system, messages, tools, maxTokens }) {
  const body = { model: groqModel(), messages: [{ role: 'system', content: system }, ...messages], tools, tool_choice: 'auto', max_completion_tokens: maxTokens, reasoning_effort: 'low', temperature: 0.2 };
  let data;
  try {
    data = await request('/chat/completions', body, 25_000);
  } catch (e) {
    if (!(e instanceof HttpError) || !e.extra?.retry) throw e;
    data = await request('/chat/completions', { ...body, temperature: 0.6 }, 25_000);
  }
  const choice = data?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new HttpError(422, 'ai_too_long');
  const calls = [];
  for (const c of Array.isArray(choice?.message?.tool_calls) ? choice.message.tool_calls : []) {
    try {
      calls.push({ name: str(c?.function?.name), input: JSON.parse(str(c?.function?.arguments) || '{}') });
    } catch {
      throw new HttpError(502, 'ai_failed');
    }
  }
  return { text: str(choice?.message?.content).trim(), calls };
}

/** Words the recordings are likely to hold, written the way they should come out (Groq keeps 224 tokens at most). */
const VOICE_HINT = /** @type {Record<string, string>} */ ({
  darija: 'صاوب ليا facture، دير ليا devis، صيفط email لل client، زيد client جديد، وري ليا les factures اللي ما خلصوش، montage، tournage، logo، خمسة آلاف درهم.',
  fr: 'Facture, devis, client, e-mail, montage, tournage, logo, TTC, HT, dirhams.',
});

/**
 * Speech to text with Whisper on the same free key. Whisper has no Darija of its own: Arabic is the closest.
 * @param {Buffer} wav @param {'darija' | 'fr' | 'ar' | 'en'} lang
 */
export async function groqTranscribe(wav, lang) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'voice.wav');
  form.append('model', GROQ_VOICE_MODEL);
  form.append('language', lang === 'darija' ? 'ar' : lang);
  form.append('temperature', '0');
  form.append('response_format', 'json');
  if (VOICE_HINT[lang]) form.append('prompt', VOICE_HINT[lang]);
  const data = await request('/audio/transcriptions', form, 30_000);
  return str(data?.text).replace(/\s+/g, ' ').trim();
}

/**
 * Reads photos with a vision model and answers with a JSON object. The caller checks every value: this mode does not
 * enforce the schema, it only describes it to the model.
 * @param {{ text: string, images: { type: string, data: string }[], schema: object, maxTokens: number }} o  images: MIME type and base64
 * @returns {Promise<any>} the parsed object
 */
export async function postGroqVision({ text, images, schema, maxTokens }) {
  const data = await request('/chat/completions', {
    model: groqVisionModel(),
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

/**
 * Checks the key for the "Test the AI" card of the admin: which models it opens, then one very short real request.
 * Never throws and never returns the key.
 * @returns {Promise<{ key: boolean, looks_right: boolean, ok: boolean, error: string, models: { text: boolean, photo: boolean, voice: boolean } }>}
 */
export async function groqCheck() {
  const out = { key: groqEnabled(), looks_right: groqKey().startsWith('gsk_'), ok: false, error: '', models: { text: false, photo: false, voice: false } };
  if (!out.key) return out;
  try {
    const res = await fetch(groqUrl('/models'), { headers: { authorization: `Bearer ${groqKey()}` }, signal: AbortSignal.timeout(10_000) });
    const data = /** @type {any} */ (await res.json().catch(() => null));
    if (res.status === 401 || res.status === 403) return { ...out, error: 'ai_key_invalid' };
    if (!res.ok) return { ...out, error: res.status === 429 ? 'ai_busy' : 'ai_failed' };
    const ids = new Set((Array.isArray(data?.data) ? data.data : []).map((/** @type {any} */ m) => str(m?.id)));
    out.models = { text: ids.has(groqModel()), photo: ids.has(groqVisionModel()), voice: ids.has(GROQ_VOICE_MODEL) };
  } catch {
    return { ...out, error: 'ai_unreachable' };
  }
  try {
    const schema = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false };
    const a = await postGroq({ max_tokens: 600, messages: [{ role: 'user', content: 'Correct the spelling of this French word and answer in JSON: "bonjoure"' }], output_config: { format: { schema } } }, { timeout: 20_000 });
    JSON.parse(a.content[0].text);
    out.ok = true;
  } catch (e) {
    out.error = e instanceof HttpError ? e.code : 'ai_failed';
  }
  return out;
}
