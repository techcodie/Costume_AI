/**
 * ONE CHUNK OF SOUND, TRANSCRIBED — Update 5, Prompt 10d.
 *
 * OpenAI's `/v1/audio/transcriptions` with `response_format=verbose_json` and
 * `timestamp_granularities[]=segment` (read 2026-11-22 in the API reference:
 * segments carry `start`, `end` and `text` in seconds; `usage` is
 * `{type: "duration", seconds}`). Segment times are the chunk's own; the
 * runner adds the chunk's start.
 *
 * THE FAKE (`TRANSCRIBE_PROVIDER=fake`, refused under production) answers a
 * line every twenty seconds of the chunk, each saying it is the fake, so the
 * whole pipeline — ffmpeg, chunks, offsets, progress, lines — runs in tests
 * with nothing sent anywhere.
 *
 * ANOTHER SERVICE (`TRANSCRIBE_BASE_URL`, provider `compat`) is sent the same
 * request at its own base: Groq's speech endpoint documents the same form
 * fields. Its key is TRANSCRIBE_API_KEY alone, and its price the declared
 * TRANSCRIBE_PRICE_PER_MINUTE_USD or UNKNOWN.
 *
 * ELEVENLABS (`TRANSCRIBE_PROVIDER=elevenlabs`) is sent its own documented
 * form (transcription/elevenlabs.ts) with ELEVENLABS_API_KEY, and its timed
 * words are joined into lines there. Its price is that file's dated table.
 *
 * AN ANSWER WITH WORDS AND NO SEGMENTS FAILS THE JOB. A transcript's lines are
 * timed; untimed text written as lines would put every word at the chunk's
 * start, a confident falsehood about when it was said.
 *
 * A 429 or a 5xx is retried on a short ladder; anything else is a failure with
 * the service's own words, the key never among them.
 */
import { readFile } from 'node:fs/promises';

import { elevenLabsKey } from '../speech/elevenlabs.js';
import type { TranscribeConfig } from './config.js';
import { parseScribe, scribeCostUsd, scribeForm, scribeSegments, scribeUrl } from './elevenlabs.js';
import { transcriptionCostUsd } from './price.js';

export interface Segment { start: number; end: number; text: string }
export interface ChunkResult { segments: Segment[]; seconds: number; costUsd: number | null }

const RETRY_MS = [1_000, 4_000, 12_000];
const FAKE_LINE_SECONDS = 20;

function key(config: TranscribeConfig): string {
  // ElevenLabs has its own key, shared with its voice.
  if (config.provider === 'elevenlabs') return elevenLabsKey(process.env);
  // Another service never gets the OpenAI key (config.ts refuses to run without its own).
  if (config.provider === 'compat') return (process.env['TRANSCRIBE_API_KEY'] ?? '').trim();
  // A blank TRANSCRIBE_API_KEY is unset (the production compose passes the name through empty), so it falls back.
  return (process.env['TRANSCRIBE_API_KEY'] ?? '').trim() || (process.env['OPENAI_API_KEY'] ?? '').trim();
}

/** What a chunk cost: OpenAI's from price.ts, ElevenLabs' from its table, another service's as declared, else UNKNOWN. */
function costOf(config: TranscribeConfig, seconds: number): number | null {
  if (config.provider === 'elevenlabs') return scribeCostUsd(config.model, seconds);
  if (config.provider === 'compat') {
    return config.pricePerMinuteUsd === null || !Number.isFinite(seconds) || seconds < 0 ? null : (seconds / 60) * config.pricePerMinuteUsd;
  }
  return transcriptionCostUsd(config.model, seconds);
}

export async function transcribeChunk(config: TranscribeConfig, chunk: { path: string; seconds: number }, index: number): Promise<ChunkResult> {
  if (config.provider === 'fake') {
    const segments: Segment[] = [];
    // A line starts only where at least a second of sound is left, as speech does.
    for (let at = 0, k = 1; at + 1 <= chunk.seconds; at += FAKE_LINE_SECONDS, k += 1) {
      segments.push({ start: at, end: Math.min(at + FAKE_LINE_SECONDS, chunk.seconds), text: `FAKE TRANSCRIPT, no speech service ran: part ${index + 1}, line ${k}.` });
    }
    return { segments, seconds: chunk.seconds, costUsd: 0 };
  }
  const secret = key(config);
  const eleven = config.provider === 'elevenlabs';
  const endpoint = eleven ? scribeUrl(config.baseUrl) : `${config.baseUrl}/audio/transcriptions`;
  const bytes = await readFile(chunk.path);
  for (let attempt = 0; ; attempt += 1) {
    let form: FormData;
    if (eleven) {
      form = scribeForm({ bytes, type: 'audio/mpeg', filename: `part-${index + 1}.mp3`, model: config.model, lang: null, wordTimes: true });
    } else {
      form = new FormData();
      form.append('file', new Blob([bytes], { type: 'audio/mpeg' }), `part-${index + 1}.mp3`);
      form.append('model', config.model);
      form.append('response_format', 'verbose_json');
      form.append('timestamp_granularities[]', 'segment');
    }
    const headers: Record<string, string> = eleven ? { 'xi-api-key': secret } : { authorization: `Bearer ${secret}` };
    const response = await fetch(endpoint, { method: 'POST', headers, body: form });
    if ((response.status === 429 || response.status >= 500) && attempt < RETRY_MS.length) {
      await new Promise((r) => setTimeout(r, RETRY_MS[attempt] ?? 12_000));
      continue;
    }
    const text = await response.text();
    if (!response.ok) {
      const said = secret === '' ? text : text.split(secret).join('[redacted]');
      throw new Error(`the speech service answered ${response.status}: ${said.slice(0, 200)}`);
    }
    if (eleven) {
      const answer = parseScribe(text);
      if (answer === null) throw new Error('the speech service answered with something that is not JSON');
      const segments = scribeSegments(answer.words);
      if (segments.length === 0 && answer.text !== '') {
        throw new Error(`the speech service returned words without timestamps, so its lines cannot be timed (TRANSCRIBE_MODEL is ${config.model}).`);
      }
      const seconds = answer.seconds ?? chunk.seconds;
      return { segments, seconds, costUsd: costOf(config, seconds) };
    }
    let body: { segments?: { start?: number; end?: number; text?: string }[]; duration?: number; usage?: { seconds?: number }; text?: string };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      throw new Error('the speech service answered with something that is not JSON');
    }
    if (!Array.isArray(body.segments) && typeof body.text === 'string' && body.text.trim() !== '') {
      throw new Error(`the speech service returned words without segment timestamps, so its lines cannot be timed. Use a model that returns segments (TRANSCRIBE_MODEL is ${config.model}).`);
    }
    const segments = (body.segments ?? [])
      .filter((s): s is { start: number; end: number; text: string } => typeof s.start === 'number' && typeof s.end === 'number' && typeof s.text === 'string')
      .map((s) => ({ start: s.start, end: s.end, text: s.text }));
    const seconds = body.usage?.seconds ?? body.duration ?? chunk.seconds;
    return { segments, seconds, costUsd: costOf(config, seconds) };
  }
}
