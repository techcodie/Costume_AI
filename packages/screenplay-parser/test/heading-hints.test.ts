import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  headingCandidates, headingParts, hintsFromProposal, isClearlyBetterSplit, openingLines, parseScreenplay, readHeadingHints,
  type HeadingHints, type ParseResult,
} from '../src/index.js';

/**
 * Heading hints are data; the split is ours. A `proposal` here is what a model
 * would answer, written out by hand.
 */
const HERE = new URL('.', import.meta.url).pathname;
const HINDI = readFileSync(join(HERE, 'synthetic/p-hindi-devanagari/script.txt'));

const idsOf = (result: ParseResult, start: string): number[] =>
  result.lines.flatMap((l, i) => (l.text.trim().startsWith(start) ? [i] : []));

const style = (over: object): object =>
  ({ keyword: '', numberPosition: 'none', digitSystem: 'ascii', separators: ['-'], exampleLineIds: [], ...over });

type Times = { word: string; meaning: string }[];
/** The answer names a time by its place in the list it was shown, so a word that is not in the document has none. */
const byId = (first: ParseResult, times: Times): object[] =>
  times.map(({ word, meaning }) => ({ wordId: headingParts(first).indexOf(word), meaning }));

/** The whole path: propose, check against the document, parse again, compare. */
async function split(source: string | Uint8Array, propose: (first: ParseResult) => object): Promise<{
  first: ParseResult; hints: HeadingHints | null; second: ParseResult | null; better: boolean;
}> {
  const first = await parseScreenplay(source);
  const hints = hintsFromProposal(propose(first), first);
  if (hints === null) return { first, hints, second: null, better: false };
  const second = await parseScreenplay(source, { headingHints: hints });
  return { first, hints, second, better: isClearlyBetterSplit(first, second) };
}

const hindi = (first: ParseResult): object => ({
  language: 'Hindi',
  headingStyles: [style({
    keyword: 'दृश्य', numberPosition: 'after_keyword', separators: ['–'], exampleLineIds: idsOf(first, 'दृश्य').slice(0, 3),
  })],
  intWords: ['अंदर'], extWords: ['बाहर'],
  timeOfDayWords: byId(first, [{ word: 'दिन', meaning: 'DAY' }, { word: 'रात', meaning: 'NIGHT' }, { word: 'शाम', meaning: 'OTHER' }]),
});

const ACTION = 'ALEXEI cruza la sala con un abrigo gris.\nDeja el sombrero sobre la mesa.\n';

describe('the all-Hindi script the parser reads as no scenes', () => {
  it('splits into its 7 scenes, with number, place, INT/EXT and time', async () => {
    const { first, second, better } = await split(HINDI, hindi);
    expect(first.scenes).toHaveLength(0);
    expect(better).toBe(true);
    expect(second?.scenes.map((s) => [s.displayNumber, s.intExt, s.timeOfDay, s.timeOfDayRaw])).toEqual([
      ['1', 'INT', 'DAY', 'दिन'],
      ['2', 'EXT', 'DAY', 'दिन'],
      // OTHER claims no time, and still keeps the word the page printed.
      ['3', 'INT', null, 'शाम'],
      ['4', 'EXT', 'DAY', 'दिन'],
      ['5', 'INT', 'NIGHT', 'रात'],
      ['6', 'INT', 'NIGHT', 'रात'],
      ['7', 'EXT', 'NIGHT', 'रात'],
    ]);
    expect(second?.scenes[0]?.locationRaw).toBe('मीना का घर, सिलाई का कमरा');
    expect(second?.scenes.every((s) => s.boundaryRuleId === 'slug.hinted.v1')).toBe(true);
    expect(second?.scenes[0]?.characters).toHaveLength(2);
    expect(second?.warnings.map((w) => w.code)).not.toContain('no_header_style_detected');
  });

  it('gives the same split from hints that were stored and read back', async () => {
    const { hints, second } = await split(HINDI, hindi);
    const stored = readHeadingHints(JSON.parse(JSON.stringify(hints)));
    expect(stored).toEqual(hints);
    const again = await parseScreenplay(HINDI, stored === null ? {} : { headingHints: stored });
    expect(again.scenes).toEqual(second?.scenes);
  });

  it('reads Devanagari digits, keeps them as printed, and matches decomposed text', async () => {
    const digits = HINDI.toString('utf8').replace(/दृश्य (\d)/g, (_, d: string) => `दृश्य ${String.fromCharCode(0x966 + Number(d))}`);
    const { second, better } = await split(digits.normalize('NFD'), (first) => {
      const p = hindi(first) as { headingStyles: object[] };
      return { ...p, headingStyles: p.headingStyles.map((s) => ({ ...s, digitSystem: 'devanagari' })) };
    });
    expect(better).toBe(true);
    expect(second?.scenes.map((s) => s.displayNumber)).toEqual(['१', '२', '३', '४', '५', '६', '७']);
  });
});

