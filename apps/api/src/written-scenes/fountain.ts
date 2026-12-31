/**
 * WRITE YOUR OWN SCENES → A FOUNTAIN FILE (0154).
 *
 * The written scenes are compiled into a Fountain document and handed to the
 * deterministic parser exactly as an uploaded file is. THE PARSER IS THE
 * PRODUCT: this module decides nothing about scenes, characters or pages. It
 * only writes what a person typed in the layout the parser reads, and refuses
 * — naming the scene and the line — anything the parser would read as
 * something else, because a draft that silently comes back with a scene too
 * many or a character missing is the failure this product exists to avoid.
 *
 * The rules mirror the parser's own Fountain reader
 * (packages/screenplay-parser/src/extract/fountain.ts, Ritik's, unchanged):
 *   - a title page (`Title:` …) at the top makes the parser read the file as
 *     Fountain, where headings, cues and transitions are DECLARED;
 *   - a heading starts with INT / EXT / EST / I/E, or a forced `.`;
 *   - a cue is an all-caps line after a blank line with content directly under
 *     it; dialogue and parentheticals follow it with no blank line; a blank
 *     line ends the dialogue;
 *   - a transition is forced with `>`, or is all caps ending in TO:, or is one
 *     of a handful of fixed forms;
 *   - lines starting #, = or ~ (outline, synopsis, lyrics) are dropped, `/*`
 *     opens a comment, `@` forces a cue, `.` forces a heading.
 *
 * No React, no database: the route and its tests both call it.
 */

export const ELEMENT_KINDS = ['action', 'character', 'parenthetical', 'dialogue', 'transition'] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];
export const EXTENSIONS = ['V.O.', 'O.S.', 'O.C.', "CONT'D"] as const;
export const INT_EXT = ['INT', 'EXT', 'INT/EXT'] as const;
export type IntExt = (typeof INT_EXT)[number];

export interface WrittenElement { id: string; kind: ElementKind; text: string; extension: string | null }
export interface WrittenScene {
  id: string;
  intExt: IntExt | null;
  location: string | null;
  timeOfDay: string | null;
  elements: readonly WrittenElement[];
  /** 0259: a notebook sheet's text, the screenplay as typed. Null or absent for a scene written line by line. */
  body?: string | null;
}
/** Something the parser would not read as written. The send is refused while any remain. */
export interface Problem { sceneId: string; elementId: string | null; message: string }

/** The parser's heading prefix (extract/fountain.ts `RE_SCENE_PREFIX`). */
const SCENE_PREFIX = /^(INT\.?\/EXT|EXT\.?\/INT|I\.?\/E|INT|EXT|EST)[.\s/]/i;
/** The parser's trailing scene number on a heading, `#12#` (extract/fountain.ts `RE_TRAILING_NUMBER`). */
const TRAILING_NUMBER = /\s*#([^#\s][^#]*)#\s*$/;
/** The parser's fixed transitions (extract/fountain.ts `FIXED_TRANSITIONS`). */
const FIXED_TRANSITIONS = new Set(['FADE IN:', 'FADE OUT.', 'FADE OUT', 'FADE TO BLACK.', 'THE END']);

/** All caps as the parser means it: there is a letter, and no letter is lower case. */
function allCaps(text: string): boolean {
  return /\p{L}/u.test(text) && text === text.toUpperCase() && text !== text.toLowerCase();
}

/** The heading line, as the parser will read it, or null while the scene has none. */
export function headingOf(s: Pick<WrittenScene, 'intExt' | 'location' | 'timeOfDay'>): string | null {
  if (s.intExt === null || s.location === null) return null;
  const prefix = s.intExt === 'INT/EXT' ? 'INT./EXT.' : `${s.intExt}.`;
  const time = s.timeOfDay === null ? '' : ` - ${s.timeOfDay.trim().toUpperCase()}`;
  return `${prefix} ${s.location.trim().toUpperCase()}${time}`;
}

