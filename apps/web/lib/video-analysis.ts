/**
 * SIR'S VIDEO ANALYSIS — the parts COUNTED from the text (his 7 December
 * Content Studio: `parseTr`, `vStats`, `GLEX`, `STOP`, the caption import).
 *
 * Everything here is counted from what the person typed, pasted or imported,
 * by fixed rules, and the page says so ("Counted from your text, no AI"): the
 * words, the lines, the length and pace where the transcript carries times,
 * the most used words, the speakers NAMED BY THE TRANSCRIPT'S OWN LABELS, and
 * the garment words. No model is asked for any of it. A model's analysis and
 * its speaker estimate come from the API (routes/video-analyses.ts) and are
 * shown beside these, labelled as the model's — never in their place.
 *
 * WHERE THIS DIFFERS FROM HIS FILE, AND WHY:
 *   - Words, the most used words and the words per minute count what is SAID:
 *     the text after a line's time and label. His counted "[00:03]" and
 *     "VESNA:" as words, so a labelled transcript read longer than it is and a
 *     speaker's name led the most used words.
 *   - Pace needs a real length: the transcript's times, or the video's own
 *     duration. His estimated the length at 150 words a minute and then divided
 *     by it, which printed 150 wpm for every transcript without times — a
 *     figure computed from itself.
 *
 * No React here.
 */

/** His six steps (`VT`), in his order. The key is the step's identity in the address (?step=). */
export const VA_STEPS = [
  ['src', 'Video'], ['tr', 'Transcript'], ['an', 'Analysis'], ['spk', 'Speakers'], ['gar', 'Garments'], ['scr', 'Script'],
] as const;
export type VaStep = (typeof VA_STEPS)[number][0];
export const vaStepOf = (v: string | null): VaStep => VA_STEPS.find(([k]) => k === v)?.[0] ?? 'src';

/** His nine output formats (`FMTS_OUT`); the API holds the same list (packages/llm VIDEO_SCRIPT_FORMATS) and refuses any other. */
export const VA_FORMATS = [
  'Web series episode', 'Song', 'Short film', 'Ad film', 'Podcast episode', 'Reel / short', 'Stage play',
  'Documentary narration', 'Custom',
] as const;
export type VaFormat = (typeof VA_FORMATS)[number];

/** His garment lexicon (`GLEX`): the words "Garments mentioned in the transcript" looks for, each with an optional plural s. */
export const GARMENT_WORDS = [
  'coat', 'jacket', 'dress', 'saree', 'sari', 'kurta', 'kurti', 'shirt', 'tunic', 'uniform', 'scarf', 'hat', 'cap', 'boots', 'shoes',
  'gown', 'suit', 'blazer', 'sweater', 'cardigan', 'trousers', 'pants', 'jeans', 'skirt', 'dupatta', 'lehenga', 'sherwani', 'turban',
  'gloves', 'belt', 'tie', 'apron', 'robe', 'cloak', 'vest', 'hoodie', 'shorts', 'costume', 'outfit', 'wearing', 'wore', 'wears',
  'dressed', 'fabric', 'silk', 'cotton', 'wool', 'leather', 'velvet', 'linen',
] as const;

/** His stop words (`STOP`): left out of "Most used words". */
const STOP = new Set(('the a an and or but of to in on at for with from by is are was were be been it this that these those i you he she we they them '
  + 'his her their our your my me us not no so as if then than just do does did have has had will would can could should there here what when '
  + 'where who how which about into out up down over very more most some any all one also like get got going said say says').split(' '));

/** How many of the most used words are shown: his fourteen. */
export const TOP_WORDS = 14;

/** A time as his page writes it: 0:42, 12:05, 1:02:09. */
export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

/** A line's leading time, "[01:23]" or "1:02:09", with or without brackets (his `parseTs`), and the rest of the line. */
export function parseTime(line: string): { t: number | null; rest: string } {
  const m = /^\s*\[?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?\]?\s*/.exec(line);
  if (m === null) return { t: null, rest: line };
  const h = Number(m[1] ?? 0);
  const min = Number(m[2] ?? 0);
  const sec = Number(m[3] ?? 0);
  return { t: h * 3600 + min * 60 + sec, rest: line.slice(m[0].length) };
}

export interface TranscriptItem {
  /** Seconds, or null where the line has no time. */
  t: number | null;
  /** The speaker the line is said by: its own label, or the last label above it. Null before any label. */
  speaker: string | null;
  /** True where the line carries its own label ("VESNA: …"); a turn. */
  labelled: boolean;
  /** What is said: the line after its time and label. */
  text: string;
}

/**
 * A transcript, one line an utterance (his `parseTr`). A label is a name at
 * the start of the line, after any time, followed by a colon and a space —
 * at most three words, starting with a capital or a digit: "VESNA: …",
 * "DRAGUTIN MILOSAVLJEVIC: …". A line with no label is said by the last
 * speaker labelled above it.
 */