describe('a Spanish script numbered ESCENA', () => {
  const spanish = (first: ParseResult): object => ({
    language: 'Spanish',
    headingStyles: [style({ keyword: 'ESCENA', numberPosition: 'after_keyword', separators: ['.', '-'], exampleLineIds: idsOf(first, 'ESCENA').slice(0, 3) })],
    intWords: ['INTERIOR'], extWords: ['EXTERIOR'],
    timeOfDayWords: byId(first, [{ word: 'NOCHE', meaning: 'NIGHT' }, { word: 'DÍA', meaning: 'DAY' }, { word: 'CONTINUO', meaning: 'CONTINUOUS' }]),
  });
  const times = ['NOCHE', 'CONTINUO', 'DÍA', 'NOCHE'];

  it('on one line', async () => {
    const source = times.map((t, i) => `ESCENA ${i + 1}. ${i % 2 ? 'EXTERIOR' : 'INTERIOR'}. SALA DE GUERRA. ${t}.\n\n${ACTION}`).join('\n');
    const { first, second, better } = await split(source, spanish);
    expect(first.scenes.filter((s) => s.boundaryRuleId !== 'fallback.whole-document')).toHaveLength(0);
    expect(better).toBe(true);
    expect(second?.scenes.map((s) => [s.displayNumber, s.intExt, s.location, s.timeOfDay, s.timeOfDayInherited])).toEqual([
      ['1', 'INT', 'SALA DE GUERRA', 'NIGHT', false], ['2', 'EXT', 'SALA DE GUERRA', 'NIGHT', true],
      ['3', 'INT', 'SALA DE GUERRA', 'DAY', false], ['4', 'EXT', 'SALA DE GUERRA', 'NIGHT', false],
    ]);
  });

  it('with ESCENA 1 alone above the heading it numbers', async () => {
    const source = times.map((t, i) => `ESCENA ${i + 1}\nINTERIOR. SALA DE GUERRA - ${t}\n\n${ACTION}`).join('\n');
    const { second, better } = await split(source, spanish);
    expect(better).toBe(true);
    expect(second?.scenes.map((s) => [s.slug, s.displayNumber])[0]).toEqual(['INTERIOR. SALA DE GUERRA - NOCHE', '1']);
    expect(second?.scenes.map((s) => s.timeOfDayRaw)).toEqual(times);
    // Neither heading line may join the cast or the action.
    expect(second?.characters).toEqual([]);
    expect(second?.scenes[0]?.body).toBe(ACTION.trim());
  });
});

