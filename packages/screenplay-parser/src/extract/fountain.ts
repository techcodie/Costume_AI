import type { ClassifiedLine, ElementType } from '../types.js';
import { computeCaseFlags } from '../text-utils.js';
import { finishDocument, makeLine, type LineDraft } from './common.js';
import type { ExtractedDocument } from './types.js';
import { isDisabled } from '../mutation.js';

/**
 * A scene heading starts with INT/EXT/EST/I/E, case-insensitively.
 *
 * The trailing `[.\s/]` matters: without it `INTERIOR decoration was never...`
 * matches on its first three characters and an action line becomes a scene.
 */
const RE_SCENE_PREFIX = /^(INT\.?\/EXT|EXT\.?\/INT|I\.?\/E|INT|EXT|EST)[.\s/]/i;

/** Trailing `#12#` on a heading carries the scene number. */
const RE_TRAILING_NUMBER = /\s*#([^#\s][^#]*)#\s*$/;

/** Fountain's dual-dialogue mark: a caret after the second speaker's cue. */
const RE_DUAL_CARET = /\s*\^\s*$/;

/**
 * Transitions: forced with `>`, or ending in `TO:`, or one of the handful of
 * fixed forms that do neither.
 */
const RE_TRANSITION_TAIL = /\bTO:$/;
const FIXED_TRANSITIONS = new Set([
  'FADE IN:',
  'FADE OUT.',
  'FADE OUT',
  'FADE TO BLACK.',
  'THE END',
]);

function isTransition(text: string): boolean {
  const flags = computeCaseFlags(text);
  if (FIXED_TRANSITIONS.has(text.toUpperCase())) return true;
  return flags.isAllCaps && RE_TRANSITION_TAIL.test(text.toUpperCase());
}

/** Stands where a note's text was, so a line of nothing but note can be found. */
const NOTE_MARK = '\u0000';

/**
 * Fountain notes (fountain.io/syntax#notes): `[[ ... ]]`, inline or over
 * several lines, is never printed, and an empty line inside one must carry two
 * spaces to stay in it. So a span holding a truly empty line is not a note,
 * and neither is a `[[` that never closes — read as notes, either would
 * swallow script up to the next `]]`.
 *
 * Removed before any element is read: a slugline written inside a note is not
 * a scene, and a cue inside one is not a speaker. A line that held nothing but
 * note is dropped rather than left blank, because a blank line ends the
 * dialogue run the note sat in.
 */
function stripNotes(text: string): string[] {
  if (isDisabled('fountain:notes')) return text.split('\n');
  let out = '';
  let at = 0;
  for (;;) {
    const open = text.indexOf('[[', at);
    if (open === -1) break;
    const close = text.indexOf(']]', open + 2);
    if (close === -1) break;
    const body = text.slice(open + 2, close);
    if (body.includes('\n\n')) {
      out += text.slice(at, open + 2);
      at = open + 2;
      continue;
    }
    out += text.slice(at, open) + body.split('\n').map(() => NOTE_MARK).join('\n');
    at = close + 2;
  }
  out += text.slice(at);
  return out.split('\n').flatMap((line) => {
    if (!line.includes(NOTE_MARK)) return [line];
    const kept = line.split(NOTE_MARK).join('');
    return kept.trim() === '' ? [] : [kept];
  });
}

