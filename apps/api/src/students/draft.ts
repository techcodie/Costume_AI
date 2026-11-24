/**
 * AN ASSIGNMENT'S DRAFT, AND ITS SCENES — the students section as preview36
 * draws it (23–24 November 2026), on 0139.
 *
 * preview36's assignment screen has the student type a script as screenplay
 * lines — each line a Scene heading, Action, Character, Parenthetical,
 * Dialogue or Transition — and then "Parse the scenes". Here that parse is the
 * product's own deterministic screenplay parser, never a model: the scene
 * boundaries, any scene number the draft prints, and who SPEAKS in each scene
 * come from `parseScreenplay`, exactly as they do for an uploaded script.
 * Nobody here decides who is merely present (parser-design.md §7: parked).
 *
 * ── HOW THE TYPED LINES REACH THE PARSER ──
 *
 * As Fountain, the plain-text screenplay format the parser reads, with each
 * line FORCED by its own Fountain mark — `.` before a heading, `@` before a
 * character, `>` before a transition — so the line style the student chose is
 * the one the parser reads, and a heading typed in lower case or a name with a
 * full stop in it is never re-guessed. Fountain has no forced action mark the
 * parser honours, so an action line that itself begins like a heading
 * (`INT. …`) is read as one; that is the format's rule, not a guess here.
 *
 * ── A SCENE'S IDENTITY ──
 *
 * `s:<slugFingerprint>:<slugOccurrence>`: which heading, and which time that
 * heading occurs. Rewriting a scene's action or dialogue and parsing again
 * keeps the key, so the costume plan stays with its scene (0139).
 */
import { PARSER_VERSION, ParseError, parseScreenplay } from '@costume/screenplay-parser';

export const LINE_TYPES = ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition'] as const;
export type LineType = (typeof LINE_TYPES)[number];
export interface DraftLine { type: LineType; text: string }

/** One parsed scene, as stored in `assignment_drafts.scenes`. */
export interface DraftScene {
  /** `s:<slugFingerprint>:<slugOccurrence>` — survives a rewrite of the scene's body. */
  key: string;
  /** The scene number the draft printed (`#12#` in Fountain), or null: never a position. */
  number: string | null;
  heading: string;
  /** The scene's body as the parser read it. */
  text: string;
  /** Who speaks in the scene, by the parser's speaking roster, in order of first line. */
  characters: string[];
  /** The scene's lines after its heading, each styled as the parser classified it — the scene drawn as a page. */
  lines?: DraftLine[];
}

export const MAX_LINES = 3000;
export const MAX_LINE_TEXT = 2000;
export const SCENE_KEY = /^s:[0-9a-f]{32}:[0-9]{1,4}$/;

/** The draft's lines, checked: an array of {type, text}, a known type, text up to 2000 characters. */
export function readLines(raw: unknown): { ok: true; lines: DraftLine[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'lines must be an array of {type, text}' };
  if (raw.length > MAX_LINES) return { ok: false, error: `a draft holds up to ${MAX_LINES} lines` };
  const lines: DraftLine[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return { ok: false, error: 'each line is {type, text}' };
    const { type, text } = item as Record<string, unknown>;
    if (typeof type !== 'string' || !(LINE_TYPES as readonly string[]).includes(type)) {
      return { ok: false, error: `a line's type is one of ${LINE_TYPES.join(', ')}` };
    }
    if (typeof text !== 'string') return { ok: false, error: "a line's text must be text" };
    if (text.length > MAX_LINE_TEXT) return { ok: false, error: `a line holds up to ${MAX_LINE_TEXT} characters` };
    lines.push({ type: type as LineType, text });
  }
  return { ok: true, lines };
}

/**
 * The typed lines as Fountain. Elements are separated by a blank line, except
 * inside a dialogue run (a character, then its parentheticals and dialogue),
 * which Fountain writes on consecutive lines.
 */