export function parseTranscript(text: string): TranscriptItem[] {
  const out: TranscriptItem[] = [];
  let current: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    const { t, rest } = parseTime(line);
    let said = rest;
    let label: string | null = null;
    const m = /^([A-Z0-9][^:[\]]{0,28}):\s+(.*)$/.exec(rest);
    if (m !== null && (m[1] ?? '').trim().split(/\s+/).length <= 3) {
      label = (m[1] ?? '').trim();
      said = m[2] ?? '';
    }
    if (label !== null) current = label;
    out.push({ t, speaker: label ?? current, labelled: label !== null, text: said.trim() });
  }
  return out;
}

const wordsIn = (s: string): number => s.split(/\s+/).filter((w) => w !== '').length;

export interface SpeakerCount {
  /** The label, as the transcript writes it: the speaker's identity on the page. */
  name: string;
  /** Lines that carry this label. */
  turns: number;
  /** Words said under this label, its own lines and the unlabelled lines after them. */
  words: number;
}

export interface GarmentMention {
  word: string;
  /** Times it appears, with or without a plural s. */
  n: number;
  /** The text around its first appearance. */
  context: string;
}

export interface TranscriptStats {
  items: TranscriptItem[];
  /** Words said (see the header: times and labels are not words). */
  words: number;
  lines: number;
  /** True when at least one line carries a time. */
  timed: boolean;
  /** Seconds: the last time in the transcript, or else the video's own length, or null when neither is known. */
  length: number | null;
  /** Where the length came from. */
  lengthFrom: 'times' | 'video' | null;
  /** Words a minute over the length; null when the length is not known. */
  pace: number | null;
  /** The most used words, most first, ties in the order they first appear. */
  top: [string, number][];
  /** The speakers named by the transcript's labels, in the order they first speak. */
  speakers: SpeakerCount[];
  /** Garment words found, most mentioned first, ties in his lexicon's order. */
  garments: GarmentMention[];
  /** Words said in each minute of the video, where the transcript carries times; otherwise empty. */
  perMinute: number[];
}

/**
 * Everything "At a glance", "Quick read", "From the labels in your transcript"
 * and "Garments mentioned in the transcript" show, counted from the text.
 * `videoSeconds` is the uploaded video's own duration, when the player has read
 * it: a length to divide by where the transcript has no times.
 */
