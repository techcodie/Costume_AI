/**
 * ELEVENLABS — A SPEECH ENGINE, FOR THE NATURAL VOICE AND FOR LISTENING. The client's assistant v2, tab 08: "For a
 * warm, natural voice, the live site can use a studio voice from a speech provider", and he named ElevenLabs as the
 * one to trust. This file holds what both uses share and what can be tested without a network: where the service is,
 * its key, how a request is built, how a refusal is read, and what a request costs. The voice itself is
 * speech/provider.ts (`SPEECH_PROVIDER=elevenlabs`); listening is transcription/elevenlabs.ts
 * (`TRANSCRIBE_PROVIDER=elevenlabs`).
 *
 * ── WHAT WAS READ, AND WHERE (2026-12-24) ──
 *
 * https://elevenlabs.io/docs/api-reference/text-to-speech/convert
 *   `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}`, JSON body `{ text, model_id }`, `model_id` default
 *   `eleven_multilingual_v2`. `output_format` is a QUERY parameter, default `mp3_44100_128` (formats above 128 kb/s
 *   need a paid tier, so the default is asked for by name). The answer is the audio file itself. The page's examples
 *   send the key in an `xi-api-key` header. It documents 422 for a validation error, `{ detail: [{ loc, msg, type }] }`.
 *   `language_code` is "not supported for multilingual_v2 models", so it is never sent: the model reads the language
 *   from the text.
 * https://elevenlabs.io/docs/overview/models
 *   `eleven_multilingual_v2`: 29 languages, Hindi among them, 10,000 characters a request, "previous generation".
 *   `eleven_flash_v2_5`: 32 languages, Hindi among them, 40,000 characters, about 100 ms. `eleven_v3`: 70+ languages,
 *   5,000 characters. `eleven_v4`: 90+ languages, 100,000 characters. `eleven_v4_turbo`: 90+ languages, about 100 ms.
 *   `eleven_turbo_v2_5` is deprecated in favour of `eleven_flash_v2_5`. Every limit the page states is far above the
 *   1,000 characters this app sends at a time (SPEECH_MAX_CHARS); it states none for `eleven_v4_turbo`.
 * https://elevenlabs.io/docs/eleven-api/resources/errors
 *   A refusal is `{ detail: { type, code, message, status, request_id, param } }`; `status` is legacy and `code` is the
 *   one to read. 401 `authentication_error` (`invalid_api_key`, `missing_api_key`, …); 402 `payment_required`
 *   (`insufficient_credits`); 404 `voice_not_found`; 429 `rate_limit_error` (`rate_limit_exceeded`,
 *   `concurrent_limit_exceeded`, `system_busy`). The older help pages
 *   (https://elevenlabs.io/docs/help-center/technical/api-error-code-400-or-401 and …-429) list `quota_exceeded`
 *   ("You have insufficient quota to complete the request") among 400 and 401 errors without naming its status, and
 *   `too_many_concurrent_requests` among the 429s. So no credit left is told by 402, OR by a `quota_exceeded` /
 *   `insufficient_credits` code under any status; a 401 without one of those is the key.
 * https://elevenlabs.io/pricing/api
 *   List prices per 1,000 characters: v4 $0.08, v4 Turbo $0.04, v3 $0.08, v2 Multilingual $0.08, Flash / Turbo $0.04.
 *   "Dollar prices are the same on every plan" — though a plan's included characters, and its credit rate, can make
 *   the money actually paid lower. The cost recorded is the list price: an over-count, visible and safe.
 *
 * NOT VERIFIED, and so not relied on: the API reference introduction reads a `character-cost` response header, but
 * does not say whether it counts characters or credits (which differ by model and plan), so a cost is priced from the
 * characters SENT, counted as Unicode code points. A model with no row below is priced NULL — unknown — never 0.
 *
 * ── THE SETTINGS ──
 *
 *   ELEVENLABS_API_KEY   the key, read by NAME; it goes only into the request's header, and any echo of it in the
 *                        service's words is masked to its last four characters
 *   ELEVENLABS_VOICE_ID  the voice that reads. Required: no voice is chosen for the platform by default
 *   ELEVENLABS_MODEL     default eleven_multilingual_v2
 *   ELEVENLABS_API_BASE  tests only: a local stand-in's address. Ignored under NODE_ENV=production
 */

/** ElevenLabs itself. */
export const ELEVENLABS_BASE = 'https://api.elevenlabs.io';
export const ELEVENLABS_DEFAULT_MODEL = 'eleven_multilingual_v2';
/** MP3 at 44.1 kHz and 128 kb/s: the documented default, and the best MP3 every plan may ask for. */
export const ELEVENLABS_OUTPUT = 'mp3_44100_128';
/** Who speaks, by name, for the admin and for the line every page that reads aloud shows. */
export const ELEVENLABS_SERVICE = 'ElevenLabs';

