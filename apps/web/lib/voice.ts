/**
 * ONE VOICE FOR THE WHOLE APP, APART FROM THE BROWSER — sir's point of 20 December: "The voice should sound natural and
 * human-like." Three places read answers aloud: the chat corner's Talk (lib/useTalk.ts), the floating helper
 * (components/CostumeAiHelper.tsx) and the Ask page (components/AskDesk.tsx). All three speak through lib/speaker.ts,
 * and lib/speaker.ts decides with these:
 *
 *   pickVoice       the most natural voice this device lists for the text, by name and language — never by its place
 *                   in the browser's list, which differs between browsers and loads late
 *   cleanForSpeech  the text as a voice should read it: no markdown, no web address read out letter by letter, no
 *                   emoji, no bullet, no [1]; a sign that means something before a number is said as its word
 *   speechChunks    the text cut into pieces a browser voice says whole (Chrome stops a long utterance part way)
 *   serverPieces    the text cut for the server's voice: a short first piece, so the voice starts soon
 *
 * No React and no browser here; unit/voice.test.ts holds them.
 */

/** The fields of a browser voice (SpeechSynthesisVoice) the choice reads. */
export interface VoiceLike { name: string; lang: string; voiceURI: string; localService: boolean; default: boolean }

/** Devanagari in the text: a Hindi passage, which only a Hindi voice can read. */
export const hasDevanagari = (text: string): boolean => /[ऀ-ॿ]/.test(text);

/* ── which voice ──────────────────────────────────────────────────────────────────────────────────────────────── */

/** Voices macOS ships as jokes and effects. Never chosen, whatever their language. */
const NOVELTY = new Set([
  'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged', 'good news', 'hysterical', 'jester', 'junior',
  'organ', 'pipe organ', 'princess', 'ralph', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox', 'fred', 'kathy',
]);

/**
 * How human a voice sounds, read from its name; the language only orders voices within one of these tiers. A
 * natural voice in another English beats a robotic one in Indian English: what sir heard as robotic was the old
 * desktop voices (Windows' "Microsoft Heera", macOS's compact ones), which are Indian English and still sound it.
 *
 *   NATURAL  the newest voices: Edge's "Online (Natural)", Apple's "(Premium)" and "(Enhanced)", any "Neural"
 *   SERVER   the browser maker's voices on its servers: Chrome's "Google …", any other "Online" or "network" voice
 *   DEVICE   an ordinary voice on the device
 *   COMPACT  Apple's smallest voices, the most robotic of all
 */
export const VOICE_TIER = { NATURAL: 300, SERVER: 200, DEVICE: 100, COMPACT: 50 } as const;

function tier(v: VoiceLike): number {
  if (/\b(?:natural|neural|premium|enhanced)\b/i.test(v.name)) return VOICE_TIER.NATURAL;
  if (/^\s*google\b/i.test(v.name) || /\b(?:online|network)\b/i.test(v.name)) return VOICE_TIER.SERVER;
  if (/compact/i.test(`${v.name} ${v.voiceURI}`)) return VOICE_TIER.COMPACT;
  return VOICE_TIER.DEVICE;
}

/**
 * en-IN for an English text (or the English the human assistant is set to speak, `prefer`), hi-IN for a Hindi one;
 * another English, or another Hindi, next; any other language never.
 */
function languageScore(lang: string, hindi: boolean, prefer: string = 'en-IN'): number | null {
  const l = lang.replace(/_/g, '-').toLowerCase();
  if (hindi) return l === 'hi-in' ? 60 : l === 'hi' || l.startsWith('hi-') ? 55 : null;
  if (l === prefer.toLowerCase()) return 60;
  if (l === 'en-in') return 45;
  if (l === 'en-gb') return 40;
  if (l === 'en-us') return 38;
  if (l === 'en' || l.startsWith('en-')) return 34;
  return null;
}

export interface VoiceChoice {
  /** A Hindi text: only a Hindi voice reads it. */
  hindi: boolean;
  /**
   * Only a voice that runs on this device. For an answer that quotes a file the visitor attached themselves: its
   * words go to nobody's server, the browser maker's included (lib/useTalk.ts).
   */
  deviceOnly?: boolean;
  /** The English the human assistant speaks (her settings, 0243): en-IN unless she is set to en-GB or en-US. */
  prefer?: 'en-IN' | 'en-GB' | 'en-US';
}

