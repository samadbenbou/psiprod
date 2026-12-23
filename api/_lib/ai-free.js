// @ts-check
/**
 * The free AI of the admin, with one of two services:
 *   - Cloudflare Workers AI as soon as CLOUDFLARE_AI_TOKEN is set. No bank card: 10,000 "neurons" a day are free, and
 *     on Cloudflare's free plan requests simply stop (ai_quota_day) until 00:00 UTC. Cloudflare does not train on the content.
 *   - otherwise Vercel AI Gateway, on the $5 of credit a month that Vercel opens once the team has a payment method.
 *     The site signs in with its own Vercel identity, and asks for providers that do not train on the data.
 *
 * postFree takes the same request as the Claude Messages API (system, messages, JSON-schema answer) and returns the
 * same shape, so ai.js can use either. postFreeTools is the admin assistant's request (assistant-free.js),
 * freeTranscribe turns a voice recording into text and postFreeVision reads photos, for the ID-card scan.
 *
 * Optional variables: AI_TEXT_MODEL, AI_PHOTO_MODEL and AI_VOICE_MODEL replace the models (they must be free on the
 * service in use); CLOUDFLARE_ACCOUNT_ID if the token belongs to another account; AI_GATEWAY_API_KEY to use the
 * gateway outside Vercel; CLOUDFLARE_API_URL and AI_GATEWAY_BASE_URL change the addresses (tests).
 */
import { getVercelOidcToken } from '@vercel/oidc';
import { HttpError, str } from './http.js';

const env = (/** @type {string} */ name) => str(process.env[name]).trim();