export function linesToFountain(lines: readonly DraftLine[]): string {
  const out: string[] = [];
  let previous: LineType | null = null;
  for (const line of lines) {
    const text = line.text.replace(/\s+/g, ' ').trim();
    if (text === '') continue;
    const inRun = (line.type === 'dialogue' || line.type === 'parenthetical')
      && (previous === 'character' || previous === 'parenthetical' || previous === 'dialogue');
    if (!inRun && out.length > 0) out.push('');
    if (line.type === 'scene') out.push(`.${text.toUpperCase()}`);
    else if (line.type === 'character') out.push(`@${text.toUpperCase()}`);
    else if (line.type === 'parenthetical') out.push(text.startsWith('(') ? text : `(${text})`);
    else if (line.type === 'transition') out.push(`>${text.toUpperCase()}`);
    else out.push(text);
    previous = line.type;
  }
  return out.join('\n');
}

/** The parser's element types, as the editor's line styles. Page furniture and a title page are not script lines. */
const LINE_OF: Readonly<Record<string, LineType | null>> = {
  slugline: 'scene', action: 'action', character: 'character', dialogue: 'dialogue', parenthetical: 'parenthetical',
  transition: 'transition', super: 'action', shot: 'action', unknown: 'action', page_furniture: null, title_page: null,
};

/**
 * An uploaded script (plain text or Fountain) as the editor's lines: each
 * line's style is the PARSER'S classification of it, never a second rule in
 * the browser. `empty` when the file holds no text.
 */
export async function importLines(text: string): Promise<{ ok: true; lines: DraftLine[] } | { ok: false; empty: true }> {
  if (text.trim() === '') return { ok: false, empty: true };
  try {
    const result = await parseScreenplay(text, { format: 'fountain' });
    const lines: DraftLine[] = [];
    for (const line of result.lines) {
      const type = LINE_OF[line.type] ?? null;
      const t = line.text.replace(/\s+/g, ' ').trim();
      if (type === null || t === '') continue;
      lines.push({ type, text: t.slice(0, MAX_LINE_TEXT) });
      if (lines.length === MAX_LINES) break;
    }
    return lines.length === 0 ? { ok: false, empty: true } : { ok: true, lines };
  } catch (error) {
    if (error instanceof ParseError && error.code === 'EMPTY_DOCUMENT') return { ok: false, empty: true };
    throw error;
  }
}

/**
 * Parse the draft with the screenplay parser. `empty` when the draft has no
 * text at all; a draft with text but no scene heading parses to no scenes,
 * which the screen says in words.
 */
export async function parseDraft(lines: readonly DraftLine[]): Promise<{ ok: true; scenes: DraftScene[]; parserVersion: string } | { ok: false; empty: true }> {
  const source = linesToFountain(lines);
  if (source.trim() === '') return { ok: false, empty: true };
  try {
    const result = await parseScreenplay(source, { format: 'fountain' });
    const scenes = result.scenes.map((s): DraftScene => {
      const speaking: string[] = [];
      for (const c of s.characters) {
        if (c.speaking && !speaking.includes(c.normalized)) speaking.push(c.normalized);
      }
      const lines: DraftLine[] = [];
      for (const l of result.lines.slice(s.lineStart, s.lineEnd + 1)) {
        const type = l.type === 'slugline' ? null : LINE_OF[l.type] ?? null;
        const t = l.text.replace(/\s+/g, ' ').trim();
        if (type !== null && t !== '') lines.push({ type, text: t });
      }
      return {
        key: `s:${s.slugFingerprint}:${s.slugOccurrence}`,
        number: s.displayNumber,
        heading: s.slug,
        text: s.body,
        characters: speaking,
        lines,
      };
    });
    return { ok: true, scenes, parserVersion: PARSER_VERSION };
  } catch (error) {
    if (error instanceof ParseError && error.code === 'EMPTY_DOCUMENT') return { ok: false, empty: true };
    throw error;
  }
}
