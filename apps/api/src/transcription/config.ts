/**
 * HOW AUTOMATIC TRANSCRIPTION RUNS — Update 5, Prompt 10d. Read from the
 * environment once, when the server is built.
 *
 *   TRANSCRIBE_PROVIDER   `fake` for tests (REFUSED under NODE_ENV=production,
 *                         like IMAGE_PROVIDER=fake); anything else is a real
 *                         speech service
 *   TRANSCRIBE_BASE_URL   default OpenAI's (`https://api.openai.com/v1`). Any
 *                         other base is an OpenAI-compatible speech service
 *                         (Groq: `https://api.groq.com/openai/v1`) and runs as
 *                         provider `compat`
 *   TRANSCRIBE_MODEL      on OpenAI, default `whisper-1`, and only a model
 *                         that returns SEGMENT TIMESTAMPS is accepted (see
 *                         price.ts). On another service it must be set (Groq:
 *                         `whisper-large-v3-turbo`); a model that answers
 *                         without segments fails the job, never writes
 *                         untimed lines
 *   TRANSCRIBE_API_KEY    on OpenAI, falls back to OPENAI_API_KEY, as
 *                         IMAGE_API_KEY does. On another service it is
 *                         REQUIRED and never falls back: the OpenAI key is
 *                         not sent to somebody else. Read by name, never printed
 *   TRANSCRIBE_PRICE_PER_MINUTE_USD  another service only: what a minute
 *                         costs. Unset is UNKNOWN (null), never 0; `0`
 *                         declares a free tier. OpenAI's price is price.ts's
 *   FFMPEG_PATH           default `ffmpeg` on the PATH; production installs it
 *                         in the API's image (apt-get install ffmpeg)
 *   TRANSCRIBE_CHUNK_SECONDS  tests only: shorter chunks, so a short clip has
 *                         several. Ignored under production.
 */
import { SEGMENT_MODELS, type SegmentModel } from './price.js';

export interface TranscribeConfig {
  provider: 'openai' | 'compat' | 'fake';
  /** `whisper-1` on OpenAI; the service's own id on another; `fake-transcriber` for the fake. */
  model: string;
  /** Where `/audio/transcriptions` is, without a trailing slash. */
  baseUrl: string;
  /** `compat` only: the declared price a minute, or null (UNKNOWN). OpenAI's comes from price.ts. */
  pricePerMinuteUsd: number | null;
  /** Set when the configuration cannot transcribe at all: the route answers 503 with it. */
  unavailable: string | null;
  ffmpegPath: string;
  /** Twenty minutes and under 24 MB: 64 kbit/s mono for 1200 s is 9.6 MB. */
  chunkSeconds: number;
}

export const CHUNK_SECONDS = 1_200;
export const OPENAI_TRANSCRIBE_BASE = 'https://api.openai.com/v1';

/**
 * A model id that fits `transcripts.transcribed_by` (`<provider>:<model>`,
 * 0122's shape) and `transcription_jobs.model` (100 characters at most).
 */
const MODEL_ID = /^[A-Za-z0-9._-]{1,100}$/;

export function readTranscribeConfig(env: Record<string, string | undefined>): TranscribeConfig {
  const production = env['NODE_ENV'] === 'production';
  const ffmpegPath = (env['FFMPEG_PATH'] ?? '').trim() || 'ffmpeg';
  const wanted = Number(env['TRANSCRIBE_CHUNK_SECONDS'] ?? '');
  const chunkSeconds = !production && Number.isInteger(wanted) && wanted >= 10 && wanted <= CHUNK_SECONDS ? wanted : CHUNK_SECONDS;
  if (!production && (env['TRANSCRIBE_PROVIDER'] ?? '').trim().toLowerCase() === 'fake') {
    return { provider: 'fake', model: 'fake-transcriber', baseUrl: '', pricePerMinuteUsd: 0, unavailable: null, ffmpegPath, chunkSeconds };
  }

  const baseUrl = ((env['TRANSCRIBE_BASE_URL'] ?? '').trim() || OPENAI_TRANSCRIBE_BASE).replace(/\/+$/, '');
  let host: string;
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('not http');
    host = url.host;
  } catch {
    return {
      provider: 'compat', model: (env['TRANSCRIBE_MODEL'] ?? '').trim(), baseUrl, pricePerMinuteUsd: null, ffmpegPath, chunkSeconds,
      unavailable: 'TRANSCRIBE_BASE_URL is not an http(s) address, such as https://api.groq.com/openai/v1.',
    };
  }

  if (host === 'api.openai.com') {
    const model = (env['TRANSCRIBE_MODEL'] ?? '').trim() || 'whisper-1';
    if (!(SEGMENT_MODELS as readonly string[]).includes(model)) {
      return {
        provider: 'openai', model: 'whisper-1', baseUrl, pricePerMinuteUsd: null, ffmpegPath, chunkSeconds,
        unavailable: `TRANSCRIBE_MODEL is ${model}, which does not return the segment timestamps a transcript's lines are timed by. Use ${SEGMENT_MODELS.join(' or ')}.`,
      };
    }
    // Blank is unset: the production compose passes TRANSCRIBE_API_KEY through empty when it is not set.
    const key = (env['TRANSCRIBE_API_KEY'] ?? '').trim() || (env['OPENAI_API_KEY'] ?? '').trim();
    return {
      provider: 'openai', model: model as SegmentModel, baseUrl, pricePerMinuteUsd: null, ffmpegPath, chunkSeconds,
      unavailable: key === '' ? 'No speech-to-text key is set: set TRANSCRIBE_API_KEY (or OPENAI_API_KEY).' : null,
    };
  }

  /*
   * ANOTHER SERVICE. Nothing here knows which of its models return segments
   * or what a minute costs, so both are the operator's to say: the model by
   * name, the price by TRANSCRIBE_PRICE_PER_MINUTE_USD or not at all.
   */
  const model = (env['TRANSCRIBE_MODEL'] ?? '').trim();
  const missing: string[] = [];
  if (model === '') missing.push('TRANSCRIBE_MODEL');
  if ((env['TRANSCRIBE_API_KEY'] ?? '').trim() === '') missing.push('TRANSCRIBE_API_KEY');
  const compat = (unavailable: string | null, price: number | null = null): TranscribeConfig => ({
    provider: 'compat', model, baseUrl, pricePerMinuteUsd: price, ffmpegPath, chunkSeconds, unavailable,
  });
  if (missing.length > 0) {
    return compat(`TRANSCRIBE_BASE_URL points at ${host}, so ${missing.join(' and ')} must be set too (the OpenAI key is never sent to another service).`);
  }
  if (!MODEL_ID.test(model)) {
    return compat('TRANSCRIBE_MODEL may use letters, digits, dots, underscores and hyphens only, at most 100 of them.');
  }
  const rawPrice = (env['TRANSCRIBE_PRICE_PER_MINUTE_USD'] ?? '').trim();
  if (rawPrice === '') return compat(null);
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price < 0) {
    return compat('TRANSCRIBE_PRICE_PER_MINUTE_USD is not a number of US dollars a minute (0 or more).');
  }
  return compat(null, price);
}
