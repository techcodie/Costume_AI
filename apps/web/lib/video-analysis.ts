/**
 * SIR'S VIDEO ANALYSIS — the parts COUNTED from the text (his 7 December
 * Content Studio: `parseTr`, `vStats`, `GLEX`, `STOP`, the caption import), and
 * the pure helpers his 10 December page reads what a person kept through
 * (names, scenes, frames, the mood board and the wish list: table 0188).
 *
 * Everything here is counted from what the person typed, pasted or imported,
 * or from what they marked, by fixed rules: the words, the lines, the length
 * and pace where the transcript carries times, the speakers NAMED BY THE
 * TRANSCRIPT'S OWN LABELS, the garment words, which scene a time falls in, and
 * who wears which look. No model is asked for any of it. A model's analysis and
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
 *   - His scenes, characters, frames and looks are generated; here each is what
 *     a person marked, named, captured or numbered, so a count of none is "not
 *     marked yet", never a zero that reads as a fact about the video.
 *
 * No React here.
 */

import { latestChanged } from './latest-changed';

/**
 * His 10 December tabs (`TABS`), in his order: the key is the tab's identity in the address (?tab=), the number
 * his step number (How it works has none).
 */
export const VA_TABS = [
  ['analyse', '1', 'Analyse'], ['script', '2', 'Script'], ['names', '3', 'Name characters'], ['costumes', '4', 'Costumes'],
  ['boards', '5', 'Scene boards'], ['mood', '6', 'Mood board'], ['wish', '7', 'Wish list'], ['how', '', 'How it works'],
] as const;
export type VaTab = (typeof VA_TABS)[number][0];

/** Where each of the 7 December steps (?step=) now lives, so an old link opens the same work. */
const STEP_TAB: Readonly<Record<string, VaTab>> = { src: 'analyse', tr: 'analyse', an: 'analyse', spk: 'analyse', gar: 'costumes', scr: 'script' };

/** The tab an address names: ?tab=, else an old ?step=, else Analyse. */
export function vaTabOf(tab: string | null, step: string | null = null): VaTab {
  const t = VA_TABS.find(([k]) => k === tab)?.[0];
  if (t !== undefined) return t;
  return (step === null ? undefined : STEP_TAB[step]) ?? 'analyse';
}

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

/** A time as his 7 December page writes it: 0:42, 12:05, 1:02:09. */
export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

