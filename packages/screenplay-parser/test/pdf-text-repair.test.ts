/**
 * Garbled PDF text, repaired from the file itself (src/extract/pdf-text-repair.ts).
 *
 * The PDFs in garbled/ hold made-up sentences, drawn by garbled/make.py and
 * chrome.mjs the way exporters that garble text draw them. Words are counted,
 * with repeats: how many of the typed words the extracted text does not have.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { extractPdf, type PdfExtraction } from '../src/extract/pdf.js';
import { FontTables } from '../src/extract/font-tables.js';
import { looksGarbled, TextRepair } from '../src/extract/pdf-text-repair.js';
import { appendObjects, PdfObjects, writeValue } from '../src/extract/pdf-objects.js';
import {
  hintsFromProposal, isClearlyBetterSplit, mergeHeadingHints, missedHeadings, readHeadingHints, skippedSceneNumbers, type HeadingHints,
} from '../src/heading-hints.js';
import { parseScreenplay } from '../src/parse.js';
import type { ClassifiedLine, ParseResult } from '../src/types.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'garbled');
const pdf = async (name: string): Promise<Uint8Array> => new Uint8Array(await readFile(path.join(DIR, `${name}.pdf`)));
const TEXTS = JSON.parse(await readFile(path.join(DIR, 'texts.json'), 'utf8')) as Record<string, string[]>;

const words = (text: string): string[] =>
  text.split(/\s+/).map((w) => w.normalize('NFC').replace(/[\u200c\u200d]/g, '').replace(/^[.,]+|[.,]+$/g, '')).filter((w) => w !== '');
const textOf = (e: PdfExtraction): string => e.lines.map((l) => l.text).join('\n');

/** Typed words the text lacks, and words in it that nobody typed and nothing marks as broken. */
function compare(typed: readonly string[], text: string): { broken: number; invented: string[] } {
  const have = words(text);
  let broken = 0;
  for (const word of words(typed.join(' '))) {
    const at = have.indexOf(word);
    if (at < 0) broken += 1;
    else have.splice(at, 1);
  }
  return { broken, invented: have.filter((w) => !w.includes('\ufffd')) };
}

async function read(name: string): Promise<{ extraction: PdfExtraction; codes: string[] }> {
  const codes: string[] = [];
  const extraction = await extractPdf(await pdf(name), { onWarning: (w) => codes.push(w.code) });
  return { extraction, codes };
}

describe('text repaired from the fonts of the PDF', () => {
  // [file, words typed, words broken as the file gives them (null: refused as unreadable), words broken after]
  it.each<[string, number, number | null, number]>([
    ['devanagari', 41, 22, 1],
    // Its font draws many conjuncts as two loose halves, and no one half has a text.
    ['bengali', 32, 17, 5],
    ['tamil', 18, 16, 0],
    ['telugu', 16, 16, 0],
    ['thai', 19, 8, 0],
    ['hebrew', 25, null, 0],
    ['chinese', 23, null, 0],
    ['japanese', 15, 15, 0],
    ['korean', 18, null, 0],
    ['cyrillic', 25, null, 0],
    ['accented-latin', 30, null, 0],
    ['arabic-whole-letters', 22, 22, 0],
    ['devanagari-chrome', 41, 17, 0],
    ['telugu-chrome', 16, 9, 0],
  ])('%s', async (name, count, before, after) => {
    const typed = TEXTS[name.replace(/-(chrome|whole-letters)$/, '')] ?? [];
    expect(words(typed.join(' '))).toHaveLength(count);

    const { extraction, codes } = await read(name);
    const { unrepaired } = extraction;
    expect(unrepaired === undefined ? null : compare(typed, textOf(unrepaired)).broken).toBe(before);
    // Whatever is still broken shows it. No word nobody typed is passed off as one.
    expect(compare(typed, textOf(extraction))).toEqual({ broken: after, invented: [] });
    expect(codes).toEqual(after === 0 ? ['garbled_text_repaired'] : ['garbled_text_repaired', 'garbled_text_left']);
  });

  it('puts the letters of a joined Arabic shape in reading order', async () => {
    const { extraction } = await read('arabic-complete-map');
    const typed = (TEXTS['arabic'] ?? []).slice(1);
    // // Lam-alef is one shape: as the file gives it, للطلاب reads للطالب, a word too.
    expect(compare(typed, textOf(extraction.unrepaired ?? extraction)).broken).toBe(2);
    expect(compare(typed, textOf(extraction))).toEqual({ broken: 0, invented: [] });
  });
});

