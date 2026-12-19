/**
 * A MOOD BOARD'S NOTES, AS A PICTURE PROMPT — built here, by rule, from the
 * words people wrote on the board and from nothing else.
 *
 * Pure: no database, no clock, no model. The board's "See the prompt" shows
 * exactly what this returns, and the generate route sends exactly the same
 * text, so what the designer reads is what the image service receives.
 *
 * ── WHAT IT READS ──
 *
 * Per picture on the board: its note (0079), its "what needs to change" note
 * (0149) and its pins' part and change (0081). Those are the only inputs this
 * accepts. A character's parsed name, the film's title, a slugline or a line
 * of dialogue cannot reach the prompt, because there is no parameter for
 * them. A person can still TYPE a name into a note; that is their words,
 * sent as they wrote them.
 *
 * ── ORDER BY IDENTITY ──
 *
 * Pictures by creation time, then id; inside a picture the note, then the
 * change note, then the pins in `orderPins` order (creation time, then id) —
 * the order the pin numbers on screen use. Never the order the rows arrived
 * in: two reads of the same board must give the same prompt.
 *
 * ── A CAP THAT COUNTS ──
 *
 * The whole prompt must fit what the image service takes (and what
 * `image_generations.prompt` holds, 0127). Notes are added whole, oldest
 * first; the first note that does not fit stops the list, and it and every
 * note after it are COUNTED in `omitted`, so the screen can say "M left out".
 * An exact repeat of an earlier note is dropped and counted in `repeated`.
 * Nothing is dropped without a number.
 *
 * ── THE FIXED TEXT INVENTS NOTHING ──
 *
 * The template says what kind of picture this is (a photograph, not a
 * drawing — sir's "graphics won't work for a mood board"), how it is framed,
 * and what must not be in it. It names no colour, cloth, pattern, era,
 * condition or fit: those words may come only from the notes.
 * `board-prompt.test.ts` holds it to the app's attribute vocabulary the same
 * way `edit-prompt.test.ts` holds the edit instruction — which is why the
 * template says "drawing, sketch or render" and never "graphic": `graphic`
 * is a pattern word in that vocabulary.
 */
import { orderPins } from '../moodboards/edit-prompt.js';

/** The four ways one click's pictures are framed; picture i of a click uses FRAMINGS[i]. */
export const FRAMINGS = ['whole', 'detail', 'cloth', 'form'] as const;
export type Framing = (typeof FRAMINGS)[number];

export function isFraming(value: unknown): value is Framing {
  return typeof value === 'string' && (FRAMINGS as readonly string[]).includes(value);
}

/** What a person reads for each framing, beside the picture. */
export const FRAMING_WORDS: Readonly<Record<Framing, string>> = {
  whole: 'whole costume',
  detail: 'close-up of the details',
  cloth: 'the cloths and trims',
  form: 'on a dress form',
};

/** One sentence per framing. Worded around the attribute vocabulary, like the rest of the template. */
const FRAMING_SENTENCE: Readonly<Record<Framing, string>> = {
  whole: 'Show the complete costume laid out on a plain surface, seen from directly overhead, every piece in view.',
  detail: 'Show a close view of the costume\'s construction: seams, edges, closures and trims, in sharp focus.',
  cloth: 'Show the cloths and trims the costume is made from, as folded lengths arranged in a still life.',
  form: 'Show the costume dressed on a headless dress form, seen from the front, against a plain backdrop.',
};

/**
 * The most a prompt may hold, in characters: `image_generations.prompt`
 * holds 8,000 (0127), and OpenAI's image models take more than that. A
 * provider that takes less (Cloudflare's FLUX reads 2,048) passes its own.
 */
export const BOARD_PROMPT_MAX = 8_000;

export interface BoardPin {
  id: string;
  /** ISO time; with `id`, the pin's place in the order. */
  createdAt: string;
  label: string;
  comment: string;
}

export interface BoardPicture {
  id: string;
  createdAt: string;
  note: string | null;
  changeNote: string | null;
  pins: readonly BoardPin[];
}

/** One line of the prompt, and where its words came from — by identity, so the screen can point at it. */
export interface BoardPromptLine {
  pictureId: string;
  source: 'note' | 'change' | 'pin';
  /** The picture's id for a note or change note; the pin's id for a pin. */
  sourceId: string;
  text: string;
}

export interface BoardPrompt {
  prompt: string;
  framing: Framing;
  /** The lines sent, in the order sent. */
  lines: BoardPromptLine[];
  /** Notes that did not fit and were not sent. */
  omitted: number;
  /** Notes left out because an earlier note said exactly the same. */
  repeated: number;
}