/** A timecode as his 10 December page writes one (`tc`): 00:00:42, 01:02:09. */
export function timecode(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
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

/** The service that answered: Anthropic, an OpenAI-compatible one (LLM_PROVIDER=compat), or the fake. */
export type RunProvider = 'anthropic' | 'compat' | 'fake';

export interface RunBy {
  model: string;
  modelLabel: string;
  provider: RunProvider;
  at: string;
  transcriptSha256: string;
  trimmed: boolean;
  /** How many characters of the transcript the model read, when the run recorded it; null on an older answer. */
  readChars: number | null;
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
  provider: RunProvider;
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
  /** What a model that reads pictures saw in the kept frames; null until one has read them. Never a person's tags. */
  garments?: { result: GarmentsRead; by: GarmentsBy } | null;
  by: string;
  createdAt: string;
  updatedAt: string;
}

/** One read of the kept frames: each answer filed under its frame by id. */
export interface GarmentsRead { frames: { frameId: string; atMs: number; garments: VaGarment[] }[] }
export interface GarmentsBy {
  model: string;
  modelLabel: string;
  provider: RunProvider;
  at: string;
  /** The frames sent, in time order; fewer than `framesKept` when some were left out (eight at most, or not a picture it reads). */
  frameIds: string[];
  framesKept: number;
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

/** The analysis a bare /video-analysis reopens: the one changed last (lib/latest-changed.ts). */
export const latestAnalysis = (items: readonly SavedAnalysisItem[]): SavedAnalysisItem | null => latestChanged(items);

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

/* ── what a person keeps on an analysis (routes/video-analysis-curation.ts, table 0188) ─────────────── */

/** His five garment categories (`gList`), in his order; the API refuses any other. */
export const GARMENT_CATEGORIES = ['Top', 'Bottom', 'Outerwear', 'Footwear', 'Accessory'] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];
/** The words a garment carries besides its category, in his tag order (`tagsHTML`: pattern, colour, fabric, type). */
export const GARMENT_FIELDS = ['pattern', 'colour', 'fabric', 'type'] as const;
export type GarmentField = (typeof GARMENT_FIELDS)[number];
/** A look is numbered 1 to 12 (the CHECK's range). */
export const LOOK_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
/** The wish-list folder every analysis starts with, his `Favourites`. */
export const FAVOURITES = 'Favourites';

export interface VaGarment { category: GarmentCategory; type: string | null; colour: string | null; pattern: string | null; fabric: string | null }
export interface VaName { label: string; name: string }
export interface VaScene { id: string; startMs: number; title: string; boardAt: string | null }
export interface VaFrame {
  id: string; fileId: string; atMs: number; speakerLabel: string | null; look: number | null; garments: VaGarment[];
  era: string | null; remark: string | null; pushedAt: string | null; by: string; createdAt: string;
}
export interface VaFolder { id: string; name: string }
export interface VaWishItem { id: string; folderId: string; sceneId: string | null; frameId: string | null }
export interface VaCuration { names: VaName[]; scenes: VaScene[]; frames: VaFrame[]; folders: VaFolder[]; wish: VaWishItem[] }

export const EMPTY_CURATION: VaCuration = { names: [], scenes: [], frames: [], folders: [], wish: [] };

/** A speaker label's name as the person typed it, or the label itself: what every tab prints for a speaker. */
export function nameOf(names: readonly VaName[], label: string | null): string {
  if (label === null) return 'No speaker set';
  return names.find((n) => n.label === label)?.name ?? label;
}

/**
 * The speakers on the page, by label: the transcript's labels in the order they first speak, then any label a
 * frame carries that the transcript no longer has (a transcript edited after the frame was taken).
 */
export function speakerLabels(items: readonly TranscriptItem[], frames: readonly VaFrame[]): string[] {
  const out: string[] = [];
  for (const i of items) if (i.labelled && i.speaker !== null && !out.includes(i.speaker)) out.push(i.speaker);
  for (const f of frames) if (f.speakerLabel !== null && !out.includes(f.speakerLabel)) out.push(f.speakerLabel);
  return out;
}

/**
 * HIS "FILL SAMPLE NAMES" (`data-fill`, `NAMES`): the thirty made-up names his sample film is filled with, his own
 * list. Offered only in a sample-data studio, where every screen already says "Sample data": a made-up name on a
 * real video would be an invented person in a real record.
 */
export const VA_SAMPLE_NAMES = [
  'Mira Kapoor', 'Jonas Weir', 'Anaya Rao', 'Tomas Ruiz', 'Leila Haddad', 'Owen Pryce', 'Priya Menon', 'Karl Voss',
  'Sana Qureshi', 'Ivo Petrov', 'Noor Ali', 'Felix Hart', 'Dara Okafor', 'Hugo Lang', 'Isha Nair', 'Rafael Cruz',
  'Yuki Mori', 'Elena Sorel', 'Bram Dekker', 'Zara Khan', 'Theo Marsh', 'Mei Lin', 'Arjun Bhat', 'Clara Voigt',
  'Sami Rahal', 'Nina Costa', 'Otto Brandt', 'Lucia Ferro', 'Kabir Shah', 'Edda Holm',
] as const;

/** A label that names nobody: "SPEAKER 2", "S1", "VOICE", "UNKNOWN", or anything with a digit in it. */
const NAMELESS = /^(?:speaker|spk|voice|person|unknown|unidentified|interviewer|interviewee)\b|\d/i;

/**
 * A SPEAKER LABEL WRITTEN AS A NAME: "VESNA" → "Vesna", "DRAGUTIN MILOSAVLJEVIC" → "Dragutin Milosavljevic". Null for
 * a label that names nobody (NAMELESS), and for one already written as its own name, where there is nothing to fill.
 * Each word keeps its first letter, and the letter after an apostrophe or a hyphen, as a capital.
 */
export function nameFromLabel(label: string): string | null {
  const t = label.trim().replace(/\s+/g, ' ');
  if (t === '' || NAMELESS.test(t) || !/\p{L}/u.test(t)) return null;
  const name = t.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_m, before: string, letter: string) => before + letter.toUpperCase());
  return name === t ? null : name;
}