describe('a time of day', () => {
  const heading = (i: number, time: string): string => `ESCENA ${i + 1}. INTERIOR. SALA ${'ABCDEFGH'[i]}. ${time}\n\n${ACTION}`;
  // As the script prints them: a misspelling, two words, a qualifier in brackets, and each but the first only once.
  const printed = ['NOCHE', 'NOCHE', 'NOCHHE', 'AL AMANECER', 'NOCHE (LLUVIA)', 'TARDE', 'NOCHE', 'DÍA'];
  const source = printed.map((time, i) => heading(i, time)).join('\n');
  const styles = (first: ParseResult): object =>
    [style({ keyword: 'ESCENA', numberPosition: 'after_keyword', separators: ['.'], exampleLineIds: idsOf(first, 'ESCENA') })];

  it('is listed as the script prints it, before the places, and once', async () => {
    const parts = headingParts(await parseScreenplay(source));
    expect(parts.slice(0, 2)).toEqual(['NOCHE', 'NOCHHE']);
    expect(parts.slice(0, 5).sort()).toEqual(['AL AMANECER', 'DÍA', 'NOCHE', 'NOCHHE', 'TARDE']);
    expect(new Set(parts).size).toBe(parts.length);
  });

  it('is read from its number in that list, so every spelling the script uses is found', async () => {
    const meanings = { NOCHE: 'NIGHT', NOCHHE: 'NIGHT', 'AL AMANECER': 'DAWN', TARDE: 'EVENING', 'DÍA': 'DAY' };
    const { second } = await split(source, (first) => ({
      language: 'Spanish', headingStyles: styles(first), intWords: ['INTERIOR'], extWords: [],
      timeOfDayWords: byId(first, Object.entries(meanings).map(([word, meaning]) => ({ word, meaning }))),
    }));
    expect(second?.scenes.map((s) => s.timeOfDayRaw)).toEqual(printed);
    expect(second?.scenes.map((s) => s.timeOfDay)).toEqual(['NIGHT', 'NIGHT', 'NIGHT', 'DAWN', 'NIGHT', 'EVENING', 'NIGHT', 'DAY']);
  });

  it('that an answer spells out, or numbers outside the list, is not taken', async () => {
    const { hints } = await split(source, (first) => ({
      language: 'Spanish', headingStyles: styles(first), intWords: ['INTERIOR'], extWords: [],
      timeOfDayWords: [{ word: 'NOCHE', meaning: 'NIGHT' }, ...[-1, 0.5, 9999, '0', null].map((wordId) => ({ wordId, meaning: 'NIGHT' }))],
    }));
    expect(hints?.headingStyles).toHaveLength(1);
    expect(hints?.timeOfDayWords).toEqual([]);
  });
});

describe('a 300-page script whose heading style changes late', () => {
  const line = 'Una frase de acción que ocupa la línea.\n';
  const long = Array.from({ length: 310 }, (_, i) => {
    const heading = i < 290 ? `ESCENA ${i + 1}. INTERIOR. SALA. NOCHE.` : `${i + 1} SECUENCIA - EXTERIOR - PLAZA - DÍA`;
    return `${line.repeat(2 + (i % 5))}\n${heading}\n\n${ACTION}\n${line.repeat(8)}`;
  }).join('\f');
  const propose = (styles: number) => (first: ParseResult): object => {
    const shown = headingCandidates(first);
    const cite = (word: string): number[] => shown.filter((l) => l.text.includes(word)).slice(0, 3).map((l) => l.id);
    return {
      language: 'Spanish',
      headingStyles: [
        style({ keyword: 'ESCENA', numberPosition: 'after_keyword', separators: ['.'], exampleLineIds: idsOf(first, 'ESCENA').slice(0, 2) }),
        style({ keyword: 'SECUENCIA', numberPosition: 'before_keyword', exampleLineIds: cite('SECUENCIA') }),
      ].slice(0, styles),
      intWords: ['INTERIOR'], extWords: ['EXTERIOR'], timeOfDayWords: byId(first, [{ word: 'NOCHE', meaning: 'NIGHT' }, { word: 'DÍA', meaning: 'DAY' }]),
    };
  };

  it('finds every scene in both styles, because the late style is among the candidates', async () => {
    const { first, second, better } = await split(long, propose(2));
    expect(first.pageCount).toBe(310);
    const shown = headingCandidates(first);
    expect(shown.length).toBeLessThanOrEqual(150);
    expect(shown.some((l) => l.text.includes('SECUENCIA'))).toBe(true);
    expect(new Set(openingLines(first).map((l) => first.lines[l.id]?.page))).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(better).toBe(true);
    expect(second?.scenes).toHaveLength(310);
    expect(second?.scenes.at(-1)?.displayNumber).toBe('310');
  });
});

