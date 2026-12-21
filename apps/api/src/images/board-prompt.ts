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
 * ── POINTS A PERSON MAY CHANGE (sir, 20 December) ──
 *
 * Each line is a POINT: sir's "the AI gives its suggestion — say it has 3
 * points — and the user changes one of them, then the image is generated".
 * The suggestion is the note as written, built here by rule; a person may
 * send their own words for any point, by the point's identity
 * (`source:sourceId`, never its place in the list and never its words), and
 * the prompt is built from the points through the SAME template — so the
 * fixed text around them (a photograph, no person, no text) cannot be edited
 * away. Which points were changed comes back in `changed`, for the record.
 *
 * The points are the same for every framing of a click: the cap is measured
 * against the longest framing sentence, so the points a person read are the
 * points every picture of the click is drawn from.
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

/** One line of the prompt — one POINT — and where its words came from, by identity, so the screen can point at it. */
export interface BoardPromptLine {
  pictureId: string;
  source: 'note' | 'change' | 'pin';
  /** The picture's id for a note or change note; the pin's id for a pin. */
  sourceId: string;
  /** The point's identity, `source:sourceId` (`pointKey`): what a changed point is sent and recorded under. */
  key: string;
  /** The words sent: the suggestion, or a person's own words for this point. */
  text: string;
  /** The suggestion: what the board's notes say, built here by rule. */
  suggested: string;
  /** A person sent words for this point that differ from the suggestion. */
  changed: boolean;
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
  /** The points a person changed, in the order sent: a subset of `lines`. */
  changed: BoardPromptLine[];
}

/** A point's identity: where its words came from — never its place in the list, and never its words (the repo's identity rule). */
export const pointKey = (line: { source: BoardPromptLine['source']; sourceId: string }): string => `${line.source}:${line.sourceId}`;

/** The most characters one point may hold, after cleaning. A note longer than this is still sent as the suggestion. */
export const POINT_MAX = 500;
/** The most changed points one request may carry. */
export const POINT_EDITS_MAX = 200;

/** A person's words for one point, by the point's key. */
export interface PointEdit { key: string; text: string }

export type PointsRefusal =
  | 'points_malformed' | 'too_many_points' | 'point_repeated' | 'point_empty' | 'point_too_long'
  | 'point_not_on_board' | 'point_left_out' | 'points_too_long';

