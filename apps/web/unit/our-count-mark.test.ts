/**
 * ONE SPELLING OF THE "OUR COUNT" MARKER ON PAPER (lib/format.ts `OUR_COUNT_MARK`).
 *
 * The breakdown print spelled it three ways — "(our count)", "(position)" and
 * "(pos)" — across the master sheet, the scene and character sheets and the
 * approval document. A marker is worth having only when it is exhaustive and
 * consistent: a reader who has learned one spelling reads another as a
 * different fact. So every site that prints a position-derived scene or page
 * number takes the constant, and no site spells it by hand.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { changeLines, changeSceneLabel } from '../lib/breakdown-approval';
import { NO_NUMBER, OUR_COUNT_MARK, numbersAnyScene, paperSceneNumber, paperSceneText } from '../lib/format';
import type { Scene } from '../lib/api';
import { sceneLabel as characterSceneLabel } from '../lib/character-script';
import { frameLabel, printsSceneNumbers } from '../lib/scene-frame';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every file that prints a breakdown or an approval document. */
const PRINT_SITES = [
  'components/breakdown/BreakdownSheet.tsx',
  'app/breakdown/print/scene/page.tsx',
  'app/breakdown/print/character/page.tsx',
  'lib/breakdown-approval.ts',
  'lib/breakdown-export.tsx',
];

/** Source with comments removed: a comment may name the old spellings when it explains them. */
function code(file: string): string {
  return readFileSync(path.join(WEB, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/[^\n]*$/gm, '');
}

describe('the our-count marker on paper', () => {
  it('is one constant', () => {
    expect(OUR_COUNT_MARK).toBe('(our count)');
  });

  it('is spelled by hand at no print site, in any of its three old spellings', () => {
    let read = 0;
    for (const file of PRINT_SITES) {
      const text = code(file);
      read += text.length > 0 ? 1 : 0;
      expect(text, file).not.toMatch(/\(position\)|\(pos\)|\(our count\)/);
    }
    expect(read).toBe(PRINT_SITES.length);
  });

  it('marks a scene the approval document numbers by position, in the same words as the breakdown', () => {
    expect(changeSceneLabel({ key: 'p:fp-1', identifier: '12', identifierFrom: 'position' }, false)).toBe(`Scene 12 ${OUR_COUNT_MARK}`);
    expect(changeSceneLabel({ key: 'p:fp-1', identifier: '12', identifierFrom: 'printed' }, false)).toBe('Scene 12');
  });
});

/*
 * A SCENE THE SCRIPT LEFT UNNUMBERED, IN A SCRIPT THAT NUMBERS ITS SCENES (the parser's slug.unnumbered.v1): an
 * inserted heading between printed scene 12 and printed scene 13. It is the 13th scene, so our count for it is 13 —
 * the number printed on the next scene. On paper it says what the frame says (lib/scene-frame.ts frameLabel).
 */
describe('a scene with no printed number, on paper and on the frame', () => {
  const twelve = { key: 'p:fp-12', identifier: '12', identifierFrom: 'printed' as const };
  const inserted = { key: 'p:fp-ins', identifier: '13', identifierFrom: 'position' as const };
  const thirteen = { key: 'p:fp-13', identifier: '13', identifierFrom: 'printed' as const };
  const scenes = [twelve, inserted, thirteen];

  it('in a numbered script says "no number", never our count, which equals the next printed number', () => {
    const numbered = numbersAnyScene(scenes);
    expect(numbered).toBe(true);
    expect(paperSceneNumber(inserted, numbered)).toEqual({ text: NO_NUMBER, mark: null });
    const texts = scenes.map((s) => paperSceneText(s, numbered));
    expect(texts).toEqual(['12', NO_NUMBER, '13']);
    // No two scenes read as the same number.
    const numbers = texts.filter((t) => t !== NO_NUMBER);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('says what the frame says for the same scene', () => {
    expect(frameLabel({ displayNumber: null, index: 1 }, true).text).toBe(NO_NUMBER);
    expect(paperSceneText(inserted, true)).toBe(frameLabel({ displayNumber: null, index: 1 }, true).text);
  });

  it('in a script that numbers nothing is our count, marked as ours', () => {
    const spec = [
      { identifier: '1', identifierFrom: 'position' as const },
      { identifier: '2', identifierFrom: 'position' as const },
    ];
    expect(numbersAnyScene(spec)).toBe(false);
    expect(spec.map((s) => paperSceneText(s, false))).toEqual([`1 ${OUR_COUNT_MARK}`, `2 ${OUR_COUNT_MARK}`]);
  });

  it('the approval document names it the same way, and a merged or added one says how it was made', () => {
    expect(changeSceneLabel(inserted, true)).toBe(`Scene ${NO_NUMBER}`);
    expect(changeSceneLabel({ key: 'a:2', identifier: '14', identifierFrom: 'position' }, true)).toBe(`Scene ${NO_NUMBER} (added by hand)`);
    const lines = changeLines({ added: [], removed: [], changed: [{ ...inserted, parts: ['cast'] }], unchanged: 2 }, true);
    expect(lines.map((l) => l.text)).toEqual([`Scene ${NO_NUMBER} — cast changed`]);
  });
});

/*
 * THE CHARACTER PAGES NAME A SCENE BY THE FRAME'S SCHEME TOO (lib/character-script.ts `sceneLabel`). They used
 * `#N` for every scene with no printed number, titled "this script prints no scene numbers" — false in a script
 * that numbers the others, where N can be the next printed number.
 */
describe('the character pages, for a scene with no printed number', () => {
  const at = (index: number, displayNumber: string | null): Pick<Scene, 'displayNumber' | 'index'> => ({ index, displayNumber });

  it('in a numbered script say "no number", and never our count', () => {
    const scenes = [at(11, '12'), at(12, null), at(13, '13')];
    const numbered = printsSceneNumbers(scenes);
    expect(numbered).toBe(true);
    expect(scenes.map((s) => characterSceneLabel(s as Scene, numbered).text)).toEqual(['12', NO_NUMBER, '13']);
    expect(characterSceneLabel(scenes[1] as Scene, numbered)).toEqual({ text: NO_NUMBER, ours: false, missing: true });
  });

  it('in a script that numbers nothing are our count, marked #', () => {
    const scenes = [at(0, null), at(1, null)];
    expect(printsSceneNumbers(scenes)).toBe(false);
    expect(scenes.map((s) => characterSceneLabel(s as Scene, false).text)).toEqual(['#1', '#2']);
  });
});