export function transcriptStats(text: string, videoSeconds: number | null = null): TranscriptStats {
  const items = parseTranscript(text);
  const words = items.reduce((n, i) => n + wordsIn(i.text), 0);
  const times = items.flatMap((i) => (i.t === null ? [] : [i.t]));
  const timed = times.length > 0;
  const fromTimes = timed ? Math.max(...times) : null;
  const length = fromTimes !== null && fromTimes > 0 ? fromTimes : videoSeconds !== null && videoSeconds > 0 ? videoSeconds : null;
  const lengthFrom = length === null ? null : length === fromTimes ? 'times' : 'video';

  const freq = new Map<string, number>();
  for (const i of items) {
    for (const w of i.text.toLowerCase().replace(/\[[^\]]*\]/g, ' ').match(/[a-z']{3,}/g) ?? []) {
      if (!STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_WORDS);

  const bySpeaker = new Map<string, SpeakerCount>();
  for (const i of items) {
    if (i.speaker === null) continue;
    const s = bySpeaker.get(i.speaker) ?? { name: i.speaker, turns: 0, words: 0 };
    if (i.labelled) s.turns += 1;
    s.words += wordsIn(i.text);
    bySpeaker.set(i.speaker, s);
  }

  const garments = GARMENT_WORDS.flatMap((g): GarmentMention[] => {
    const hits = [...text.matchAll(new RegExp(`\\b${g}s?\\b`, 'gi'))];
    const first = hits[0];
    if (first === undefined) return [];
    const k = first.index;
    return [{ word: g, n: hits.length, context: text.slice(Math.max(0, k - 50), k + 60).replace(/\s+/g, ' ').trim() }];
  }).sort((a, b) => b.n - a.n);

  const perMinute = fromTimes === null ? [] : Array.from({ length: Math.max(1, Math.ceil(fromTimes / 60)) }, (_, m) =>
    items.filter((i) => i.t !== null && Math.floor(i.t / 60) === m).reduce((n, i) => n + wordsIn(i.text), 0));

  return {
    items, words, lines: items.length, timed, length, lengthFrom,
    pace: length === null ? null : Math.round(words / (length / 60)),
    top, speakers: [...bySpeaker.values()], garments, perMinute,
  };
}

/** The speaker or speakers with the most words: more than one where they tie, so "most talkative" never picks one of a tie. */
export function mostTalkative(speakers: readonly SpeakerCount[]): string[] {
  const most = Math.max(0, ...speakers.map((s) => s.words));
  return most === 0 ? [] : speakers.filter((s) => s.words === most).map((s) => s.name);
}

/**
 * A caption file as transcript lines (his `.srt` / `.vtt` import): each cue
 * becomes "[time] text" at its start time, its tags removed. A file with no
 * cues is taken as it is (a .txt transcript).
 */
export function importCaptions(file: string): string {
  if (!/(\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}\s*-->/.test(file)) return file;
  return file.replace(/^﻿?WEBVTT[^\n]*\n/, '').split(/\n\s*\n/).map((block) => {
    const lines = block.split(/\r?\n/).filter((x) => x.trim() !== '' && !/^\d+$/.test(x.trim()) && !/^(NOTE|STYLE)/.test(x));
    const cue = lines.findIndex((x) => x.includes('-->'));
    if (cue < 0) return '';
    const m = /(?:(\d{1,2}):)?(\d{2}):(\d{2})/.exec(lines[cue] ?? '');
    const at = m === null ? '' : `[${m[1] === undefined ? '' : `${m[1]}:`}${m[2] ?? ''}:${m[3] ?? ''}] `;
    return at + lines.slice(cue + 1).join(' ').replace(/<[^>]+>/g, '').trim();
  }).filter((l) => l !== '').join('\n');
}

/** A YouTube link's eleven-character video id (his `ytId`), or null. */
export function youTubeIdOf(url: string): string | null {
  const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/.exec(url);
  return m === null ? null : m[1] ?? null;
}

/* ── what the API keeps (routes/video-analyses.ts) ───────────────────────── */

export type SourceKind = 'none' | 'file' | 'youtube';

export interface RunBy {
  model: string;
  modelLabel: string;
  provider: 'anthropic' | 'fake';
  at: string;
  transcriptSha256: string;
  trimmed: boolean;
  /** The transcript has changed since the model read it. */
  stale: boolean;
}

export interface AnalysisResult {
  summary: string;
  tone: string;
  form: string;
  audience: string;
  themes: { title: string; note: string }[];
  structure: { label: string; at: string; note: string }[];
  moments: { at: string; what: string }[];
  costume: string[];
}

export interface SpeakersResult {
  count: number;
  confidence: 'low' | 'medium' | 'high';
  speakers: { label: string; role: string; evidence: string }[];
}

export type ScriptInput = 'transcript' | 'analysis' | 'speakers';

export interface ScriptBy {
  model: string;
  modelLabel: string;
  provider: 'anthropic' | 'fake';
  at: string;
  format: string;
  revised: boolean;
  used: ScriptInput[];
  edited: boolean;
}

export interface SavedAnalysis {
  id: string;
  title: string | null;
  sourceKind: SourceKind;
  youtubeId: string | null;
  fileName: string | null;
  transcript: string;
  format: string;
  remarks: string | null;
  script: string | null;
  scriptBy: ScriptBy | null;
  analysis: { result: AnalysisResult; by: RunBy } | null;
  speakers: { result: SpeakersResult; by: RunBy } | null;
  by: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedAnalysisItem {
  id: string;
  title: string | null;
  sourceKind: SourceKind;
  youtubeId: string | null;
  fileName: string | null;
  hasTranscript: boolean;
  hasAnalysis: boolean;
  hasSpeakers: boolean;
  hasScript: boolean;
  by: string;
  updatedAt: string;
}

export interface TranscriptSource { id: string; title: string; folder: string; lines: number; updatedAt: string }

/** The person's own fields, as the API takes them on POST and PUT: never what a model wrote. */
export interface DraftFields {
  title: string;
  sourceKind: SourceKind;
  youtubeId: string | null;
  fileName: string | null;
  transcript: string;
  format: VaFormat;
  remarks: string;
  script: string;
}

export const isFormat = (f: string): f is VaFormat => (VA_FORMATS as readonly string[]).includes(f);

export function draftOf(a: SavedAnalysis | null): DraftFields {
  return {
    title: a?.title ?? '', sourceKind: a?.sourceKind ?? 'none', youtubeId: a?.youtubeId ?? null, fileName: a?.fileName ?? null,
    transcript: a?.transcript ?? '', format: a !== null && isFormat(a.format) ? a.format : 'Web series episode',
    remarks: a?.remarks ?? '', script: a?.script ?? '',
  };
}

/**
 * The body for POST and PUT /v1/video-analyses, as the API will keep it: a title and remarks trimmed (the API
 * trims them), blank words as null ("not given"), the transcript and the script as written.
 */
export function bodyOf(d: DraftFields): Record<string, unknown> {
  const words = (s: string): string | null => (s.trim() === '' ? null : s.trim());
  return {
    title: words(d.title), sourceKind: d.sourceKind,
    ...(d.sourceKind === 'youtube' ? { youtubeId: d.youtubeId } : {}),
    ...(d.sourceKind === 'file' ? { fileName: d.fileName } : {}),
    transcript: d.transcript, format: d.format, remarks: words(d.remarks), script: d.script.trim() === '' ? null : d.script,
  };
}

/** A day as the page writes it, in India's time on the server and in every browser alike: "9 Dec 2026". */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Who wrote a model's answer, and when: the line printed under it. */
export function writtenBy(by: { modelLabel: string; at: string }): string {
  const day = dayOf(by.at);
  return day === '' ? `Written by ${by.modelLabel}` : `Written by ${by.modelLabel} on ${day}`;
}

/** True when the draft says something the saved analysis does not. */
export function draftDiffers(d: DraftFields, saved: SavedAnalysis | null): boolean {
  return JSON.stringify(bodyOf(d)) !== JSON.stringify(bodyOf(draftOf(saved)));
}
