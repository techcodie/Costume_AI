import type { ClassifiedLine, ElementType } from '../types.js';
import { computeCaseFlags } from '../text-utils.js';
import { finishDocument, makeLine, type LineDraft } from './common.js';
import type { ExtractedDocument } from './types.js';

/**
 * A scene heading starts with INT/EXT/EST/I/E, case-insensitively.
 *
 * The trailing `[.\s/]` matters: without it `INTERIOR decoration was never...`
 * matches on its first three characters and an action line becomes a scene.
 */
const RE_SCENE_PREFIX = /^(INT\.?\/EXT|EXT\.?\/INT|I\.?\/E|INT|EXT|EST)[.\s/]/i;

/** Trailing `#12#` on a heading carries the scene number. */
const RE_TRAILING_NUMBER = /\s*#([^#\s][^#]*)#\s*$/;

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

export function extractFountain(source: string): ExtractedDocument {
  const rawLines = source.replace(/\r\n?/g, '\n').split('\n');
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

  const emit = (draft: LineDraft): void => {
    lines.push(makeLine(lines.length, draft));
    previous = draft.type;
    blankRun = 0;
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
      continue;
    }

    // Outline scaffolding and lyrics are dropped entirely: they are not
    // screenplay content and must not reach a scene body, where a synopsis
    // naming a character would invent an appearance.
    if (text.startsWith('#') || text.startsWith('=') || text.startsWith('~')) {
      blankRun = 0;
      previous = null;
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
      });
      continue;
    }

    const forcedCharacter = text.startsWith('@');
    const caseFlags = computeCaseFlags(text);
    const followedByContent = nextNonBlank(cursor + 1) !== '';
    if (forcedCharacter || (caseFlags.isAllCaps && previous === null && followedByContent)) {
      emit({
        type: 'character',
        text: forcedCharacter ? text.slice(1).trim() : text,
        rawText: raw,
        page: 1,
        blankBefore: blankRun,
        declaredType: 'character',
        confidence: forcedCharacter ? 1 : 0.9,
        reason: forcedCharacter ? 'fountain:forced-character' : 'fountain:allcaps-cue',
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