/** Where ElevenLabs is: always ElevenLabs itself under production; a test's stand-in otherwise, when one is named. */
export function elevenLabsBase(env: Record<string, string | undefined>): string {
  const override = (env['ELEVENLABS_API_BASE'] ?? '').trim();
  if (override !== '' && env['NODE_ENV'] !== 'production') return override.replace(/\/+$/, '');
  return ELEVENLABS_BASE;
}

/** The key, or '' when none is set. Read by name; never logged. */
export function elevenLabsKey(env: Record<string, string | undefined>): string {
  return (env['ELEVENLABS_API_KEY'] ?? '').trim();
}

/** An id ElevenLabs hands out (a voice's, a model's): letters, digits, `_` and `-`, so it is safe in a URL path. */
const ID = /^[A-Za-z0-9_-]{1,100}$/;
export const isElevenLabsId = (value: string): boolean => ID.test(value);

/** A voice id as the admin reads it: its last four characters, enough to tell two voices apart. */
export function voiceShown(voiceId: string): string {
  return voiceId.length <= 4 ? voiceId : `…${voiceId.slice(-4)}`;
}

/* ── prices, with their date ────────────────────────────────────────────── */

export const ELEVENLABS_PRICES_VERIFIED_AT = '2026-12-24';
export const ELEVENLABS_PRICE_STALE_AFTER_DAYS = 90;

/** US dollars per 1,000 characters, list price, by model id. */
export const ELEVENLABS_TTS_PRICES: Readonly<Record<string, number>> = {
  eleven_v4: 0.08,
  eleven_v4_turbo: 0.04,
  eleven_v3: 0.08,
  eleven_multilingual_v2: 0.08,
  eleven_flash_v2_5: 0.04,
  // Deprecated (models page), still priced as "Flash / Turbo".
  eleven_turbo_v2_5: 0.04,
};

/** Characters as counted here: Unicode code points, so a Devanagari letter and its vowel sign are two. */
export const characterCount = (text: string): number => [...text].length;

/** What reading `characters` costs on `model`, in US dollars; NULL when the model has no price on file. */
export function elevenLabsSpeechUsd(model: string, characters: number): number | null {
  const perThousand = ELEVENLABS_TTS_PRICES[model];
  if (perThousand === undefined || !Number.isFinite(characters) || characters < 0) return null;
  return (characters / 1000) * perThousand;
}

export function elevenLabsPriceAgeDays(now: Date = new Date()): number {
  return Math.floor((now.getTime() - Date.parse(`${ELEVENLABS_PRICES_VERIFIED_AT}T00:00:00Z`)) / 86_400_000);
}

/* ── the request ────────────────────────────────────────────────────────── */

export interface BuiltRequest { url: string; init: { method: 'POST'; headers: Record<string, string>; body: string } }

/** The documented request: the voice in the path, the format in the query, the text and model in the body. */
export function speechRequest(base: string, key: string, voiceId: string, model: string, text: string): BuiltRequest {
  return {
    url: `${base}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${ELEVENLABS_OUTPUT}`,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'audio/mpeg', 'xi-api-key': key },
      body: JSON.stringify({ text, model_id: model }),
    },
  };
}

/* ── a refusal, read ────────────────────────────────────────────────────── */

export interface ElevenLabsRefusal {
  /** `detail.code`, else the legacy `detail.status`; null when the answer names neither. */
  code: string | null;
  /** The service's own words: `detail.message`, a validation error's `msg`, a plain `detail` string, or the raw body. */
  said: string;
}

/** Reads an error body in any of the shapes ElevenLabs documents: an object, a list of validation errors, a string. */
export function readRefusal(raw: string): ElevenLabsRefusal {
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { body = null; }
  const detail = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['detail'] : undefined;
  if (typeof detail === 'string') return { code: null, said: detail };
  if (Array.isArray(detail)) {
    const msgs = detail.map((d) => (typeof d === 'object' && d !== null && typeof (d as Record<string, unknown>)['msg'] === 'string' ? String((d as Record<string, unknown>)['msg']) : ''))
      .filter((m) => m !== '');
    return { code: 'validation_error', said: msgs.length > 0 ? msgs.join('; ') : raw };
  }
  if (typeof detail === 'object' && detail !== null) {
    const d = detail as Record<string, unknown>;
    const code = typeof d['code'] === 'string' && d['code'] !== '' ? d['code'] : typeof d['status'] === 'string' && d['status'] !== '' ? d['status'] : null;
    return { code, said: typeof d['message'] === 'string' ? d['message'] : raw };
  }
  return { code: null, said: raw };
}

/** No credit or quota left on the account: HTTP 402, or a quota / credit code under any status. */
export function isElevenLabsCredit(status: number, code: string | null): boolean {
  return status === 402 || (code !== null && /quota|credit|payment/i.test(code));
}

/** The voice ELEVENLABS_VOICE_ID names is not one the account can use. */
export function isVoiceRefusal(status: number, code: string | null): boolean {
  return code === 'voice_not_found' || code === 'invalid_voice_id' || code === 'voice_access_denied' || (status === 404 && code === null);
}