describe('text that cannot be repaired', () => {
  // arabic: a font that draws the dots apart from the letters. one-loose-letter:
  // // every glyph but one is certain. shared-shape: a first letter that is Arabic
  // // yeh or Persian yeh, and only what was typed can say which.
  it.each(['arabic', 'arabic-one-loose-letter', 'arabic-shared-shape'])('leaves %s as the file gives it, whole, and says so', async (name) => {
    const { extraction, codes } = await read(name);
    expect(extraction.unrepaired).toBeUndefined();
    expect(textOf(extraction)).not.toContain('\ufffd');
    expect(textOf(extraction)).not.toMatch(/[\u064a\u06cc]\u0628/);
    expect(compare(TEXTS['arabic'] ?? [], textOf(extraction)).broken).toBe(22);
    expect(codes).toEqual(['garbled_text_left']);
  });

  it('says so when a font\'s letters are mapped to private numbers and nothing explains them', async () => {
    const { extraction, codes } = await read('accented-latin-private-use');
    expect(extraction.unrepaired).toBeUndefined();
    expect(compare((TEXTS['accented-latin'] ?? []).slice(0, 2), textOf(extraction)).broken).toBeGreaterThan(10);
    expect(codes).toEqual(['garbled_text_left']);
  });

  it('does not put Arabic together from labels: that file is refused, as it always was', async () => {
    await expect(read('arabic-chrome')).rejects.toMatchObject({ code: 'SCANNED_PDF_NO_TEXT_LAYER' });
  });

  it.each(['devanagari-no-tables', 'bengali-no-tables'])('keeps the text of %s when the holes would have it refused', async (name) => {
    const { extraction, codes } = await read(name);
    expect(extraction.unrepaired).toBeUndefined();
    expect(textOf(extraction)).not.toContain('\ufffd');
    expect(codes).toEqual(['garbled_text_left']);
  });

  it('keeps the text as it is when the font file is damaged', async () => {
    const bytes = await pdf('devanagari');
    const asGiven = (await extractPdf(bytes)).unrepaired;
    const at = new TextDecoder('latin1').decode(bytes).indexOf('/Length1');
    const damaged = Uint8Array.from(bytes).fill(0x20, at + 200, at + 2000);
    const extraction = await extractPdf(damaged);
    expect(textOf(extraction)).toBe(textOf(asGiven ?? extraction));
    expect(asGiven).toBeDefined();
    expect(extraction.unrepaired).toBeUndefined();
    expect(TextRepair.open(new TextEncoder().encode('%PDF-1.7 << << [ ( not a pdf'), '')?.patched()).toBeNull();
  });
});

describe('a font table built to be slow', () => {
  it('is given up on', () => {
    // A cmap of 200 groups, each claiming every character there is.
    const bytes = new DataView(new ArrayBuffer(28 + 12 + 16 + 200 * 12));
    bytes.setUint16(4, 1);
    [...'cmap'].forEach((c, i) => { bytes.setUint8(12 + i, c.charCodeAt(0)); });
    bytes.setUint32(20, 28);
    bytes.setUint16(30, 1);
    bytes.setUint16(32, 3);
    bytes.setUint16(34, 10);
    bytes.setUint32(36, 12);
    bytes.setUint16(40, 12);
    bytes.setUint32(52, 200);
    for (let i = 0; i < 200; i += 1) bytes.setUint32(56 + 12 * i + 4, 0x10ffff);
    expect(() => new FontTables(new Uint8Array(bytes.buffer)).characters()).toThrow('too large');
  });
});