/** Changed points that cannot be sent, and the sentence that says why. `key` names the point, when it is one point. */
export class PointsRefused extends Error {
  constructor(readonly code: PointsRefusal, message: string, readonly key: string | null = null) {
    super(message);
    this.name = 'PointsRefused';
  }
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

/**
 * The fixed words around the points, for one framing: everything before the first point and everything after the
 * last. The screen shows these as they are, so what a person reads is what is sent; they are never editable.
 */
export function promptFrame(framing: Framing): { before: string; after: string } {
  return { before: [OPENING, FRAMING_SENTENCE[framing], NOTES_HEAD].join('\n'), after: CLOSING };
}

function assemble(framing: Framing, lines: readonly string[]): string {
  const { before, after } = promptFrame(framing);
  return [before, ...lines.map((l) => `- ${l}`), after].join('\n');
}

/** The fixed text of the longest framing: the cap is measured against it, so every framing of a click sends the same points. */
const LONGEST_FRAME = Math.max(...FRAMINGS.map((f) => assemble(f, []).length));

const byCreated = <T extends { createdAt: string; id: string }>(a: T, b: T): number =>
  (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Every line the board's notes give, in identity order, before the cap and before repeats are removed. */
export function noteLines(pictures: readonly BoardPicture[]): BoardPromptLine[] {
  const out: BoardPromptLine[] = [];
  for (const picture of [...pictures].sort(byCreated)) {
    const line = (source: BoardPromptLine['source'], sourceId: string, text: string): BoardPromptLine => ({
      pictureId: picture.id, source, sourceId, key: pointKey({ source, sourceId }), text, suggested: text, changed: false,
    });
    const note = cleanNote(picture.note);
    if (note !== '') out.push(line('note', picture.id, note));
    const change = cleanNote(picture.changeNote);
    if (change !== '') out.push(line('change', picture.id, change));
    for (const pin of orderPins(picture.pins)) {
      const label = cleanNote(pin.label);
      const comment = cleanNote(pin.comment);
      if (comment === '') continue; // a pin with no change says where, not what (0081 requires one anyway)
      out.push(line('pin', pin.id, label === '' ? comment : `${label}: ${comment}`));
    }
  }
  return out;
}

/**
 * The changed points a request carries, read and checked before anything is read from the database: a list of
 * `{key, text}`, at most POINT_EDITS_MAX, each key once, each text cleaned as a note is (`cleanNote`) and then
 * neither empty nor longer than POINT_MAX. Absent is no change. Throws PointsRefused with a sentence a person can act on.
 */
export function readPointEdits(raw: unknown): PointEdit[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new PointsRefused('points_malformed', 'points must be a list of { key, text }.');
  if (raw.length > POINT_EDITS_MAX) {
    throw new PointsRefused('too_many_points', `At most ${POINT_EDITS_MAX} points can be changed at once; this asked to change ${raw.length}.`);
  }
  const out: PointEdit[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const entry = typeof item === 'object' && item !== null && !Array.isArray(item) ? item as Record<string, unknown> : null;
    const key = entry?.['key'];
    const text = entry?.['text'];
    if (typeof key !== 'string' || key === '' || typeof text !== 'string') {
      throw new PointsRefused('points_malformed', 'points must be a list of { key, text }.');
    }
    if (seen.has(key)) throw new PointsRefused('point_repeated', 'The same point was sent twice. Send each changed point once.', key);
    seen.add(key);
    const cleaned = cleanNote(text);
    if (cleaned === '') {
      throw new PointsRefused('point_empty', 'A point is empty. Write what you want in it, or put back the suggested words.', key);
    }
    if (cleaned.length > POINT_MAX) {
      throw new PointsRefused('point_too_long', `A point can hold at most ${POINT_MAX} characters; this one has ${cleaned.length}. Shorten it.`, key);
    }
    out.push({ key, text: cleaned });
  }
  return out;
}

/**
 * The prompt for one picture of a click: `framing` is a framing's name, or
 * the picture's index in the click (0 → whole, 1 → detail, …). `edits` are a
 * person's words for some of the points, already read by `readPointEdits`.
 *
 * Throws NothingToDraw when nobody has written anything, NotesTooLong when
 * even the first note cannot fit, and PointsRefused when a changed point is
 * not one of the points sent, or the changed points no longer fit.
 */
export function buildBoardPrompt(
  pictures: readonly BoardPicture[],
  framing: Framing | number,
  options: { maxChars?: number; edits?: readonly PointEdit[] } = {},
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

  // Whole lines, oldest first, until the next does not fit; that one and all after it are counted. Measured against
  // the longest framing, so the points are the same for every picture of a click.
  let length = LONGEST_FRAME;
  const used: BoardPromptLine[] = [];
  for (const line of unique) {
    const add = line.text.length + 3; // "\n- "
    if (length + add > limit) break;
    used.push(line);
    length += add;
  }
  if (used.length === 0) throw new NotesTooLong(limit);

  // A person's words for some points. The points stay the points the notes gave — a changed point never pushes
  // another out, and a shortened one never lets a left-out note in — so the list a person read is the list sent.
  const edits = options.edits ?? [];
  let points = used;
  if (edits.length > 0) {
    const sent = new Set(used.map((l) => l.key));
    const onBoard = new Set(unique.map((l) => l.key));
    const byKey = new Map<string, string>();
    for (const edit of edits) {
      if (!sent.has(edit.key)) {
        if (onBoard.has(edit.key)) {
          throw new PointsRefused('point_left_out', 'That point is one of the notes left out because the notes are too long to send, so it cannot be changed. Shorten an earlier note on the board.', edit.key);
        }
        throw new PointsRefused('point_not_on_board', 'The notes on this board changed since the points were read. Open the points again to see them as they are now.', edit.key);
      }
      byKey.set(edit.key, edit.text);
    }
    points = used.map((l) => {
      const text = byKey.get(l.key);
      return text === undefined || text === l.suggested ? l : { ...l, text, changed: true };
    });
    const total = LONGEST_FRAME + points.reduce((n, l) => n + l.text.length + 3, 0);
    if (total > limit) {
      throw new PointsRefused('points_too_long',
        `Your points come to ${(total - limit).toLocaleString('en-IN')} characters more than the ${limit.toLocaleString('en-IN')} the image service reads. Shorten a point.`);
    }
  }

  const prompt = assemble(chosen, points.map((l) => l.text));
  return { prompt, framing: chosen, lines: points, omitted: unique.length - used.length, repeated, changed: points.filter((l) => l.changed) };
}