/** The board has no words on it to draw from. */
export class NothingToDraw extends Error {
  constructor() {
    super('nothing_to_draw: write a note or a pin on a picture on this board first — the prompt is built only from what people wrote');
    this.name = 'NothingToDraw';
  }
}

/** The board's first note alone is longer than the prompt can hold. */
export class NotesTooLong extends Error {
  constructor(readonly limit: number) {
    super(`notes_too_long: the first note on this board does not fit in a ${limit}-character prompt`);
    this.name = 'NotesTooLong';
  }
}

/**
 * One line of what a person wrote: control characters and line breaks become
 * spaces (a note's own line break must not start a new list item), runs of
 * spaces become one, and the ends are trimmed. The words themselves — any
 * language, any script — pass through as written.
 */
export function cleanNote(raw: string | null): string {
  if (raw === null) return '';
  // eslint-disable-next-line no-control-regex -- removing control characters is the point
  return raw.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const OPENING = 'A real photograph for a costume designer\'s mood board, not an illustration, drawing, sketch or render.';
const NOTES_HEAD = 'What the costume designer wrote on the board, oldest first (some notes may be in Hindi, or in Hinglish: Hindi written in Latin letters):';
const CLOSING = 'Show only what these notes describe, and add no other characteristic. '
  + 'Even studio lighting, soft shadows, true colour, sharp focus. '
  + 'The frame contains no person, no face, no hands, no text, no letters, no numbers, no logos and no watermark.';

function assemble(framing: Framing, lines: readonly string[]): string {
  return [OPENING, FRAMING_SENTENCE[framing], NOTES_HEAD, ...lines.map((l) => `- ${l}`), CLOSING].join('\n');
}

const byCreated = <T extends { createdAt: string; id: string }>(a: T, b: T): number =>
  (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Every line the board's notes give, in identity order, before the cap and before repeats are removed. */
export function noteLines(pictures: readonly BoardPicture[]): BoardPromptLine[] {
  const out: BoardPromptLine[] = [];
  for (const picture of [...pictures].sort(byCreated)) {
    const note = cleanNote(picture.note);
    if (note !== '') out.push({ pictureId: picture.id, source: 'note', sourceId: picture.id, text: note });
    const change = cleanNote(picture.changeNote);
    if (change !== '') out.push({ pictureId: picture.id, source: 'change', sourceId: picture.id, text: change });
    for (const pin of orderPins(picture.pins)) {
      const label = cleanNote(pin.label);
      const comment = cleanNote(pin.comment);
      if (comment === '') continue; // a pin with no change says where, not what (0081 requires one anyway)
      out.push({ pictureId: picture.id, source: 'pin', sourceId: pin.id, text: label === '' ? comment : `${label}: ${comment}` });
    }
  }
  return out;
}

/**
 * The prompt for one picture of a click: `framing` is a framing's name, or
 * the picture's index in the click (0 → whole, 1 → detail, …).
 *
 * Throws NothingToDraw when nobody has written anything, and NotesTooLong
 * when even the first note cannot fit.
 */
export function buildBoardPrompt(
  pictures: readonly BoardPicture[],
  framing: Framing | number,
  options: { maxChars?: number } = {},
): BoardPrompt {
  const chosen: Framing = typeof framing === 'number' ? FRAMINGS[((framing % FRAMINGS.length) + FRAMINGS.length) % FRAMINGS.length] ?? 'whole' : framing;
  const limit = options.maxChars ?? BOARD_PROMPT_MAX;
  const all = noteLines(pictures);
  if (all.length === 0) throw new NothingToDraw();

  const seen = new Set<string>();
  const unique: BoardPromptLine[] = [];
  let repeated = 0;
  for (const line of all) {
    const key = line.text.toLocaleLowerCase('en');
    if (seen.has(key)) { repeated += 1; continue; }
    seen.add(key);
    unique.push(line);
  }

  // Whole lines, oldest first, until the next does not fit; that one and all after it are counted.
  let length = assemble(chosen, []).length;
  const used: BoardPromptLine[] = [];
  for (const line of unique) {
    const add = line.text.length + 3; // "\n- "
    if (length + add > limit) break;
    used.push(line);
    length += add;
  }
  if (used.length === 0) throw new NotesTooLong(limit);

  const prompt = assemble(chosen, used.map((l) => l.text));
  return { prompt, framing: chosen, lines: used, omitted: unique.length - used.length, repeated };
}