describe('what is called garbled', () => {
  const lines = (...texts: string[]): ClassifiedLine[] => texts.map((text) => ({ text }) as ClassifiedLine);

  it('is not a line that mixes languages', () => {
    expect(looksGarbled(lines(
      'मीना ने CCTV footage देखी।', 'INT. कार्यालय - NIGHT', 'script-वाला file भेजो', 'NRIयों का group',
      'ミナはドアを閉めた。WAR ROOM へ', '그는 file을 열었다', 'أغلقت مريم laptop الباب', 'Мина открыла Excel-файл', '5वीं मंज़िल',
      'café, naïve, Žižek', '\uf0b7 a bullet from a symbol font', 'మీనా OKగా ఉంది',
    ))).toBe(false);
  });

  it('is letters of another script inside words, private-use characters, and drawn shapes for Arabic letters', () => {
    expect(looksGarbled(lines('काया\u0113लय कार\u0119याल राU\u0924े मा\u011bन'))).toBe(true);
    expect(looksGarbled(lines('wo\ue001rd ano\ue002ther thi\ue003rd'))).toBe(true);
    expect(looksGarbled(lines('\ufeed\ufed7\ufe8e\ufedd \ufeed\ufed7\ufe8e\ufedd \ufeed\ufed7\ufe8e\ufedd'))).toBe(true);
  });
});

describe('the text a PDF states for a run of glyphs', () => {
  const content = '/Span<</ActualText(caf\\351 \\(1\\))>>BDC EMC /P/MC0 BDC EMC /Span<</Lang(en)/ActualText<FEFF0930094D0925093F>>>BDC EMC';
  const file = new TextEncoder().encode(
    `%PDF-1.4\n1 0 obj\n<</Pages 2 0 R>>\nendobj\n2 0 obj\n<</Kids[3 0 R]>>\nendobj\n3 0 obj\n<</Contents 4 0 R>>\nendobj\n`
    + `4 0 obj\n<</Length ${content.length}>>\nstream\n${content}\nendstream\nendobj\ntrailer\n<</Root 1 0 R>>`);
  const text = (str: string, x: number, width: number): { str: string; width: number; height: number; transform: number[] } =>
    ({ str, width, height: 12, transform: [12, 0, 0, 12, x, 700] });
  const begin = { type: 'beginMarkedContentProps' };
  const end = { type: 'endMarkedContent' };
  const apply = (third: string): unknown[] => TextRepair.open(file, '')?.apply([[
    begin, text('caf\u00e9 (1)', 10, 40), end, begin, text('plain', 60, 30), end,
    begin, text(third, 100, 9), end, text('\u092f\u094b\u0902', 111, 10), text(' ', 121, 4), text('\u0915\u094b', 128, 10),
  ]])[0] ?? [];

  it('replaces what the glyphs spelled, and joins the run to the rest of its word', () => {
    expect(apply('\u0925\ufffd')).toEqual([
      text('caf\u00e9 (1)', 10, 40), text('plain', 60, 30),
      // Eleven points to the next run and no space printed: one word.
      text('\u0930\u094d\u0925\u093f', 100, 11), text('\u092f\u094b\u0902', 111, 10), text(' ', 121, 4), text('\u0915\u094b', 128, 10),
    ]);
  });

  it('is left alone where no run is spelled wrongly', () => {
    expect(apply('\u0925\u093f')).toContainEqual(text('\u0925\u093f', 100, 9));
  });
});

describe('a file with objects added', () => {
  it('keeps an object\'s generation and points back to the original cross-reference', () => {
    const original = new TextEncoder().encode(
      '%PDF-1.4\n1 1 obj\n<</Type/Catalog/Name(a \\) b)/Kids[2 0 R 3]>>\nendobj\nxref\ntrailer\n<</Root 1 1 R/Size 4>>\nstartxref\n77\n%%EOF');
    const before = new PdfObjects(original);
    const [root] = [...before.dictionaries()];
    expect(root).toMatchObject({ num: 1, gen: 1 });
    if (root === undefined) return;
    expect(writeValue(root.dict)).toBe('<</Type /Catalog /Name (a \\) b) /Kids [2 0 R 3]>>');
    const after = appendObjects(before, [{ num: 1, gen: 1, body: '<</Type/Catalog/New true>>' }]);
    const text = new TextDecoder('latin1').decode(after);
    expect(text.startsWith(new TextDecoder('latin1').decode(original))).toBe(true);
    expect(text).toContain('/Root 1 1 R/Prev 77');
    const at = Number(/xref\n1 1\n(\d{10}) 00001 n/.exec(text)?.[1]);
    expect(text.slice(at, at + 7)).toBe('1 1 obj');
    expect([...new PdfObjects(after).dictionaries()][0]?.dict.get('New')).toBe(true);
  });
});