/**
 * WHAT A FILL WRITES: a name for each speaker with none yet, never over a name a person typed. "labels" writes each
 * label that reads as a name (nameFromLabel); "sample" writes his sample names, one each, skipping any already used.
 * Speakers are matched by label; sample names go to the speakers in the order the page lists them.
 */
export function namesToFill(labels: readonly string[], names: readonly VaName[], from: 'labels' | 'sample'): VaName[] {
  const has = new Set(names.filter((n) => n.name.trim() !== '').map((n) => n.label));
  const open = labels.filter((l) => !has.has(l));
  if (from === 'labels') return open.flatMap((label) => { const name = nameFromLabel(label); return name === null ? [] : [{ label, name }]; });
  const used = new Set(names.map((n) => n.name.trim()));
  const free = VA_SAMPLE_NAMES.filter((n) => !used.has(n));
  return open.flatMap((label, i) => { const name = free[i]; return name === undefined ? [] : [{ label, name }]; });
}

export interface SpeakerFacts {
  label: string;
  /** Lines said under the label, its own and the unlabelled lines after them. */
  lines: number;
  frames: number;
  /** Seconds: the first timed line the label says, or null where none of its lines carries a time. */
  firstAt: number | null;
}

/** "N lines, M frames, first heard at …" for each speaker (his `stats`). */
export function speakerFacts(items: readonly TranscriptItem[], frames: readonly VaFrame[]): SpeakerFacts[] {
  return speakerLabels(items, frames).map((label) => {
    const said = items.filter((i) => i.speaker === label);
    const timed = said.flatMap((i) => (i.t === null ? [] : [i.t]));
    return { label, lines: said.length, frames: frames.filter((f) => f.speakerLabel === label).length, firstAt: timed.length === 0 ? null : Math.min(...timed) };
  });
}

/**
 * The line playing at a time (his `curLine`): the last line whose time is at or before it. Lines are taken in the
 * transcript's order, and a line with no time never matches. -1 when no timed line has started.
 */
export function lineAt(items: readonly TranscriptItem[], seconds: number): number {
  let at = -1;
  items.forEach((i, n) => { if (i.t !== null && i.t <= seconds && (at < 0 || (items[at]?.t ?? -1) <= i.t)) at = n; });
  return at;
}

export interface SceneRange {
  scene: VaScene;
  /** Its place among the marked scenes, from 1: OUR count, printed with a # so it never reads as a production's number. */
  n: number;
  startMs: number;
  /** Where the next marked scene starts, else the end of the video where that is known, else null (it runs on). */
  endMs: number | null;
}

/** The marked scenes in time order, each running to the next one's start. `endSeconds` is the video's length when known. */
export function sceneRanges(scenes: readonly VaScene[], endSeconds: number | null): SceneRange[] {
  const sorted = [...scenes].sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
  const end = endSeconds === null ? null : Math.round(endSeconds * 1000);
  return sorted.map((scene, i) => {
    const next = sorted[i + 1];
    return { scene, n: i + 1, startMs: scene.startMs, endMs: next !== undefined ? next.startMs : end !== null && end > scene.startMs ? end : null };
  });
}

/** The marked scene a moment falls in, or null before the first one (or past a known end). */
export function sceneAt(ranges: readonly SceneRange[], ms: number): SceneRange | null {
  return ranges.find((r) => ms >= r.startMs && (r.endMs === null || ms < r.endMs)) ?? null;
}

/** A scene as every tab names it: "#2 Fitting room". The # says the number is our count of the marked scenes. */
export const sceneLabel = (r: SceneRange): string => `#${r.n} ${r.scene.title}`;

/** The default title of a scene marked at a moment. */
export const sceneTitleAt = (seconds: number): string => `Scene at ${timecode(seconds)}`;

