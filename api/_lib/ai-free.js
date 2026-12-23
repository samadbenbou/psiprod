// @ts-check
/**
 * The free AI of the admin: Vercel AI Gateway (vercel.com/docs/ai-gateway), on the $5 of credit Vercel gives every
 * month to each team. The site proves who it is with its own Vercel identity, so there is no key to create or renew.
 * Vercel asks for a payment method on the team before it opens the free credit; nothing is charged as long as no
 * credits are bought and auto-reload stays off, and requests stop (ai_quota) when the free credit is used up.
 *
 * postFree takes the same request as the Claude Messages API (system, messages, JSON-schema answer) and returns the
 * same shape, so ai.js can use either. postFreeTools is the admin assistant's request (assistant-free.js),
 * freeTranscribe turns a voice recording into text and postFreeVision reads photos, for the ID-card scan.
 *
 * Only models of the free tier work (vercel.com/ai-gateway/models?freeTier=true). Every request also asks for
 * providers that do not train on what they receive.
 * Optional variables: AI_TEXT_MODEL, AI_PHOTO_MODEL and AI_VOICE_MODEL replace the models; AI_GATEWAY_API_KEY is only
 * for running outside Vercel; AI_GATEWAY_BASE_URL changes the address (tests).
 */
import { getVercelOidcToken } from '@vercel/oidc';
import { HttpError, str } from './http.js';

const env = (/** @type {string} */ name) => str(process.env[name]).trim();

export const freeModel = () => env('AI_TEXT_MODEL') || 'openai/gpt-oss-120b';
const photoModel = () => env('AI_PHOTO_MODEL') || 'google/gemini-2.5-flash';
const voiceModel = () => env('AI_VOICE_MODEL') || 'openai/gpt-transcribe';
/** Longest answer that every provider of the text model accepts. */
const MAX_ANSWER = 8000;
/** Routing options of every request: never a provider that trains on prompts. */
const GATEWAY = { disallowPromptTraining: true };

export const freeEnabled = () => !!(env('AI_GATEWAY_API_KEY') || process.env.VERCEL || process.env.VERCEL_OIDC_TOKEN);
const gatewayUrl = (/** @type {string} */ path) => `${(env('AI_GATEWAY_BASE_URL') || 'https://ai-gateway.vercel.sh').replace(/\/+$/, '')}${path}`;

/** The token of the current request; it changes within the hour, so it is never kept. */
async function credential() {
  const key = env('AI_GATEWAY_API_KEY');
  if (key) return key;
  try {
    return await getVercelOidcToken();
  } catch (e) {
    console.error('[ai] no Vercel identity token', /** @type {any} */ (e)?.message);
    throw new HttpError(503, 'ai_key_invalid');
  }
}

/** Rough token count, on the high side (Arabic takes more tokens per character). */
export function estimateTokens(/** @type {string} */ s) {
  const arabic = (s.match(/[\u0600-\u06ff]/g) || []).length;
  return Math.ceil(arabic * 0.45 + (s.length - arabic) * 0.3);
}

const plain = (/** @type {any} */ content) => (typeof content === 'string' ? content : (content || []).map((/** @type {any} */ b) => str(b?.text)).join('\n'));

/**
 * One call to the gateway. Throws HttpError ai_* codes.
 * @param {string} path @param {Record<string, any>} body
 * @param {{ timeout?: number, headers?: Record<string, string> }} [o]
 * @returns {Promise<any>}
 */