describe('a script whose text was repaired', () => {
  const HINTS = {
    version: 1, language: 'Hindi',
    headingStyles: [{ keyword: 'दृश्य', numberPosition: 'after_keyword', digitSystem: 'ascii', separators: ['-'] }],
    intWords: ['अंदर'], extWords: ['बाहर'],
    timeOfDayWords: [{ word: 'दिन', meaning: 'DAY' }, { word: 'रात्रि', meaning: 'NIGHT' }],
  };

  it('has its headings, cast, scene text and searchable text in repaired words', async () => {
    const result = await parseScreenplay(await pdf('hindi-script'), { headingHints: read1(HINTS) });
    expect(result.scenes).toHaveLength(10);
    expect(result.scenes[0]).toMatchObject({ slug: 'कार्यालय - अंदर - दिन', intExt: 'INT', timeOfDay: 'DAY', location: 'कार्यालय' });
    expect(result.characters.map((c) => c.normalized).sort()).toEqual(['मीना', 'विक्रम']);
    expect(result.scenes.some((s) => s.body.includes('चिट्ठी'))).toBe(true);
    expect(result.normalizedText).toContain('चिट्ठी');
    expect(result.normalizedText).not.toMatch(/[\u0100-\u017f]/);
  });

  it('takes two Hindi notes on a row for two speakers only when each has a speech', async () => {
    const { lines } = await parseScreenplay(await pdf('hindi-script'), { headingHints: read1(HINTS) });
    const [note] = lines.filter((l) => l.text === 'पुराना चश्मा');
    expect(note).toMatchObject({ type: 'action', dualGroupId: null });
    const dual = lines.filter((l) => l.dualGroupId !== null);
    expect(dual.map((l) => [l.column, l.type, l.text])).toEqual([
      ['left', 'character', 'मीना'], ['right', 'character', 'विक्रम'],
      ['left', 'dialogue', 'मत जाओ, रुको।'], ['right', 'dialogue', 'मुझे जाना है।'],
    ]);
  });

  it('is split the same by hints that were saved from its garbled text', async () => {
    const bytes = await pdf('hindi-script');
    const { unrepaired } = await extractPdf(bytes);
    // The heading as it used to be read, and the words a model would have copied from it.
    const garbled = unrepaired?.lines.map((l) => l.text.split(' - ')).filter((parts) => parts.length === 4) ?? [];
    expect(garbled).toHaveLength(10);
    const saved = {
      ...HINTS,
      headingStyles: HINTS.headingStyles.map((s) => ({ ...s, keyword: garbled[0]?.[0]?.replace(/\s\d+$/, '') })),
      timeOfDayWords: [{ word: garbled[0]?.[3], meaning: 'DAY' }, { word: garbled[2]?.[3], meaning: 'NIGHT' }],
    };
    expect(saved.headingStyles[0]?.keyword).not.toBe('दृश्य');

    const clean = await parseScreenplay(bytes, { headingHints: read1(HINTS) });
    const result = await parseScreenplay(bytes, { headingHints: read1(saved) });
    expect(clean.scenes.map((s) => s.timeOfDay)).toEqual(['DAY', 'DAY', 'NIGHT', 'DAY', 'DAY', 'NIGHT', 'DAY', 'DAY', 'NIGHT', 'DAY']);
    expect(result.scenes).toEqual(clean.scenes);
  });

  it('takes a hinted split that finds any more scenes than its own', async () => {
    const bytes = await pdf('hindi-script');
    const hinted = await parseScreenplay(bytes, { headingHints: read1(HINTS) });
    const rows = hinted.scenes.slice(0, 9).map((s) => ({ ...s, boundaryRuleId: 'slug.numbered.v1' }));
    const own = { ...hinted, scenes: rows };
    expect(isClearlyBetterSplit(own, hinted)).toBe(true);
    expect(isClearlyBetterSplit({ ...own, warnings: [] }, hinted)).toBe(false);
    expect(isClearlyBetterSplit(hinted, hinted)).toBe(false);
  });

  it('names the headings a hint left out by the numbers it skipped, and only where it skipped them', async () => {
    const bytes = await pdf('hindi-script-two-ways');
    const [byKeyword] = HINTS.headingStyles;
    const oneWay = await parseScreenplay(bytes, { headingHints: read1({ ...HINTS, headingStyles: [byKeyword] }) });
    expect(oneWay.scenes.map((s) => s.displayNumber)).toEqual(['1', '2', '3', '4', '8', '9']);
    expect(missedHeadings(oneWay).map((l) => l.text.split('.')[0])).toEqual(['5', '6', '7', '10']);
    // One warning a number, each with its page: the reader has to find them.
    const skipped = (result: ParseResult) => result.warnings.filter((w) => w.code === 'skipped_scene_numbers');
    expect(skipped(oneWay).map((w) => /^Scene (\d+) is numbered/.exec(w.message)?.[1])).toEqual(['5', '6', '7', '10']);
    expect(skipped(oneWay).every((w) => w.severity === 'warn' && oneWay.lines.some((l) => l.page === w.page && l.text.startsWith(`${/\d+/.exec(w.message)?.[0] ?? ''}. `)))).toBe(true);

    const bothWays = mergeHeadingHints(read1(HINTS), read1({ ...HINTS, headingStyles: [{ ...byKeyword, keyword: '', numberPosition: 'before_keyword' }] }));
    const whole = await parseScreenplay(bytes, { headingHints: bothWays });
    expect(whole.scenes).toHaveLength(10);
    expect(missedHeadings(whole)).toEqual([]);
    expect(skipped(whole)).toEqual([]);

    // An episode that starts again at 1 skips nothing, and a number already passed is not one that is missing.
    const numbers = (...n: string[]) => missedHeadings({ ...oneWay, scenes: oneWay.scenes.map((s, i) => ({ ...s, displayNumber: n[i] ?? null })) })
      .map((l) => l.text.split('.')[0]);
    expect(numbers('5', '6', '7', '8', '1', '12')).toEqual([]);
    expect(numbers('1', '2', '3', '4', '3', '4')).toEqual(['5', '6', '7', '10']);
    expect(numbers()).toEqual([]);

    // A hole no line explains is named beside the ones that do, a jump of hundreds is a misreading, and
    // without any such line a script that leaves a number out itself is not accused of anything.
    const holes = (lines: ParseResult['lines'], ...n: string[]) => skippedSceneNumbers({
      ...oneWay, lines, scenes: oneWay.scenes.map((s, i) => ({ ...s, displayNumber: n[i] ?? null })),
    }).map((s) => s.number);
    expect(holes(oneWay.lines, '1', '3', '4', '4', '8', '9')).toEqual([2, 5, 6, 7, 10]);
    expect(holes(oneWay.lines, '1', '2', '3', '4', '900', '901')).toEqual([5, 6, 7]);
    expect(holes(oneWay.lines.map((l) => (/^\d+\. /.test(l.text) ? { ...l, text: 'VESNA' } : l)), '1', '3', '4', '4', '8', '9')).toEqual([]);
  });

  it('does not take a word for interior or exterior for the word every heading starts with', async () => {
    const bytes = await pdf('hindi-script-two-ways');
    const first = await parseScreenplay(bytes);
    const cited = first.lines.flatMap((l, i) => (/^\d+\. /.test(l.text) ? [i] : []));
    const answer = {
      ...HINTS,
      headingStyles: [...HINTS.headingStyles, ...['अंदर', 'बाहर'].map((keyword) => ({ keyword, numberPosition: 'before_keyword', digitSystem: 'ascii', separators: ['-'] }))]
        .map((s) => ({ ...s, exampleLineIds: [...cited, 0, ...first.lines.keys()].slice(0, 20) })),
    };
    const hints = hintsFromProposal(answer, first, read1(HINTS).timeOfDayWords);
    expect(hints?.headingStyles.map((s) => s.keyword)).toEqual(['दृश्य', '']);
    const { scenes } = await parseScreenplay(bytes, { headingHints: read1(hints) });
    expect(scenes.map((s) => s.intExt)).toEqual(['INT', 'EXT', 'INT', 'EXT', 'INT', 'EXT', 'INT', 'EXT', 'INT', 'EXT']);
    // A file that needed no repair is read as answered.
    expect(hintsFromProposal(answer, { ...first, warnings: [] })?.headingStyles.map((s) => s.keyword)).toEqual(['दृश्य', 'अंदर', 'बाहर']);
  });

  function read1(value: unknown): HeadingHints {
    const hints = readHeadingHints(value);
    if (hints === null) throw new Error('made-up hints were not accepted');
    return hints;
  }
});