describe('what a proposal cannot do', () => {
  it('a keyword its cited lines do not hold is dropped', async () => {
    const { hints } = await split(HINDI, (first) => ({ ...hindi(first), headingStyles: [style({ keyword: 'कपड़ों', exampleLineIds: [0, 16] })] }));
    expect(hints).toBeNull();
  });

  it('every value is a literal: pattern characters match only themselves', async () => {
    const { hints } = await split(HINDI, (first) => ({
      ...hindi(first), headingStyles: [style({ keyword: '(द|.)*', numberPosition: 'after_keyword', separators: ['.*'], exampleLineIds: [0] })],
    }));
    expect(hints).toBeNull();
    expect(readHeadingHints({ headingStyles: [style({ separators: ['+', '(', '|', '\\', ']', '^'] })] })?.headingStyles[0]?.separators).toHaveLength(6);
    const hostile = readHeadingHints({ headingStyles: [style({ keyword: 'X', separators: ['+', '(', '|', '\\', ']', '^'] })] });
    expect((await parseScreenplay(HINDI, hostile === null ? {} : { headingHints: hostile })).scenes).toEqual([]);
  });

  it('caps every list and every length', () => {
    const hints = readHeadingHints({
      language: 'x'.repeat(500), headingStyles: Array.from({ length: 50 }, () => style({ keyword: 'A' })),
      intWords: ['y'.repeat(500), 'line\nbreak\u0007', ...Array.from({ length: 500 }, (_, i) => `W${i}`)], extWords: 'no', timeOfDayWords: [{ word: 'Z', meaning: 'NOON' }],
    });
    expect(hints?.language).toBe('');
    expect(hints?.headingStyles).toHaveLength(6);
    expect(hints?.intWords.length).toBeLessThanOrEqual(30);
    expect(hints?.intWords.some((w) => w.length > 30 || w.includes('\n'))).toBe(false);
    expect([hints?.extWords, hints?.timeOfDayWords]).toEqual([[], []]);
    for (const bad of [null, 'x', [], {}, { headingStyles: [] }, { headingStyles: [{ keyword: 7 }] }]) expect(readHeadingHints(bad)).toBeNull();
  });

  it('the same split, or one made of something else, is not better than a real one', async () => {
    const source = Array.from({ length: 4 }, (_, i) =>
      `INT. WAR ROOM ${i} - NIGHT\n\nVESNA waits by the map.\n\nNOTE ${i}\n\nShe folds it.\n\n${' '.repeat(22)}VESNA\n${' '.repeat(10)}Not yet.\n`).join('\n');
    for (const keyword of ['INT', 'NOTE']) {
      const { first, second, better } = await split(source, (f) => ({
        ...hindi(f), headingStyles: [style({ keyword, numberPosition: keyword === 'INT' ? 'none' : 'after_keyword', exampleLineIds: idsOf(f, keyword) })],
      }));
      expect(first.scenes).toHaveLength(4);
      expect(second?.scenes).toHaveLength(4);
      expect(better).toBe(false);
    }
  });
});

describe('without hints nothing moves', () => {
  it('hints that match no line leave every fixture exactly as it was, and never touch a declared format', async () => {
    const files = ['corpus/scripts', 'synthetic']
      .flatMap((dir) => readdirSync(join(HERE, dir), { recursive: true, encoding: 'utf8' }).map((f) => join(HERE, dir, f)))
      .filter((f) => /\.(txt|fdx|fountain)$/.test(f));
    expect(files.length).toBeGreaterThan(50);
    const nothing = readHeadingHints({ headingStyles: [style({ keyword: 'ZZZQ', numberPosition: 'after_keyword' })] });
    const strip = (r: ParseResult): object => ({ ...r, stats: { ...r.stats, parseMs: 0 } });
    let compared = 0;
    for (const file of files) {
      const bytes = readFileSync(file);
      const plain = await parseScreenplay(bytes).catch(() => null);
      if (plain === null) continue;
      expect(strip(await parseScreenplay(bytes, nothing === null ? {} : { headingHints: nothing }))).toEqual(strip(plain));
      compared += 1;
    }
    expect(compared).toBeGreaterThan(50);
  });
});
