/**
 * WHAT A SPOKEN SENTENCE ASKS THE CORNER TO DO — the client's point of 22 December (a voice you talk to like a person,
 * which does things on spoken command, and follows them "very, very properly") and his assistant v2's tab 08, "Human
 * assistant": "She understands: say that again · slower · faster · stop · put it in a PDF · read the summary · what
 * did I ask · take me to … · talk to your team · book a demo · switch to chat".
 *
 * CODE FIRST, AND ONLY CODE. Words matched against words, no model, the same answer every time. The voice loop
 * (lib/useTalk.ts) asks this first; anything that is not a command is asked of the library as a question, exactly as
 * it was said. Every phrasing lives in one table, lib/assistant-phrases.ts: English, Hinglish in Latin letters and
 * Hindi in Devanagari.
 *
 * WHAT WAS HEARD IS TIDIED FIRST, the same way the table is written: lower case, punctuation gone, Devanagari's nukta
 * dropped and its chandrabindu read as an anusvara, Hinglish put into one spelling ("fir" → "phir"), "p d f" → "pdf",
 * a word said twice in a row said once ("stop stop"), and "please", "zara", "okay" and her own name taken off either
 * end. Then:
 *
 *   1. The whole sentence is one of a command's phrases: that command.
 *   2. It is one, but for ONE word misheard by a letter ("say that agan", "summery"): that command. Only for words of
 *      five letters or more (four in a phrase of three words or more), so "shop" is never "stop".
 *   3. A verb and a place ("take me to budget", "video analysis kholo"): the place, matched by NAME against the
 *      menus the person can see — never by position, never an address made up. One place: open it. Two or more
 *      equally good, at different addresses: "Did you mean A or B?", and the next sentence may be just the name.
 *      None, after a verb that can only mean "go" ("take me to the moon"): she says she could not find it, and opens
 *      nothing. After "show me", none is a question ("show me silk sarees").
 *   4. Anything else is a question.
 *
 * A command is the WHOLE sentence, never a word inside one: "what is the PDF size limit" and "stop stitching at the
 * hem" are questions. unit/assistant-commands.test.ts and unit/assistant-command-table.test.ts hold it.
 *
 * No React and no browser here.
 */
import {
  AROUND, FILLER, HELLOS, LEADS_STRONG, LEADS_WEAK, NAME_SOUNDS, NO, PHRASES, POLITE, SPELLINGS, TAILS_STRONG, TAILS_WEAK, YES,
  type PhraseCommand,
} from './assistant-phrases';

/** A place the corner can open: a menu item the person can see, or one of the assistant's own menus. */
export interface Place {
  name: string;
  href: string;
  /** The menu it sits under ("Shop", "Designer House"): said when two places share a name, so they can be told apart. */
  where?: string;
}

export type VoiceCommand =
  | { kind: 'open'; place: Place }
  /** More than one place matched as well as the best: said back, so the person says which. */
  | { kind: 'choose'; places: Place[] }
  /** "Take me to …" a place that is in no menu: she says so, and opens nothing. */
  | { kind: 'noPlace'; said: string }
  | { kind: PhraseCommand }
  | { kind: 'hello' }
  | { kind: 'ask'; question: string };

/** The commands that are one fixed sentence: everything but open, choose, noPlace and ask. */
export type SimpleCommand = PhraseCommand | 'hello';

/* ── tidying what was heard ───────────────────────────────────────────────────────────────────────────────────── */

/**
 * The text as the table is written: lower case, NFC, the nukta gone (ज़ → ज), the chandrabindu as an anusvara (हाँ →
 * हां), curly apostrophes straight.
 */