/**
 * A sheet's text as action lines (0154's form), kept beside it so a version of the app from before the notebook shows
 * the words instead of an empty scene. Whole paragraphs up to 2,000 characters a line; a line holds up to 4,000.
 */
export function linesOfSheet(body: string): string[] {
  return (body.match(/[\s\S]{1,2000}(?=\n\n|$)|[\s\S]{1,2000}(?=\s|$)|[\s\S]{1,2000}/gu) ?? []).map((t) => t.trim()).filter((t) => t !== '');
}

/** The other way: the text of a sheet whose lines were changed by such a version. Its lines are then the newer words. */
export function sheetOfLines(s: Pick<WrittenScene, 'intExt' | 'location' | 'timeOfDay' | 'elements'>): string {
  let text = headingOf(s) ?? '';
  let speech = false;
  for (const e of s.elements) {
    const said = e.kind === 'dialogue' || e.kind === 'parenthetical';
    const name = e.text.trim().toUpperCase();
    const line = e.kind === 'character' ? `${name === name.toLowerCase() ? '@' : ''}${name}${e.extension === null ? '' : ` (${e.extension})`}`
      : e.kind === 'parenthetical' ? `(${e.text.trim().replace(/^\(+|\)+$/g, '')})`
        : e.kind === 'transition' ? `> ${name}` : e.text;
    text += `${text === '' ? '' : speech && said ? '\n' : '\n\n'}${line}`;
    speech = said || e.kind === 'character';
  }
  return text;
}

/**
 * What the parser would take this line for, when that is not what it was
 * written as; null when it reads it as written. `as` is what the line is.
 */
export function misread(line: string, as: 'action' | 'dialogue' | 'cue'): string | null {
  const t = line.trim();
  if (t.startsWith('/*')) return 'a comment, which the parser leaves out';
  if (t.startsWith('#') || t.startsWith('=') || t.startsWith('~')) return 'an outline note, which the parser leaves out';
  if ((t.startsWith('.') && !t.startsWith('..')) || SCENE_PREFIX.test(t)) return 'a scene heading';
  if (t.startsWith('>')) return 'a transition';
  if (as !== 'cue' && t.startsWith('@')) return 'a character’s name';
  if (allCaps(t) && (FIXED_TRANSITIONS.has(t.toUpperCase()) || /\bTO:$/.test(t.toUpperCase()))) return 'a transition';
  if (as === 'dialogue' && t.startsWith('(')) return 'a parenthetical';
  return null;
}

const lines = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');

/** "Scene 3" by the order it is written in — for a person reading the problem, never stored. */
const where = (n: number): string => `Scene ${n}`;

export interface Compiled {
  text: string;
  /** The scenes compiled, in order. */
  sceneIds: string[];
  problems: Problem[];
}

/**
 * The Fountain document for `scenes`, in the order given. `title` heads the
 * title page; `date` (YYYY-MM-DD) is its draft date.
 */
