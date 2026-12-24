/**
 * A FEW SECONDS OF SPEECH, TURNED INTO WORDS — for the chat corner's voice mode in a browser that cannot listen itself
 * (Firefox, some Safari): it records what the person says and sends it here (routes/speech.ts, POST /v1/speech/hear).
 *
 * The same speech service as transcription (config.ts: OpenAI's whisper-1 unless TRANSCRIBE_BASE_URL names another),
 * asked once, with the clip as the browser recorded it: no ffmpeg, no chunks, no segments. Whisper reads WebM, Ogg,
 * MP4, MPEG and WAV, which is what browsers record.
 *
 * THE FAKE (TRANSCRIBE_PROVIDER=fake, refused under production) hears what a test tells it to: a clip whose first
 * bytes hold `FAKE-SPEECH:` is heard as the text after it, up to a NUL byte; any other clip is heard as nothing. The
 * mark may come after a header, so a real WAV file (a voice note, 0246) can carry it in a chunk of its own, which a
 * player skips. Its length is the WAV header's, when there is one. No network.
 *
 * 0246: a chat's voice note is heard here too (assistant/chat-reader.ts), a whole recording in one request, up to the
 * service's 25 MB; `seconds` is how long the service says it was.
 *
 * ELEVENLABS (TRANSCRIBE_PROVIDER=elevenlabs) is sent its own documented form (transcription/elevenlabs.ts), with
 * ELEVENLABS_API_KEY; its `audio_duration_secs` is the length, and its dated per-second price the cost.
 *
 * Nothing is kept: not the sound, not the words. The service's own words in a failure are the platform's, logged and
 * never shown to the person.
 */
import { wavSeconds } from '../assistant/voice-notes.js';
import { elevenLabsKey } from '../speech/elevenlabs.js';
import type { TranscribeConfig } from './config.js';
import { parseScribe, scribeCostUsd, scribeForm, scribeUrl } from './elevenlabs.js';
import { transcriptionCostUsd } from './price.js';

/** About thirty seconds of what a browser records (Opus at 32–64 kbit/s); a spoken command is a few seconds. */
export const CLIP_MAX_BYTES = 1_000_000;
/** What browsers record, by MediaRecorder's type, without its codecs. */
export const CLIP_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav'] as const;
const EXTENSION: Readonly<Record<string, string>> = {
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
};
export const FAKE_SPEECH_MARK = 'FAKE-SPEECH:';
const TIMEOUT_MS = 30_000;

export type ClipHeard =
  | { kind: 'heard'; text: string; costUsd: number | null; seconds: number | null }
  | { kind: 'failed'; status: number | null; reason: string };

function keyOf(config: TranscribeConfig): string {
  if (config.provider === 'elevenlabs') return elevenLabsKey(process.env);
  if (config.provider === 'compat') return (process.env['TRANSCRIBE_API_KEY'] ?? '').trim();
  return (process.env['TRANSCRIBE_API_KEY'] ?? '').trim() || (process.env['OPENAI_API_KEY'] ?? '').trim();
}

/** What the clip cost: OpenAI's from price.ts, another service's as declared, else UNKNOWN. Seconds unknown: UNKNOWN. */
function costOf(config: TranscribeConfig, seconds: number | null): number | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  if (config.provider === 'elevenlabs') return scribeCostUsd(config.model, seconds);
  if (config.provider === 'compat') return config.pricePerMinuteUsd === null ? null : (seconds / 60) * config.pricePerMinuteUsd;
  return transcriptionCostUsd(config.model, seconds);
}

/** One clip, heard. `lang` tells the service the language when the person chose one; null lets it tell. */
export async function transcribeClip(config: TranscribeConfig, bytes: Uint8Array, type: string, lang: 'en' | 'hi' | null): Promise<ClipHeard> {
  if (config.provider === 'fake') {
    const head = new TextDecoder().decode(bytes.subarray(0, 2000));
    const at = head.indexOf(FAKE_SPEECH_MARK);
    const said = at < 0 ? '' : (head.slice(at + FAKE_SPEECH_MARK.length).split('\u0000')[0] ?? '').trim();
    return { kind: 'heard', text: said, costUsd: 0, seconds: wavSeconds(bytes) };
  }
  const secret = keyOf(config);
  const eleven = config.provider === 'elevenlabs';
  const filename = `clip.${EXTENSION[type] ?? 'webm'}`;
  let form: FormData;
  if (eleven) {
    form = scribeForm({ bytes, type, filename, model: config.model, lang, wordTimes: false });
  } else {
    form = new FormData();
    form.append('file', new Blob([bytes], { type }), filename);
    form.append('model', config.model);
    form.append('response_format', 'verbose_json');
    if (lang !== null) form.append('language', lang);
  }
  let response: Response;
  try {
    response = await fetch(eleven ? scribeUrl(config.baseUrl) : `${config.baseUrl}/audio/transcriptions`, {
      method: 'POST', headers: eleven ? { 'xi-api-key': secret } : { authorization: `Bearer ${secret}` }, body: form, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return { kind: 'failed', status: null, reason: `the speech service could not be reached: ${error instanceof Error ? error.name : 'error'}` };
  }
  const raw = await response.text().catch(() => '');
  if (!response.ok) {
    const said = secret === '' ? raw : raw.split(secret).join('[redacted]');
    return { kind: 'failed', status: response.status, reason: `the speech service answered ${response.status}: ${said.slice(0, 200)}` };
  }
  if (eleven) {
    const answer = parseScribe(raw);
    if (answer === null) return { kind: 'failed', status: response.status, reason: 'the speech service answered with something that is not JSON' };
    return { kind: 'heard', text: answer.text, costUsd: costOf(config, answer.seconds), seconds: answer.seconds };
  }
  let body: { text?: unknown; duration?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return { kind: 'failed', status: response.status, reason: 'the speech service answered with something that is not JSON' };
  }
  const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  const seconds = typeof body.duration === 'number' ? body.duration : null;
  return { kind: 'heard', text, costUsd: costOf(config, seconds), seconds };
}