function fold(text: string): string {
  return text.toLowerCase().normalize('NFC').replace(/\u093C/g, '').replace(/\u0901/g, '\u0902').replace(/[’`]/g, "'");
}

/** A sentence's words: punctuation gone, Devanagari's vowel signs kept with their letters. */
function wordsOf(text: string): string[] {
  return fold(text).replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ')
    .split(/\s+/).map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w !== '');
}

/** Letters said one by one, as a speech service writes "PDF": "p d f" and "पी डी एफ". */
const SPELLED_OUT: readonly [readonly string[], string][] = [[['p', 'd', 'f'], 'pdf'], [['पी', 'डी', 'एफ'], 'पीडीएफ']];

/** The words in the table's spelling, a word said twice in a row said once. */
function tidy(words: readonly string[]): string[] {
  const spelt = words.flatMap((w) => (SPELLINGS[w] ?? w).split(' '));
  const joined: string[] = [];
  for (let i = 0; i < spelt.length; i += 1) {
    const run = SPELLED_OUT.find(([letters]) => letters.every((l, k) => spelt[i + k] === l));
    if (run !== undefined) { joined.push(run[1]); i += run[0].length - 1; } else joined.push(spelt[i] ?? '');
  }
  return joined.filter((w, i) => w !== '' && w !== joined[i - 1]);
}

/** A phrase of the table, or a sentence heard, as the words that are compared. */
const heard = (text: string): string[] => tidy(wordsOf(text));

const POLITE_SET: ReadonlySet<string> = new Set(POLITE.flatMap(heard));
const AROUND_SET: ReadonlySet<string> = new Set(AROUND.flatMap(heard));
const FILLER_SET: ReadonlySet<string> = new Set(FILLER.flatMap(heard));
const HELLO_SET: ReadonlySet<string> = new Set(HELLOS.map((h) => heard(h).join(' ')));
const YES_SET: ReadonlySet<string> = new Set(YES.map((h) => heard(h).join(' ')));
const NO_SET: ReadonlySet<string> = new Set(NO.map((h) => heard(h).join(' ')));
const NAME_WORDS: readonly string[] = NAME_SOUNDS.flatMap(heard);

/** Each command's phrases, as sentences and as words, in the table's order: the first that holds a sentence wins. */
const ORDER: readonly PhraseCommand[] = ['stop', 'chat', 'repeat', 'slower', 'faster', 'report', 'summary', 'history', 'team', 'demo', 'help', 'thanks', 'confused'];
const FIXED: readonly { kind: PhraseCommand; sentences: ReadonlySet<string>; phrases: readonly string[][] }[] = ORDER.map((kind) => {
  const phrases = PHRASES[kind].map(heard).filter((p) => p.length > 0);
  return { kind, sentences: new Set(phrases.map((p) => p.join(' '))), phrases };
});

const runsOf = (runs: readonly string[]): string[][] => runs.map(heard).filter((r) => r.length > 0);
/** Longest first, so "take me to" wins over "take me". */
const LEADS: readonly { run: string[]; strong: boolean }[] = [
  ...runsOf(LEADS_STRONG).map((run) => ({ run, strong: true })), ...runsOf(LEADS_WEAK).map((run) => ({ run, strong: false })),
].sort((a, b) => b.run.length - a.run.length);
const TAILS: readonly { run: string[]; strong: boolean }[] = [
  ...runsOf(TAILS_STRONG).map((run) => ({ run, strong: true })), ...runsOf(TAILS_WEAK).map((run) => ({ run, strong: false })),
].sort((a, b) => b.run.length - a.run.length);

/** `words` without the words of `set` at either end. */
function trimmed(words: readonly string[], set: ReadonlySet<string>): string[] {
  let a = 0;
  let b = words.length;
  while (a < b && set.has(words[a] ?? '')) a += 1;
  while (b > a && set.has(words[b - 1] ?? '')) b -= 1;
  return words.slice(a, b);
}

/** The words taken off either end: `base`, and her name as her settings give it and as people say it. */
function stripSet(base: ReadonlySet<string>, name: string | undefined): ReadonlySet<string> {
  return new Set([...base, ...NAME_WORDS, ...(name === undefined ? [] : heard(name))]);
}

const startsWith = (words: readonly string[], run: readonly string[]): boolean => run.every((w, i) => words[i] === w);
const endsWith = (words: readonly string[], run: readonly string[]): boolean => {
  const at = words.length - run.length;
  return at >= 0 && run.every((w, i) => words[at + i] === w);
};

/* ── one word misheard ────────────────────────────────────────────────────────────────────────────────────────── */

/** Whether two words differ by one letter at most: one changed, added or taken away. */
export function withinOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * The command whose phrase this is but for one word misheard by a letter. The phrase's word must be five letters or
 * more (four in a phrase of three words or more): a short word one letter off is another word ("shop", "stop").
 */
function nearly(words: readonly string[]): PhraseCommand | null {
  if (words.length === 0) return null;
  for (const { kind, phrases } of FIXED) {
    for (const p of phrases) {
      if (p.length !== words.length) continue;
      let misheard = 0;
      for (let i = 0; i < p.length && misheard <= 1; i += 1) {
        const want = p[i] ?? '';
        const got = words[i] ?? '';
        if (want === got) continue;
        const long = want.length >= 5 || (want.length >= 4 && p.length >= 3);
        misheard += long && withinOne(want, got) ? 1 : 2;
      }
      if (misheard === 1) return kind;
    }
  }
  return null;
}

/* ── places ───────────────────────────────────────────────────────────────────────────────────────────────────── */

/** A place's words for matching: fillers gone, "&" and "and" gone, each word without a plural s. */
function placeWords(words: readonly string[]): string[] {
  return words.filter((w) => !FILLER_SET.has(w) && w !== 'and' && w !== 'n' && w !== 'aur')
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/** Two words the same, or one the start of the other at four letters or more ("budget" and "budgeting"). */
const sameWord = (a: string, b: string): boolean => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * How well what was said names a place, 0 for not at all:
 *   100  the same words run together ("mood boards" and "Moodboards", "video analysis" and "Video Analysis")
 *    90  every word said is one of the place's, and every one of the place's was said ("budget" and "Budgeting")
 *    60  every word said is one of the place's; the place has more ("mood board" and "Pinterest mood board")
 *    50  every one of the place's words was said, with one word more ("open the video analysis tool for me")
 */
export function placeScore(said: readonly string[], place: Place): number {
  const s = placeWords(said);
  const p = placeWords(heard(place.name));
  if (s.length === 0 || p.length === 0) return 0;
  if (s.join('') === p.join('')) return 100;
  const saidAll = s.every((w) => p.some((x) => sameWord(w, x)));
  const placeAll = p.every((x) => s.some((w) => sameWord(w, x)));
  if (saidAll && placeAll) return 90;
  if (saidAll) return 60;
  if (placeAll && s.length - p.length <= 1) return 50;
  return 0;
}

/** The place `said` names: the best score, or the places tied for it when they go to different addresses. */
export function placeFor(said: readonly string[], places: readonly Place[]): VoiceCommand | null {
  let best = 0;
  let found: Place[] = [];
  for (const place of places) {
    const score = placeScore(said, place);
    if (score === 0 || score < best) continue;
    if (score > best) { best = score; found = []; }
    found.push(place);
  }
  if (found.length === 0) return null;
  // The same address under two names (the side menu and the Menu bar both list Mood board) is one place.
  const byHref = new Map<string, Place>();
  for (const p of found) if (!byHref.has(p.href)) byHref.set(p.href, p);
  const distinct = [...byHref.values()];
  const [only] = distinct;
  if (distinct.length === 1 && only !== undefined) return { kind: 'open', place: only };
  return { kind: 'choose', places: distinct.slice(0, 4) };
}

/** A place name said after "Did you mean …?": matched against the choices, by name and by the menu each sits under. */
function chosen(words: readonly string[], choices: readonly Place[]): Place | null {
  const named = choices.map((c) => ({ name: c.where === undefined ? c.name : `${c.name} ${c.where}`, href: c.href }));
  const found = placeFor(words, named);
  if (found?.kind !== 'open') return null;
  return choices.find((c) => c.href === found.place.href) ?? null;
}

/** A verb of going, a place, and what was found: a place, a choice, "not found", or nothing (not a request to go). */
function wayTo(words: readonly string[], places: readonly Place[]): VoiceCommand | null {
  const asked = trimmed(words, AROUND_SET);
  const lead = LEADS.find((l) => startsWith(asked, l.run) && asked.length > l.run.length);
  const tail = TAILS.find((t) => endsWith(words, t.run) && words.length > t.run.length);
  const tries: [string[], boolean][] = [];
  if (lead !== undefined) tries.push([trimmed(asked.slice(lead.run.length), AROUND_SET), lead.strong]);
  if (tail !== undefined) tries.push([trimmed(words.slice(0, words.length - tail.run.length), AROUND_SET), tail.strong]);
  // "Contact us" said whole is that place: its "us" is also a word taken off either end, which leaves "My Contacts".
  const whole = tries.length === 0 ? [] : places.filter((p) => {
    const name = heard(p.name);
    return name.length > 1 && name.some((w) => AROUND_SET.has(w)) && words.some((_, i) => startsWith(words.slice(i), name));
  });
  const [said] = whole;
  if (said !== undefined && whole.every((p) => p.href === said.href)) return { kind: 'open', place: said };
  for (const [rest] of tries) {
    const found = placeFor(rest, places);
    if (found !== null) return found;
  }
  for (const [rest, strong] of tries) {
    // "Take me to the moon": a request to go, to a place no menu has. Longer than two words, it is a question with
    // a verb in front ("go to the market and buy khadi").
    const name = placeWords(rest);
    if (strong && name.length >= 1 && name.length <= 2) return { kind: 'noPlace', said: rest.join(' ') };
  }
  return null;
}

/* ── what was said ────────────────────────────────────────────────────────────────────────────────────────────── */

export interface CommandOptions {
  /** Her name in her settings: taken off either end like "please" ("Meera, stop"). */
  name?: string;
  /** The places she has just asked the person to choose between: the next sentence may be just a name. */
  choosing?: readonly Place[];
}

/** What `said` asks for. `places` are the menus the person can see now, and the assistant's own. */
export function commandOf(said: string, places: readonly Place[], options: CommandOptions = {}): VoiceCommand {
  const question = said.trim();
  const all = heard(question);
  const polite = stripSet(POLITE_SET, options.name);
  if (all.length > 0 && all.length <= 3 && all.every((w) => HELLO_SET.has(w) || polite.has(w)) && all.some((w) => HELLO_SET.has(w))) {
    return { kind: 'hello' };
  }
  if (all.length === 2 && HELLO_SET.has(all.join(' '))) return { kind: 'hello' };
  const words = trimmed(all, polite);
  const whole = words.join(' ');
  if (whole === '') return { kind: 'ask', question };
  const around = trimmed(words, stripSet(AROUND_SET, options.name));

  // "Did you mean A or B?" — "B", "the Shop one", "open B".
  if (options.choosing !== undefined && options.choosing.length > 0) {
    const lead = LEADS.find((l) => startsWith(around, l.run) && around.length > l.run.length);
    const tail = TAILS.find((t) => endsWith(around, t.run) && around.length > t.run.length);
    const bare = lead !== undefined ? around.slice(lead.run.length) : tail !== undefined ? around.slice(0, around.length - tail.run.length) : around;
    const pick = chosen(trimmed(bare, AROUND_SET), options.choosing);
    if (pick !== null) return { kind: 'open', place: pick };
  }

  // A request's own words around a command ("can you speak slower", "I want to talk to someone", "… for me").
  for (const { kind, sentences } of FIXED) {
    if (sentences.has(whole) || (kind !== 'help' && around.length > 0 && sentences.has(around.join(' ')))) return { kind };
  }
  const near = nearly(words) ?? nearly(around);
  if (near !== null) return { kind: near };

  return wayTo(words, places) ?? { kind: 'ask', question };
}

/** The answer to "Shall I …? Say yes or no.": yes, no, or neither (something else was said, and is taken as said). */
export function answerOf(said: string): 'yes' | 'no' | null {
  const all = heard(said);
  const whole = all.join(' ');
  const words = trimmed(all, stripSet(POLITE_SET, undefined)).join(' ');
  if (YES_SET.has(whole) || (words !== '' && YES_SET.has(words))) return 'yes';
  if (NO_SET.has(whole) || (words !== '' && NO_SET.has(words))) return 'no';
  return null;
}

/* ── what the corner says back ────────────────────────────────────────────────────────────────────────────────── */

/** "Did you mean A or B?" — each by its name, and by the menu it sits under where two share a name. */
export function chooseLine(places: readonly Place[]): string {
  const names = places.map((p) => {
    const twin = places.some((q) => q !== p && q.name.toLowerCase() === p.name.toLowerCase());
    return twin && p.where !== undefined ? `${p.name} under ${p.where}` : p.name;
  });
  const list = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1] ?? ''}`;
  return `Did you mean ${list}?`;
}

/** "Take me to the moon": not found, and nothing opened. */
export function noPlaceLine(said: string): string {
  return `I could not find “${said}” in this website’s menus, so I have not opened anything. Say the menu’s name as it is on the screen.`;
}

/** "What can I do here": the page's opening line, then its quick questions. */
export function helpLine(opening: string, quick: readonly string[]): string {
  const first = opening.trim() === '' ? 'Ask me anything about costumes, sizes or scenes.' : opening.trim();
  const ends = /[.!?…।]$/.test(first) ? first : `${first}.`;
  if (quick.length === 0) return `${ends} You can also say open, and a menu's name, to go there.`;
  const asks = quick.map((q) => q.trim()).filter((q) => q !== '');
  return `${ends} You could ask: ${asks.join(' ')} Or say open, and a menu's name, to go there.`;
}