/**
 * A voice's score for a text, or null when it cannot read it or must not: the tier, then the language. A voice on the
 * browser maker's servers (`localService` false) is allowed — those are the most human ones on Windows and Android, and
 * every page that speaks says the browser's voice may run there (lib/speech.ts) — unless the choice is `deviceOnly`.
 */
export function voiceScore(v: VoiceLike, choice: VoiceChoice): number | null {
  if (choice.deviceOnly === true && !v.localService) return null;
  const language = languageScore(v.lang, choice.hindi, choice.prefer);
  if (language === null) return null;
  const name = v.name.trim().toLowerCase().replace(/\s*\(.*\)\s*$/, '');
  if (NOVELTY.has(name)) return null;
  return tier(v) + language;
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The voice to say a text in: the highest score, ties broken by name and then by voiceURI, so the same device always
 * gives the same voice whatever order its list arrived in. Null when no voice can read it (the browser's own default
 * is then used, in en-IN or hi-IN).
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], choice: VoiceChoice): V | null {
  let best: { v: V; score: number } | null = null;
  for (const v of voices) {
    const score = voiceScore(v, choice);
    if (score === null) continue;
    if (best === null || score > best.score || (score === best.score && (byText(v.name, best.v.name) || byText(v.voiceURI, best.v.voiceURI)) < 0)) {
      best = { v, score };
    }
  }
  return best?.v ?? null;
}

/**
 * How fast and how high a browser voice speaks. A natural voice is tuned by its maker and keeps its own pace; an older
 * one is slowed a little, which is most of what makes it easier to follow. Pitch is never changed: a raised or lowered
 * pitch is what makes a voice sound synthetic.
 */
export function speakingRate(v: VoiceLike | null): number {
  return v !== null && tier(v) === VOICE_TIER.NATURAL ? 1 : 0.95;
}
export const SPEAKING_PITCH = 1;

/* ── what a voice reads ───────────────────────────────────────────────────────────────────────────────────────── */