/** The speakers who say a timed line inside a scene, in the order they first speak there. */
export function sceneSpeakers(items: readonly TranscriptItem[], r: SceneRange): string[] {
  const out: string[] = [];
  for (const i of items) {
    if (i.t === null || i.speaker === null) continue;
    const ms = i.t * 1000;
    if (ms >= r.startMs && (r.endMs === null || ms < r.endMs) && !out.includes(i.speaker)) out.push(i.speaker);
  }
  return out;
}

/** The frames taken inside a scene, in time order. */
export const framesIn = (frames: readonly VaFrame[], r: SceneRange): VaFrame[] =>
  frames.filter((f) => f.atMs >= r.startMs && (r.endMs === null || f.atMs < r.endMs)).sort((a, b) => a.atMs - b.atMs);

/** "Top: navy coat" (his `gList` line): the category and what was tagged of its colour and type. */
export function garmentLine(g: VaGarment): string {
  const what = [g.colour, g.type].filter((w): w is string => w !== null).join(' ').toLowerCase();
  return what === '' ? g.category : `${g.category}: ${what}`;
}

/** "navy coat" (his `flatTags`): a garment as one short tag, its category where nothing else was tagged. */
export function garmentTag(g: VaGarment): string {
  const what = [g.colour, g.type].filter((w): w is string => w !== null).join(' ');
  return what === '' ? g.category : what;
}

export interface Look {
  /** The speaker label the frames carry. */
  label: string;
  look: number;
  frames: VaFrame[];
}

/** The looks a person numbered: one per speaker and look number, each with its frames in time order. */
export function looksOf(frames: readonly VaFrame[]): Look[] {
  const out: Look[] = [];
  for (const f of [...frames].sort((a, b) => a.atMs - b.atMs)) {
    if (f.speakerLabel === null || f.look === null) continue;
    const at = out.find((l) => l.label === f.speakerLabel && l.look === f.look);
    if (at === undefined) out.push({ label: f.speakerLabel, look: f.look, frames: [f] }); else at.frames.push(f);
  }
  return out.sort((a, b) => a.label.localeCompare(b.label) || a.look - b.look);
}

export interface PlotRow {
  label: string;
  /** For each marked scene, in order: the look of the first numbered frame there, 0 where frames carry no look, null where none were taken. */
  cells: (number | null)[];
  frames: number;
  looks: number;
}

/** His "Who wears which look, scene by scene": a row per speaker with frames, a cell per marked scene. */
export function plotRows(frames: readonly VaFrame[], ranges: readonly SceneRange[], order: 'frames' | 'looks'): PlotRow[] {
  const labels = [...new Set(frames.flatMap((f) => (f.speakerLabel === null ? [] : [f.speakerLabel])))];
  const rows = labels.map((label): PlotRow => {
    const own = frames.filter((f) => f.speakerLabel === label);
    return {
      label,
      cells: ranges.map((r) => {
        const here = framesIn(own, r);
        if (here.length === 0) return null;
        return here.find((f) => f.look !== null)?.look ?? 0;
      }),
      frames: own.length,
      looks: new Set(own.flatMap((f) => (f.look === null ? [] : [f.look]))).size,
    };
  });
  // His two sorts: most appearances (here, frames) or most costumes; ties by label, never by position.
  return rows.sort((a, b) => (order === 'frames' ? b.frames - a.frames || b.looks - a.looks : b.looks - a.looks || b.frames - a.frames)
    || a.label.localeCompare(b.label));
}

export interface MoodFolder {
  /** The scene the frames fall in, or null for frames taken outside every marked scene. */
  range: SceneRange | null;
  frames: VaFrame[];
}

/** His mood board (`moodGroups`): the pushed frames, a folder per scene in scene order, then those in no scene. */
export function moodFolders(frames: readonly VaFrame[], ranges: readonly SceneRange[]): MoodFolder[] {
  const pushed = frames.filter((f) => f.pushedAt !== null).sort((a, b) => a.atMs - b.atMs);
  const out: MoodFolder[] = ranges.map((r) => ({ range: r, frames: pushed.filter((f) => sceneAt(ranges, f.atMs)?.scene.id === r.scene.id) }))
    .filter((g) => g.frames.length > 0);
  const loose = pushed.filter((f) => sceneAt(ranges, f.atMs) === null);
  return loose.length === 0 ? out : [...out, { range: null, frames: loose }];
}