/** The token as Cloudflare expects it: spaces and quotes that came along with the paste are dropped. */
const cfToken = () => env('CLOUDFLARE_AI_TOKEN').replace(/^["']+|["']+$/g, '').trim();
const onCloudflare = () => !!cfToken();
/** PSIPROD's Cloudflare account. Not a secret: it is part of the dashboard's addresses. */
const CF_ACCOUNT = '4fb145ad94fcfed943cedd0bc8900371';

export const freeModel = () => env('AI_TEXT_MODEL') || (onCloudflare() ? '@cf/openai/gpt-oss-120b' : 'openai/gpt-oss-120b');
const photoModel = () => env('AI_PHOTO_MODEL') || (onCloudflare() ? '@cf/meta/llama-4-scout-17b-16e-instruct' : 'google/gemini-2.5-flash');
const voiceModel = () => env('AI_VOICE_MODEL') || (onCloudflare() ? '@cf/openai/whisper-large-v3-turbo' : 'openai/gpt-transcribe');
/** Longest answer that every provider of the text model accepts. */
const MAX_ANSWER = 8000;
/** Routing options of every request to the gateway: never a provider that trains on prompts. */
const GATEWAY = { disallowPromptTraining: true };

export const freeEnabled = () => !!(onCloudflare() || env('AI_GATEWAY_API_KEY') || process.env.VERCEL || process.env.VERCEL_OIDC_TOKEN);

/** Address of the service in use. */
function serviceUrl(/** @type {string} */ path) {
  const base = onCloudflare()
    ? `${(env('CLOUDFLARE_API_URL') || 'https://api.cloudflare.com/client/v4').replace(/\/+$/, '')}/accounts/${env('CLOUDFLARE_ACCOUNT_ID') || CF_ACCOUNT}/ai`
    : (env('AI_GATEWAY_BASE_URL') || 'https://ai-gateway.vercel.sh').replace(/\/+$/, '');
  return base + path;
}

/** The Vercel token changes within the hour, so it is never kept. */
async function credential() {
  const key = cfToken() || env('AI_GATEWAY_API_KEY');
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
 * One call to the service in use. Throws HttpError ai_* codes.
 * @param {string} path @param {Record<string, any>} body
 * @param {{ timeout?: number, headers?: Record<string, string> }} [o]
 * @returns {Promise<any>}
 */
async function request(path, body, { timeout = 55_000, headers = {} } = {}) {
  const token = await credential();
  let res;
  try {
    res = await fetch(serviceUrl(path), {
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

  const cf = data?.errors?.[0];
  const type = str(data?.error?.type) || str(data?.type);
  const message = str(cf?.message) || str(data?.error?.message) || str(data?.error);
  const code = Number(cf?.code) || Number(data?.error?.code) || Number(/\b[357]\d{3}\b/.exec(message)?.[0]) || 0;
  console.error('[ai] service error', res.status, code || type, message.slice(0, 300));
  if (onCloudflare()) {
    // Codes: developers.cloudflare.com/workers-ai/platform/errors
    if (code === 3036 || /daily free allocation/i.test(message)) throw new HttpError(429, 'ai_quota_day');
    if (code === 5007 || code === 5035 || code === 5028 || code === 3042) throw new HttpError(502, 'ai_model');
    // 7003: the account in the address does not exist.
    if (code === 7003) throw new HttpError(503, 'ai_key_invalid');
    if (res.status === 400) throw new HttpError(502, 'ai_failed', { refused: true });
    if (res.status === 408) throw new HttpError(504, 'ai_timeout');
  }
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
const chat = (body, timeout) =>
  onCloudflare()
    ? request('/v1/chat/completions', { ...body, stream: false }, { timeout })
    : request('/v1/chat/completions', { ...body, stream: false, providerOptions: { gateway: GATEWAY } }, { timeout });

/** The text of an answer that should be JSON, without the ``` fence or the sentence some models add around it. */
function jsonText(/** @type {any} */ content) {
  if (content && typeof content === 'object') return JSON.stringify(content);
  const t = str(content).trim();
  return /^[^{]*(\{[\s\S]*\})[^}]*$/.exec(t)?.[1] ?? t;
}

/**
 * A chat request whose answer follows a JSON schema. Cloudflare does not enforce schemas on every model, so there the
 * schema is also written in the request, and a refusal of the format is tried again without it.
 * @param {Record<string, any>} body @param {any} schema @param {number} [timeout]
 */
async function chatJson(body, schema, timeout) {
  const response_format = { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } };
  if (!onCloudflare()) return chat({ ...body, response_format }, timeout);
  const rule = `Answer with one JSON object that follows this JSON schema, and nothing else:\n${JSON.stringify(schema)}`;
  const messages = [...body.messages];
  const last = messages[messages.length - 1];
  messages[messages.length - 1] = { ...last, content: typeof last.content === 'string' ? `${last.content}\n\n${rule}` : [...last.content, { type: 'text', text: rule }] };
  try {
    return await chat({ ...body, messages, response_format }, timeout);
  } catch (e) {
    if (!(e instanceof HttpError) || !e.extra?.refused) throw e;
    return chat({ ...body, messages }, timeout);
  }
}

/**
 * @param {Record<string, any>} payload  Messages API body: max_tokens, system, messages, output_config
 * @param {{ timeout?: number }} [o]
 * @returns {Promise<any>} { content: [{ type: 'text', text }], stop_reason }
 */
export async function postFree(payload, o = {}) {
  const schema = payload.output_config?.format?.schema;
  const body = {
    model: freeModel(),
    messages: [
      ...(payload.system ? [{ role: 'system', content: plain(payload.system) }] : []),
      ...payload.messages.map((/** @type {any} */ m) => ({ role: m.role, content: plain(m.content) })),
    ],
    max_tokens: Math.min(payload.max_tokens, MAX_ANSWER),
    reasoning_effort: 'low',
  };
  const data = await (schema ? chatJson(body, schema, o.timeout) : chat(body, o.timeout));
  const choice = data?.choices?.[0];
  return { content: [{ type: 'text', text: schema ? jsonText(choice?.message?.content) : str(choice?.message?.content) }], stop_reason: choice?.finish_reason === 'length' ? 'max_tokens' : 'end_turn' };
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

/** Words the recordings are likely to hold, written the way they should come out (Whisper keeps 224 tokens at most). */
const VOICE_HINT = /** @type {Record<string, string>} */ ({
  darija: 'صاوب ليا facture، دير ليا devis، صيفط email لل client، زيد client جديد، وري ليا les factures اللي ما خلصوش، montage، tournage، logo، خمسة آلاف درهم.',
  fr: 'Facture, devis, client, e-mail, montage, tournage, logo, TTC, HT, dirhams.',
});

/**
 * Speech to text. The models have no Darija of their own: Arabic, with French words, is the closest.
 * @param {Buffer} wav @param {'darija' | 'fr' | 'ar' | 'en'} lang @param {number} [timeout]
 */
export async function freeTranscribe(wav, lang, timeout = 30_000) {
  const model = voiceModel();
  if (onCloudflare()) {
    const data = await request(`/run/${model}`, { audio: wav.toString('base64'), language: lang === 'darija' ? 'ar' : lang, ...(VOICE_HINT[lang] ? { initial_prompt: VOICE_HINT[lang] } : {}) }, { timeout });
    return str(data?.result?.text).replace(/\s+/g, ' ').trim();
  }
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
  const data = await chatJson({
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
    ...(onCloudflare() ? {} : { reasoning_effort: 'none' }),
  }, accepted, timeout);
  try {
    const out = JSON.parse(jsonText(data?.choices?.[0]?.message?.content));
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
