/**
 * LISTENING THROUGH ELEVENLABS (Scribe) — `TRANSCRIBE_PROVIDER=elevenlabs`. The same service the natural voice can
 * use (speech/elevenlabs.ts: its address, its key ELEVENLABS_API_KEY, how a refusal is read), here turning speech into
 * words: a voice note in the chat (assistant/chat-reader.ts), a few seconds for the chat corner's voice mode
 * (routes/speech.ts /hear), and, once the database allows it, a video's sound chunk by chunk (runner.ts).
 *
 * ── WHAT WAS READ, AND WHERE (2026-12-24) ──
 *
 * https://elevenlabs.io/docs/api-reference/speech-to-text/convert
 *   `POST https://api.elevenlabs.io/v1/speech-to-text`, multipart/form-data, key in `xi-api-key` (the examples). Fields:
 *   `model_id` (required; the page lists no values, its examples use `scribe_v2`), `file` (at least 100 ms, under
 *   5 GB), `language_code` (ISO-639-1 or -3; unset, it is predicted), `tag_audio_events` (tags such as "(laughter)"),
 *   `timestamps_granularity` (`word` or `character`). The answer: `text`, `language_code`, `words` — each with `text`,
 *   `type` (`word`, `spacing` or `audio_event`), `start` and `end` in seconds (either may be null) — and an optional
 *   `audio_duration_secs`. 422 is a validation error. The page documents no other error status; the shared error
 *   reference (speech/elevenlabs.ts) covers 401, 402 and 429.
 * https://elevenlabs.io/docs/overview/models
 *   `scribe_v3` — the recorded-audio model, "27% fewer word errors than Scribe v2"; `scribe_v2` remains available;
 *   `scribe_v1` is deprecated. `scribe_v3_live` and `scribe_v2_realtime` are realtime models over a WebSocket, which
 *   this one-request upload cannot use, so they are refused by name. 90+ languages; the page does not list them one
 *   by one, so Hindi is not confirmed there for Scribe specifically.
 * https://elevenlabs.io/pricing/api
 *   Batch (Scribe v3, Scribe v2, Scribe v2 Medical) $0.20 an hour; realtime $0.22. "Billing is per second with no
 *   minimum." A model with no row below is priced NULL — unknown — never 0.
 *
 * ── WHY ITS LINES ARE TIMED BY WORD ──
 *
 * A transcript's lines are timed (runner.ts), and Scribe times words, not sentences. So a chunk's words are joined
 * into lines here: a line ends after a word that ends a sentence, before a pause of more than LINE_PAUSE_SECONDS, or
 * once it has run LINE_MAX_SECONDS. A word with no time joins the line it falls in; an answer with words and no time
 * at all fails, as an untimed answer does from OpenAI's service — never lines that all claim the chunk's first second.
 */
/** The recorded-audio model this app asks for unless TRANSCRIBE_MODEL names another. */
export const SCRIBE_DEFAULT_MODEL = 'scribe_v3';

/** Realtime models: a live connection, not an upload. */
export const isRealtimeScribe = (model: string): boolean => /_(live|realtime)$/i.test(model);

/* ── prices, with their date ────────────────────────────────────────────── */

export const SCRIBE_PRICES_VERIFIED_AT = '2026-12-24';
export const SCRIBE_PRICE_STALE_AFTER_DAYS = 90;
/** US dollars an hour of audio, list price, billed by the second. */
export const SCRIBE_PRICES: Readonly<Record<string, { perHourUsd: number }>> = {
  scribe_v3: { perHourUsd: 0.2 },
  scribe_v2: { perHourUsd: 0.2 },
};