/** A web address: up to the last character that is not closing punctuation, so "see example.org." keeps its full stop. */
const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]}'’”]/gi;
/** Tags a helper's answer or a note may carry: removed, their words kept. Only in a tag's own shape, so "<S M L>" stays. */
const TAG = /<\/?(?:a|b|i|u|s|p|br|hr|li|ul|ol|em|strong|small|span|div|code|pre|sup|sub|mark|blockquote|table|thead|tbody|tr|td|th|h[1-6])(?:\s[^<>]*)?\/?>/gi;
/** A line that is a list item, a heading or a table row: it ends a sentence even when it has no full stop. */
const LIST_ITEM = /^\s*(?:[-*+•·–—▪◦‣]|\d{1,2}[.)])\s+/;
const HEADING = /^\s*#{1,6}\s+/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;
/** A rule across the page (---, ***, ___): nothing to read. */
const RULE = /^\s*(?:[-*_]\s*){3,}$/;
/** Pictures and marks a voice would name ("sparkles", "black star") or spell, and that carry no words. */
const PICTOGRAPHS = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}•·▪▫■□●○◆◇►▶▸✦✧★☆✓✔✗✘]/gu;
/** Where a voice pauses after a sentence; Devanagari's danda too. */
const ENDS = /[.!?…।:;,]["'”’)]*$/;

/**
 * A text as a voice should read it. Plain sentences come back as they were, with their whitespace collapsed; what
 * changes is only what a voice cannot say well:
 *
 *   markdown        **bold**, _italic_, `code`, # headings, > quotes, - bullets, 1. numbers, table pipes: the marks go,
 *                   the words stay; a struck-out ~~word~~ goes with its marks (it is no longer what the text says)
 *   a link          [its words](address) is its words; a bare address is "a link"; a picture's ![…](…) is nothing
 *   [1]             a citation marker, shown on the screen beside its passage, is never said
 *   emoji, ✦, •     nothing; a list item and a heading end their own sentence, so the voice pauses where the screen
 *                   breaks the line
 *   a sign          before a number, said as the word a person reads it as: "< 2 cm" is "less than 2 cm", "~5" is
 *                   "about 5", "#3" is "number 3", "30 -> 32" is "30 to 32"; never dropped
 */
export function cleanForSpeech(text: string): string {
  const lines = text
    .replace(TAG, ' ')
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, ' ')
    .replace(/\[([^\]\n]+)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, '$1')
    .replace(/```[^\n]*/g, ' ')
    .split(/\r?\n/)
    .map((raw) => {
      if (TABLE_RULE.test(raw) || RULE.test(raw)) return '';
      const ends = LIST_ITEM.test(raw) || HEADING.test(raw) || raw.includes('|');
      const line = raw
        // The "> " a quoted line starts with; not before a number, where ">" is always "more than".
        .replace(/^\s*>+\s+(?!\s*(?:\d|\.\d))/, '')
        .replace(HEADING, '')
        .replace(LIST_ITEM, '')
        // A table's cells are a pause apart.
        .replace(/^\s*\|/, '').replace(/\|\s*$/, '').replace(/\s*\|\s*/g, ', ')
        .trim();
      return ends && line !== '' && !ENDS.test(line) ? `${line}.` : line;
    })
    .filter((l) => l !== '');
  return lines.join(' ')
    .replace(ADDRESS, 'a link')
    .replace(/\[\d{1,3}\]/g, ' ')
    .replace(/~~(?=\S)[^~\n]*?\S~~/g, ' ')
    .replace(PICTOGRAPHS, ' ')
    // An arrow between two numbers is a range; anywhere else, a path ("Design Studio › Size chart"), said as a pause.
    .replace(/(\d)\s*(?:→|-+>|=+>)\s*(?=\d)/g, '$1 to ')
    .replace(/\s*(?:[›»→]|-+>|=+>)\s*/g, ', ')
    .replace(/(?:<=|≤)\s*(?=\d|\.\d)/g, ' at most ')
    .replace(/(?:>=|≥)\s*(?=\d|\.\d)/g, ' at least ')
    .replace(/<\s*(?=\d|\.\d)/g, ' less than ')
    .replace(/>\s*(?=\d|\.\d)/g, ' more than ')
    .replace(/~\s*(?=\d|\.\d)/g, ' about ')
    .replace(/#(?=\d)/g, ' number ')
    // A run of dashes standing alone ("---", "--") is a rule or a pause, never words.
    .replace(/(^|\s)[-–—]{2,}(?=\s|$)/g, '$1 ')
    // What is left of markup. An apostrophe and a hyphen are words' own and stay.
    .replace(/[*_`#|~^<>{}\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    // What a removed mark left behind: "washing [3]." is "washing ." — read as written. Not a decimal's point.
    .replace(/ ([.,;:!?…।])(?!\d)/g, '$1')
    .replace(/^[\s.,;:!?…]+/, '')
    .trim();
}

/* ── pieces a voice says whole ────────────────────────────────────────────────────────────────────────────────── */

/** A word that ends a sentence, or a clause. Plain tests on one word: no lookbehind, which older Safari cannot parse. */
const SENTENCE_END = /[.!?…।]["'”’)]*$/;
const CLAUSE_END = /[,;:]["'”’)]*$/;

/** Pieces joined greedily, a space apart, while they fit in `max`; a piece longer than `max` stays whole. */
function pack(pieces: readonly string[], max: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const p of pieces) {
    if (cur === '') cur = p;
    else if (cur.length + 1 + p.length <= max) cur = `${cur} ${p}`;
    else {
      out.push(cur);
      cur = p;
    }
  }
  if (cur !== '') out.push(cur);
  return out;
}

/** Words grouped into runs, each ending at a word `ends` matches (the last run may end anywhere). */
function runs(words: readonly string[], ends: RegExp): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    cur.push(w);
    if (ends.test(w)) {
      out.push(cur.join(' '));
      cur = [];
    }
  }
  if (cur.length > 0) out.push(cur.join(' '));
  return out;
}

/**
 * The text cut for a browser voice: whole sentences packed up to `max` characters; a longer sentence at its commas;
 * a longer clause between words. Only ever cut at a space, so the pieces joined with single spaces ARE the text
 * with its whitespace collapsed — nothing is lost or added.
 */