async function request(path, body, { timeout = 55_000, headers = {} } = {}) {
  const token = await credential();
  let res;
  try {
    res = await fetch(gatewayUrl(path), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (e) {
    const late = /** @type {any} */ (e)?.name === 'TimeoutError';
    throw new HttpError(late ? 504 : 502, late ? 'ai_timeout' : 'ai_unreachable');
  }
  const data = /** @type {any} */ (await res.json().catch(() => null));
  if (res.ok) return data;

  const type = str(data?.error?.type) || str(data?.type);
  const message = str(data?.error?.message) || str(data?.error);
  console.error('[ai] gateway error', res.status, type, message.slice(0, 300));
  if (res.status === 402) throw new HttpError(429, 'ai_quota');
  if (res.status === 403 && (type === 'customer_verification_required' || /credit card|payment method/i.test(message))) throw new HttpError(503, 'ai_card');
  // A model that left the free tier, or that no longer exists.
  if (res.status === 404 || (res.status === 403 && /free (tier|credit)|paid credit/i.test(message))) throw new HttpError(502, 'ai_model');
  if (res.status === 401 || res.status === 403) throw new HttpError(503, 'ai_key_invalid');
  if (res.status === 413) throw new HttpError(422, 'ai_too_long');
  if (res.status === 429 || res.status === 503) throw new HttpError(res.status, 'ai_busy', { retry_after: Math.ceil(Number(res.headers.get('retry-after')) || 20) });
  throw new HttpError(502, 'ai_failed');
}

/** @param {Record<string, any>} body @param {number} [timeout] */
const chat = (body, timeout) => request('/v1/chat/completions', { ...body, stream: false, providerOptions: { gateway: GATEWAY } }, { timeout });

/**
 * @param {Record<string, any>} payload  Messages API body: max_tokens, system, messages, output_config
 * @param {{ timeout?: number }} [o]
 * @returns {Promise<any>} { content: [{ type: 'text', text }], stop_reason }
 */
export async function postFree(payload, o = {}) {
  const schema = payload.output_config?.format?.schema;
  const data = await chat({
    model: freeModel(),
    messages: [
      ...(payload.system ? [{ role: 'system', content: plain(payload.system) }] : []),
      ...payload.messages.map((/** @type {any} */ m) => ({ role: m.role, content: plain(m.content) })),
    ],
    max_tokens: Math.min(payload.max_tokens, MAX_ANSWER),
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
export async function postFreeTools({ system, messages, tools, maxTokens }) {
  const body = { model: freeModel(), messages: [{ role: 'system', content: system }, ...messages], tools, tool_choice: 'auto', max_tokens: maxTokens, reasoning_effort: 'low' };
  for (const temperature of [0.2, 0.6]) {
    const choice = (await chat({ ...body, temperature }, 25_000))?.choices?.[0];
    if (choice?.finish_reason === 'length') throw new HttpError(422, 'ai_too_long');
    try {
      const calls = (Array.isArray(choice?.message?.tool_calls) ? choice.message.tool_calls : []).map((/** @type {any} */ c) => ({ name: str(c?.function?.name), input: JSON.parse(str(c?.function?.arguments) || '{}') }));
      return { text: str(choice?.message?.content).trim(), calls };
    } catch {
      /* the model wrote a tool call that does not parse: worth one more try */
    }
  }
  throw new HttpError(502, 'ai_failed');
}

/**
 * Speech to text. The model has no Darija of its own: Arabic with French is the closest.
 * @param {Buffer} wav @param {'darija' | 'fr' | 'ar' | 'en'} lang @param {number} [timeout]
 */
export async function freeTranscribe(wav, lang, timeout = 30_000) {
  const model = voiceModel();
  const data = await request('/v4/ai/transcription-model', {
    audio: wav.toString('base64'),
    mediaType: 'audio/wav',
    providerOptions: { gateway: GATEWAY, ...(model === 'openai/gpt-transcribe' ? { openai: { languages: lang === 'darija' ? ['ar', 'fr'] : [lang] } } : {}) },
  }, { timeout, headers: { 'ai-gateway-protocol-version': '0.0.1', 'ai-transcription-model-specification-version': '4', 'ai-model-id': model } });
  return str(data?.text).replace(/\s+/g, ' ').trim();
}

/**
 * Reads photos with a vision model and answers with a JSON object. The caller checks every value.
 * @param {{ text: string, images: { type: string, data: string }[], schema: object, maxTokens: number, timeout?: number }} o  images: MIME type and base64
 * @returns {Promise<any>} the parsed object
 */
export async function postFreeVision({ text, images, schema, maxTokens, timeout }) {
  // Gemini refuses a schema whose list of values holds an empty one.
  const accepted = JSON.parse(JSON.stringify(schema, (k, v) => (k === 'enum' && v.includes('') ? undefined : v)));
  const data = await chat({
    model: photoModel(),
    messages: [
      {
        role: 'user',
        content: [
          ...images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.type};base64,${im.data}` } })),
          { type: 'text', text },
        ],
      },
    ],
    max_tokens: maxTokens,
    temperature: 0,
    reasoning_effort: 'none',
    response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: accepted } },
  }, timeout);
  try {
    const out = JSON.parse(str(data?.choices?.[0]?.message?.content));
    if (out && typeof out === 'object' && !Array.isArray(out)) return out;
  } catch {
    /* not JSON: reported below */
  }
  throw new HttpError(502, 'ai_failed');
}

/** 64 × 64 white PNG and half a second of silence, for the check below. */
const TEST_IMAGE = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKUlEQVR42u3MQREAAAwCIPuX1hD77SAA6VEEAoFAIBAIBAKBQCAQfA8Gpwvw4qrwDDIAAAAASUVORK5CYII=';
function silence() {
  const wav = Buffer.alloc(44 + 16_000);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(32_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  return wav;
}

/**
 * One very short real request for each use, for the "Test the AI" card of the admin. Never throws.
 * @returns {Promise<{ text: string, photo: string, voice: string }>} '' when it works, otherwise the error code
 */
export async function freeCheck() {
  const code = (/** @type {Promise<any>} */ p) => p.then(() => '', (e) => (e instanceof HttpError ? e.code : 'ai_failed'));
  if (!freeEnabled()) return { text: 'ai_disabled', photo: 'ai_disabled', voice: 'ai_disabled' };
  const schema = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false };
  const [text, photo, voice] = await Promise.all([
    code(postFree({ max_tokens: 600, messages: [{ role: 'user', content: 'Correct the spelling of this French word and answer in JSON: "bonjoure"' }], output_config: { format: { schema } } }, { timeout: 20_000 }).then((a) => JSON.parse(a.content[0].text))),
    code(postFreeVision({ text: 'Name the main colour of this image, in JSON.', images: [{ type: 'image/png', data: TEST_IMAGE }], schema, maxTokens: 200, timeout: 20_000 })),
    code(freeTranscribe(silence(), 'fr', 20_000)),
  ]);
  return { text, photo, voice };
}