export const NOT_IN_A_SCENE = 'Not in a marked scene';

/** His "Copy as CSV": scene, timecode, character, look, tags, remark — every field quoted. */
export function moodCsv(folders: readonly MoodFolder[], names: readonly VaName[]): string {
  const q = (s: string): string => `"${s.replace(/"/g, '""')}"`;
  const rows = [['scene', 'timecode', 'character', 'look', 'tags', 'remark']];
  for (const g of folders) {
    for (const f of g.frames) {
      rows.push([
        g.range === null ? NOT_IN_A_SCENE : sceneLabel(g.range), timecode(f.atMs / 1000), nameOf(names, f.speakerLabel),
        f.look === null ? '' : `Look ${f.look}`, f.garments.map(garmentTag).join('; '), f.remark ?? '',
      ]);
    }
  }
  return rows.map((r) => r.map(q).join(',')).join('\n');
}

/** The transcript as his "Copy script" writes it: "[00:01:23] Name: text", a line with no time without one. */
export function scriptText(items: readonly TranscriptItem[], names: readonly VaName[]): string {
  return items.map((i) => `${i.t === null ? '' : `[${timecode(i.t)}] `}${i.speaker === null ? '' : `${nameOf(names, i.speaker)}: `}${i.text}`).join('\n');
}

/** The lines his scene filter and search leave (`filtered`): inside the scene when one is chosen, and matching the words. */
export function filterLines(items: readonly TranscriptItem[], names: readonly VaName[], range: SceneRange | null, words: string): number[] {
  const q = words.trim().toLowerCase();
  return items.flatMap((i, n) => {
    if (range !== null && (i.t === null || i.t * 1000 < range.startMs || (range.endMs !== null && i.t * 1000 >= range.endMs))) return [];
    if (q !== '' && !i.text.toLowerCase().includes(q) && !nameOf(names, i.speaker).toLowerCase().includes(q)) return [];
    return [n];
  });
}

export interface CountTile {
  key: 'characters' | 'speakers' | 'lines' | 'scenes' | 'costumes' | 'frames';
  label: string;
  /** The count, or null where there is nothing to count yet: shown as a dash with the reason, never as 0. */
  value: number | null;
  /** Where the number comes from, or why there is none. */
  from: string;
}

/** His six tiles (Characters, Speakers, Script lines, Scenes, Costumes, Screenshots), each counted from what is kept. */
export function countTiles(items: readonly TranscriptItem[], c: VaCuration): CountTile[] {
  const labels = speakerLabels(items, []);
  const named = labels.filter((l) => c.names.some((n) => n.label === l)).length;
  const looks = looksOf(c.frames).length;
  const tile = (key: CountTile['key'], label: string, n: number, from: string, none: string): CountTile =>
    ({ key, label, value: n > 0 ? n : null, from: n > 0 ? from : none });
  return [
    tile('characters', 'Characters', named, 'named by you', labels.length === 0 ? 'no speaker labels yet' : 'none named yet'),
    tile('speakers', 'Speakers', labels.length, 'labels in the transcript', 'no speaker labels yet'),
    tile('lines', 'Script lines', items.length, 'lines in the transcript', 'no transcript yet'),
    tile('scenes', 'Scenes', c.scenes.length, 'marked by you', 'none marked yet'),
    tile('costumes', 'Costumes', looks, 'looks you numbered', 'no looks numbered yet'),
    tile('frames', 'Screenshots', c.frames.length, 'frames you captured', 'none captured yet'),
  ];
}

/** Which wish-list folder holds a scene or a frame, by its id. */
export function wishPlace(c: VaCuration, thing: { sceneId: string } | { frameId: string }): { item: VaWishItem; folder: VaFolder } | null {
  const item = c.wish.find((w) => ('sceneId' in thing ? w.sceneId === thing.sceneId : w.frameId === thing.frameId));
  const folder = item === undefined ? undefined : c.folders.find((f) => f.id === item.folderId);
  return item === undefined || folder === undefined ? null : { item, folder };
}