export function scribeCostUsd(model: string, seconds: number | null): number | null {
  const price = SCRIBE_PRICES[model];
  if (price === undefined || seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  return (seconds / 3600) * price.perHourUsd;
}

export function scribePriceAgeDays(now: Date = new Date()): number {
  return Math.floor((now.getTime() - Date.parse(`${SCRIBE_PRICES_VERIFIED_AT}T00:00:00Z`)) / 86_400_000);
}

/* ── the request ────────────────────────────────────────────────────────── */

/**
 * The documented form: the audio as `file`, the model, no sound tags (a line of words, not "(laughter)"), and word
 * times when the caller needs lines. `lang` tells the service the language when the person chose one.
 */
export function scribeForm(input: { bytes: Uint8Array; type: string; filename: string; model: string; lang: 'en' | 'hi' | null; wordTimes: boolean }): FormData {
  const form = new FormData();
  form.append('file', new Blob([input.bytes], { type: input.type }), input.filename);
  form.append('model_id', input.model);
  form.append('tag_audio_events', 'false');
  if (input.wordTimes) form.append('timestamps_granularity', 'word');
  if (input.lang !== null) form.append('language_code', input.lang);
  return form;
}

export const scribeUrl = (base: string): string => `${base}/v1/speech-to-text`;

/* ── the answer ─────────────────────────────────────────────────────────── */

export interface ScribeWord { text: string; type: 'word' | 'spacing' | 'audio_event'; start: number | null; end: number | null }
export interface ScribeAnswer { text: string; words: ScribeWord[]; seconds: number | null }

const time = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** The answer's text, words and length; null when it is not the documented JSON. */
export function parseScribe(raw: string): ScribeAnswer | null {
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return null; }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  const words: ScribeWord[] = (Array.isArray(o['words']) ? o['words'] : []).flatMap((w): ScribeWord[] => {
    if (typeof w !== 'object' || w === null) return [];
    const r = w as Record<string, unknown>;
    if (typeof r['text'] !== 'string') return [];
    const type = r['type'] === 'spacing' || r['type'] === 'audio_event' ? r['type'] : 'word';
    return [{ text: r['text'], type, start: time(r['start']), end: time(r['end']) }];
  });
  return { text: typeof o['text'] === 'string' ? o['text'].replace(/\s+/g, ' ').trim() : '', words, seconds: time(o['audio_duration_secs']) };
}

/** A pause longer than this between two words starts a new line. */
export const LINE_PAUSE_SECONDS = 1.5;
/** A line that has run this long ends at its next word. */
export const LINE_MAX_SECONDS = 30;
/** A word that ends a sentence: English and Devanagari full stops, question and exclamation marks. */
const SENTENCE_END = /[.!?।॥…]["'”’)\]]*$/;

export interface ScribeSegment { start: number; end: number; text: string }

/**
 * Lines from Scribe's words, in the shape runner.ts writes (seconds within the chunk). Spacing is kept between
 * words; sound tags are left out. Words with no time at all give no segments — the caller decides that is a failure.
 */
export function scribeSegments(words: readonly ScribeWord[]): ScribeSegment[] {
  const out: ScribeSegment[] = [];
  let current: { start: number; end: number; parts: string[] } | null = null;
  let pending = '';
  const close = (): void => {
    if (current === null) return;
    const text = current.parts.join('').replace(/\s+/g, ' ').trim();
    if (text !== '') out.push({ start: current.start, end: Math.max(current.start, current.end), text });
    current = null;
  };
  for (const w of words) {
    if (w.type === 'audio_event') continue;
    if (w.type === 'spacing') { pending += w.text; continue; }
    const start = w.start ?? w.end;
    const end = w.end ?? w.start;
    if (current === null) {
      if (start === null || end === null) { pending = ''; continue; } // a line starts only where a time is known
      current = { start, end, parts: [w.text] };
    } else {
      const gap = start === null ? 0 : start - current.end;
      if (start !== null && (gap > LINE_PAUSE_SECONDS || start - current.start >= LINE_MAX_SECONDS)) {
        close();
        current = { start, end: end ?? start, parts: [w.text] };
      } else {
        current.parts.push(pending, w.text);
        if (end !== null) current.end = Math.max(current.end, end);
      }
    }
    pending = '';
    if (SENTENCE_END.test(w.text)) close();
  }
  close();
  return out;
}