export function extractFountain(source: string): ExtractedDocument {
  const rawLines = stripNotes(source.replace(/\r\n?/g, '\n'));
  const lines: ClassifiedLine[] = [];
  const sceneNumbers = new Map<number, string>();

  // --- title page ----------------------------------------------------------
  // A Fountain title page is a key:value block at the very top, terminated by
  // the first blank line. It only exists if the FIRST line is a key.
  let cursor = 0;
  const titleEnd = (): number => {
    const first = rawLines[0] ?? '';
    if (!/^[A-Za-z][A-Za-z ]*:/.test(first)) return 0;
    let i = 0;
    while (i < rawLines.length && (rawLines[i] ?? '').trim() !== '') i += 1;
    return i;
  };
  const titleLines = titleEnd();
  for (; cursor < titleLines; cursor += 1) {
    const raw = rawLines[cursor] ?? '';
    lines.push(
      makeLine(lines.length, {
        type: 'title_page',
        text: raw.trim(),
        rawText: raw,
        page: 1,
        blankBefore: 0,
        declaredType: 'title_page',
        confidence: 1,
        reason: 'fountain:title-page-key',
      }),
    );
  }

  // --- body ----------------------------------------------------------------
  let blankRun = 0;
  let inBoilerplate = false;
  /** Element type of the previous emitted body line, for dialogue runs. */
  let previous: ElementType | null = null;

  const nextNonBlank = (from: number): string => {
    for (let i = from; i < rawLines.length; i += 1) {
      const value = rawLines[i] ?? '';
      if (value.trim() !== '') return value.trim();
      return '';
    }
    return '';
  };

  /**
   * Group id of the dual-dialogue block whose RIGHT column is being read, or
   * null. Fountain: a caret after a character name (`VESNA ^`) marks that
   * speech as the second of a dual pair, printed beside the speech before it.
   */
  let dualRight: string | null = null;
  let dualCount = 0;
  const dualFields = (): Pick<LineDraft, 'column' | 'dualGroupId'> =>
    dualRight === null ? {} : { column: 'right', dualGroupId: dualRight };

  /**
   * Mark the speech just emitted — a cue and the parentheticals and dialogue
   * under it — as the LEFT column of a new dual block, and return its id.
   * Null when the line before is not a speech, or already belongs to a pair:
   * a caret with no speech to pair with is a stray mark, not a dual block.
   */
  const pairWithPreviousSpeech = (): string | null => {
    let start = lines.length - 1;
    while (start >= 0 && (lines[start]?.type === 'dialogue' || lines[start]?.type === 'parenthetical')) {
      start -= 1;
    }
    const cue = lines[start];
    if (cue === undefined || cue.type !== 'character' || cue.dualGroupId !== null) return null;
    if (start === lines.length - 1) return null;
    dualCount += 1;
    const group = `dual-${dualCount}`;
    for (let i = start; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      line.column = 'left';
      line.dualGroupId = group;
    }
    return group;
  };

  const emit = (draft: LineDraft): void => {
    lines.push(makeLine(lines.length, draft));
    previous = draft.type;
    blankRun = 0;
    if (draft.type !== 'character' && draft.type !== 'parenthetical' && draft.type !== 'dialogue') {
      dualRight = null;
    }
  };

  for (; cursor < rawLines.length; cursor += 1) {
    const raw = rawLines[cursor] ?? '';
    const text = raw.trim();

    if (inBoilerplate) {
      if (text.includes('*/')) inBoilerplate = false;
      continue;
    }
    if (text.startsWith('/*')) {
      if (!text.includes('*/')) inBoilerplate = true;
      continue;
    }
    if (text === '') {
      blankRun += 1;
      previous = null; // a blank line ends a dialogue run
      dualRight = null;
      continue;
    }

    // Lyrics. Fountain: a line starting with `~` is a lyric. Sung is spoken
    // for every purpose here — the singer is in the scene and is heard — so
    // under a cue a lyric is that character's dialogue, the tilde being markup
    // and not part of the line. ClassifiedLine has no lyric flag; the reason
    // `fountain:lyric` is the only record that the line was sung.
    if (text.startsWith('~') && !isDisabled('fountain:lyric')) {
      const sung = text.slice(1).trim();
      if (sung !== '' && (previous === 'character' || previous === 'parenthetical' || previous === 'dialogue')) {
        emit({
          type: 'dialogue',
          text: sung,
          rawText: raw,
          page: 1,
          blankBefore: blankRun,
          declaredType: 'dialogue',
          confidence: 1,
          reason: 'fountain:lyric',
          ...dualFields(),
        });
        continue;
      }
      // A lyric under no cue is a song nobody on the page is given: it is not
      // attributed to anyone, and it stays out of the scene body as before.
      blankRun = 0;
      previous = null;
      dualRight = null;
      continue;
    }

    // Outline scaffolding is dropped entirely: it is not screenplay content
    // and must not reach a scene body, where a synopsis naming a character
    // would invent an appearance. (A lyric reaches this line only when
    // `fountain:lyric` is mutated out, which restores the old drop.)
    if (text.startsWith('#') || text.startsWith('=') || text.startsWith('~')) {
      blankRun = 0;
      previous = null;
      dualRight = null;
      continue;
    }

    // Forced scene heading. Checked BEFORE anything else, because the dot
    // overrides the secondary-slugline suppression that would otherwise
    // reject ".BACK ABOARD THE SVETLANA - LATER".
    const forcedHeading = text.startsWith('.') && !text.startsWith('..');
    if (forcedHeading || RE_SCENE_PREFIX.test(text)) {
      let slug = forcedHeading ? text.slice(1).trim() : text;
      const numbered = RE_TRAILING_NUMBER.exec(slug);
      if (numbered) slug = slug.slice(0, numbered.index).trim();
      const index = lines.length;
      emit({
        type: 'slugline',
        text: slug,
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'slugline',
        confidence: 1,
        reason: forcedHeading ? 'fountain:forced-heading' : 'fountain:int-ext-heading',
      });
      const captured = numbered?.[1]?.trim();
      if (captured) sceneNumbers.set(index, captured);
      continue;
    }

    if (text.startsWith('>')) {
      emit({
        type: 'transition',
        text: text.replace(/^>\s*/, '').replace(/\s*<$/, ''),
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'transition',
        confidence: 1,
        reason: 'fountain:forced-transition',
      });
      continue;
    }
    if (isTransition(text)) {
      emit({
        type: 'transition',
        text,
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'transition',
        confidence: 0.9,
        reason: 'fountain:transition-tail',
      });
      continue;
    }

    // Parenthetical only inside a dialogue run — a line in brackets that is
    // not under a cue is action.
    if (
      text.startsWith('(') &&
      (previous === 'character' || previous === 'dialogue' || previous === 'parenthetical')
    ) {
      emit({
        type: 'parenthetical',
        text,
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'parenthetical',
        confidence: 1,
        reason: 'fountain:parenthetical',
        ...dualFields(),
      });
      continue;
    }

    // A cue: forced with `@`, or all caps with a blank line above and content
    // below. Fountain dual dialogue: a caret after the SECOND speaker's cue,
    // `KIKI ^`, sets that speech beside the one before it. Like `@`, the caret
    // is markup and not part of the name — left in, KIKI and `KIKI ^` were two
    // people.
    const forcedCharacter = text.startsWith('@');
    const unforced = forcedCharacter ? text.slice(1).trim() : text;
    const caret = isDisabled('fountain:dual-caret') ? null : RE_DUAL_CARET.exec(unforced);
    const name = caret ? unforced.slice(0, caret.index).trim() : unforced;
    const caseFlags = computeCaseFlags(name);
    const followedByContent = nextNonBlank(cursor + 1) !== '';
    if (forcedCharacter || (caseFlags.isAllCaps && previous === null && followedByContent)) {
      // The pair is marked as one dual block — the speech before as its left
      // column, this one as its right — the same fields a PDF's dual block
      // carries. Who speaks which line needs nothing more: the two speeches
      // are already in reading order.
      dualRight = caret ? pairWithPreviousSpeech() : null;
      const reason = forcedCharacter ? 'fountain:forced-character' : 'fountain:allcaps-cue';
      emit({
        type: 'character',
        text: name,
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'character',
        confidence: forcedCharacter ? 1 : 0.9,
        reason: caret ? `${reason} + fountain:dual-caret` : reason,
        ...dualFields(),
      });
      continue;
    }

    if (previous === 'character' || previous === 'parenthetical' || previous === 'dialogue') {
      emit({
        type: 'dialogue',
        text,
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'dialogue',
        confidence: 1,
        reason: 'fountain:dialogue',
        ...dualFields(),
      });
      continue;
    }

    emit({
      type: 'action',
      text,
      rawText: raw,
      page: 1,
      blankBefore: blankRun,
      declaredType: 'action',
      confidence: 1,
      reason: 'fountain:action',
    });
  }

  return finishDocument(lines, sceneNumbers);
}