export function speechChunks(text: string, max = 180): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat === '') return [];
  const pieces: string[] = [];
  for (const sentence of runs(flat.split(' '), SENTENCE_END)) {
    if (sentence.length <= max) {
      pieces.push(sentence);
      continue;
    }
    const clauses: string[] = [];
    for (const clause of runs(sentence.split(' '), CLAUSE_END)) {
      if (clause.length <= max) clauses.push(clause);
      else clauses.push(...pack(clause.split(' '), max));
    }
    pieces.push(...pack(clauses, max));
  }
  return pack(pieces, max);
}

/** The server voice's first piece: about one sentence, so the voice starts within a few seconds of the answer. */
export const SERVER_FIRST_PIECE = 240;
/**
 * Every later piece. The API takes 1,000 characters at most (apps/api/src/speech/provider.ts SPEECH_MAX_CHARS); a
 * piece is one request, asked for while the piece before it plays.
 */
export const SERVER_PIECE = 900;

/** The text cut for the server's voice: a short first piece, then pieces up to SERVER_PIECE. Joined, they are the text. */
export function serverPieces(text: string, cap: number | null = null): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  // The server says how much one request reads (GET /api/speech/voice): every piece fits one request, so the voice
  // starts after one, and each next piece is asked for while one plays.
  const most = (n: number): number => (cap === null ? n : Math.max(40, Math.min(n, cap)));
  const [first] = speechChunks(flat, most(SERVER_FIRST_PIECE));
  if (first === undefined) return [];
  return [first, ...speechChunks(flat.slice(first.length), most(SERVER_PIECE))];
}

/** The text a sentence at a time (each cut as speechChunks cuts), for a voice that pauses between sentences. */
export function sentenceChunks(text: string, max = 180): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat === '') return [];
  return runs(flat.split(' '), SENTENCE_END).flatMap((sentence) => speechChunks(sentence, max));
}

/* ── what the person is told ──────────────────────────────────────────────────────────────────────────────────── */

/**
 * Said wherever the server's voice is switched on, before anything is heard: whose voice it is, that it is not a
 * person (OpenAI's usage policies ask for exactly that, and it is as true of ElevenLabs' voices), and where the words
 * go.
 */
export const VOICE_BY_OPENAI = 'Voice by OpenAI: an AI-generated voice, not a person. Answers read aloud are sent to OpenAI to be spoken.';

/** Talk says an answer that quotes the visitor's own file on the device only (lib/useTalk.ts): never sent to OpenAI. */
export const OWN_FILE_NOT_SENT = 'An answer that quotes your own file is never sent to OpenAI.';

/**
 * Whose voice it is before the server has said (lib/useServerVoice.ts): the server may use OpenAI's or ElevenLabs',
 * so neither is named until it answers.
 */
export const UNREAD_VOICE_SERVICE = 'the server’s speech service';

/**
 * The same, for whichever voice the server names (GET /api/speech/voice: OpenAI, ElevenLabs, or the fake in tests).
 * OpenAI's words are the ones above, letter for letter.
 */
export function voiceByLine(service: string): string {
  return service === 'OpenAI' ? VOICE_BY_OPENAI
    : `Voice by ${service}: an AI-generated voice, not a person. Answers read aloud are sent to ${service} to be spoken.`;
}
export function ownFileLine(service: string): string {
  return service === 'OpenAI' ? OWN_FILE_NOT_SENT : `An answer that quotes your own file is never sent to ${service}.`;
}

/** Said beside "Read answers aloud" while the browser's own voices read: the most natural of them may run on a server. */
export const BROWSER_VOICE_NOTE = 'Answers are read in your browser’s most natural voice. In Chrome and Edge that voice runs on Google’s or Microsoft’s servers.';

/** Why the server's voice was not used for an answer, from what the API said. */
export type FallbackReason = 'off' | 'limit' | 'other';

export function fallbackReason(status: number | null): FallbackReason {
  if (status === 503) return 'off';
  if (status === 429) return 'limit';
  return 'other';
}

/** The one plain line said when the browser's own voice reads instead of the server's. Never silently. */
export function fallbackLine(reason: FallbackReason): string {
  switch (reason) {
    case 'off': return 'The natural voice is not available right now, so your browser’s own voice is reading this.';
    case 'limit': return 'The natural voice has reached its limit for now, so your browser’s own voice is reading this.';
    case 'other': return 'The natural voice could not be used for this answer, so your browser’s own voice is reading it.';
  }
}