export function compileFountain(scenes: readonly WrittenScene[], meta: { title: string; date: string }): Compiled {
  const out: string[] = [
    `Title: ${meta.title.replace(/\s+/g, ' ').trim() || 'Untitled'}`,
    'Source: Written in CostumeAI Studio',
    `Draft date: ${meta.date}`,
    '',
  ];
  const problems: Problem[] = [];
  const sceneIds: string[] = [];
  const blank = (): void => { if (out[out.length - 1] !== '') out.push(''); };

  scenes.forEach((s, i) => {
    const say = (elementId: string | null, message: string): void => { problems.push({ sceneId: s.id, elementId, message: `${where(i + 1)}: ${message}` }); };
    if (typeof s.body === 'string') {
      // A sheet goes as typed, like an uploaded file. Only what the parser would silently drop is refused.
      const typed = s.body.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
      if (!typed.some((l) => SCENE_PREFIX.test(l.trim()))) { problems.push({ sceneId: s.id, elementId: null, message: `Sheet ${i + 1}: it has no scene heading — start a line with INT. or EXT.` }); return; }
      for (const l of typed) {
        const t = l.trim();
        if (t.startsWith('/*') || /^[#=~]/.test(t)) problems.push({ sceneId: s.id, elementId: null, message: `Sheet ${i + 1}: the line “${t}” would be left out by the parser. Reword it.` });
      }
      sceneIds.push(s.id);
      blank();
      out.push(...typed);
      return;
    }
    const heading = headingOf(s);
    if (heading === null) { say(null, 'it has no heading yet — choose INT or EXT and write the place.'); return; }
    // Fountain numbers a scene with a trailing #…# on its heading; typed into the place or the time, the parser
    // would take it as this scene's printed number — a number nobody gave it.
    if (TRAILING_NUMBER.test(heading)) say(null, 'the heading ends in #…#, which the parser reads as a scene number. Remove the # marks.');
    sceneIds.push(s.id);
    blank();
    out.push(heading);
    out.push('');
    const els = s.elements;
    els.forEach((e, k) => {
      const before = k === 0 ? null : els[k - 1]?.kind ?? null;
      const after = els[k + 1]?.kind ?? null;
      const inDialogue = before === 'character' || before === 'dialogue' || before === 'parenthetical';
      if (e.kind === 'action') {
        for (const p of lines(e.text)) {
          const m = misread(p, 'action');
          if (m !== null) say(e.id, `the action line “${p}” would be read as ${m}. Reword it.`);
          blank();
          out.push(p);
          out.push('');
        }
        return;
      }
      if (e.kind === 'character') {
        const name = e.text.trim().toUpperCase();
        if (!/\p{L}/u.test(name)) say(e.id, `the character name “${e.text.trim()}” needs letters.`);
        const m = misread(name, 'cue');
        if (m !== null) say(e.id, `the character name “${name}” would be read as ${m}.`);
        if (after !== 'dialogue' && after !== 'parenthetical') say(e.id, `${name} has no dialogue under the name.`);
        blank();
        // A name in a script with no capitals (Devanagari, say) cannot be "all caps", so it is forced with `@`,
        // which the parser reads as a cue whatever its letters.
        const forced = name.toUpperCase() === name.toLowerCase() ? '@' : '';
        out.push(`${forced}${e.extension === null ? name : `${name} (${e.extension})`}`);
        return;
      }
      if (e.kind === 'parenthetical') {
        if (!inDialogue) say(e.id, 'a parenthetical belongs under a character’s name.');
        const inner = e.text.replace(/\s+/g, ' ').trim().replace(/^\(+/, '').replace(/\)+$/, '').trim();
        if (inner === '') say(e.id, 'a parenthetical is empty — write it, or remove it.');
        out.push(`(${inner})`);
        if (after !== 'dialogue' && after !== 'parenthetical') out.push('');
        return;
      }
      if (e.kind === 'dialogue') {
        if (!inDialogue) say(e.id, 'dialogue needs a character’s name above it.');
        for (const l of lines(e.text)) {
          const m = misread(l, 'dialogue');
          if (m !== null) say(e.id, `the dialogue line “${l}” would be read as ${m}. Reword it.`);
          out.push(l);
        }
        if (after !== 'dialogue' && after !== 'parenthetical') out.push('');
        return;
      }
      // A transition, forced so the parser declares it whatever its words.
      blank();
      out.push(`> ${e.text.trim().toUpperCase()}`);
      out.push('');
    });
  });
  if (scenes.length === 0) problems.push({ sceneId: '', elementId: null, message: 'There are no scenes to send.' });
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return { text: `${out.join('\n')}\n`, sceneIds, problems };
}

/** A file name for the draft: the production, "written scenes", and when. */
export function draftFilename(title: string, at: Date): string {
  const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'production';
  const stamp = at.toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  return `${slug}-written-scenes-${stamp}.fountain`;
}
