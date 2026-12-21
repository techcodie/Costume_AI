/**
 * Indic PDF text in drawn order is put back in Unicode order (src/extract/drawn-order.ts).
 *
 * Two halves. Built strings pin each script rule, the document-wide decision
 * and its tie. The synthetic Indic scripts pin the whole: each PDF is drawn
 * from the same pages as its text file, so their lines must be the same
 * multiset — compared as a sorted whole, never line against line, because a
 * screenplay repeats its own text and no line identifies anything.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { extractPdf } from '../src/extract/pdf.js';
import { toUnicodeOrder } from '../src/extract/drawn-order.js';
import { withDisabled } from '../src/mutation.js';

const SYNTHETIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'synthetic');

describe('toUnicodeOrder: Devanagari', () => {
  it('moves a pre-base sign drawn first back after its consonant cluster', () => {
    // A word-initial ि is impossible in Unicode order: the document is in drawn order.
    expect(toUnicodeOrder(['िकसने िलखी?', 'रुिक्मणी'])).toEqual(['किसने लिखी?', 'रुक्मिणी']);
  });

  it('keeps a nukta with its consonant', () => {
    expect(toUnicodeOrder(['िफ़र से'])).toEqual(['फ़िर से']);
  });

  it('moves a reph drawn after its syllable back before the consonant it sits on', () => {
    // र् before a vowel letter is impossible in Unicode order; after a sign it is how a reph is drawn.
    expect(toUnicodeOrder(['सगेर्ई', 'दजीर् ने कुतार् िसला'])).toEqual(['सर्गेई', 'दर्जी ने कुर्ता सिला']);
  });

  it('leaves text already in Unicode order as it is', () => {
    const typed = ['किसने लिखी?', 'सर्गेई', 'रवि ने कहा कि', 'दर्जी ने कुर्ता सिला'];
    expect(toUnicodeOrder(typed)).toEqual(typed);
  });

  it('changes nothing on a tie: one sign impossible each way', () => {
    // िकसने is impossible typed, रवि (a word-final ि) is impossible drawn.
    const tie = ['िकसने', 'रवि'];
    expect(toUnicodeOrder(tie)).toEqual(tie);
  });

  it('leaves an eyelash ra (र्‍, with a joiner) alone', () => {
    const eyelash = ['र्‍य'];
    expect(toUnicodeOrder(eyelash)).toEqual(eyelash);
  });

  it('changes nothing when pdf:indic-drawn-order is off', async () => {
    const drawn = ['िकसने िलखी?', 'सगेर्ई'];
    expect(await withDisabled('pdf:indic-drawn-order', () => toUnicodeOrder(drawn))).toEqual(drawn);
  });
});

describe('toUnicodeOrder: two-part signs', () => {
  it('joins a two-part sign typed as its parts once the first part is moved back (Bengali)', () => {
    // ে + ক + া is কো drawn: the first part left of the consonant, the second right of it.
    expect(toUnicodeOrder(['েকান', 'িদন'])).toEqual(['কোন', 'দিন']);
  });

  it('reads a two-part sign drawn as two glyphs, its text on the first, by where its second part is (Malayalam)', () => {
    // ൊ ക ാ: the whole sign's text on the first glyph and its second part's
    // glyph after the consonant — the sign. ൊ വ with no ാ after: a two-part
    // sign is drawn around its cluster, so only its first part was drawn.
    expect(toUnicodeOrder(['ൊകാണ്ട്', 'ൊവള്ള'])).toEqual(['കൊണ്ട്', 'വെള്ള']);
  });

  it('leaves a two-part sign already after its consonant alone (Malayalam)', () => {
    expect(toUnicodeOrder(['വൊള്ള', 'കൊണ്ട്'])).toEqual(['വൊള്ള', 'കൊണ്ട്']);
  });
});

describe('toUnicodeOrder: Telugu subjoined consonants', () => {
  it('puts a consonant drawn below the cluster back before the vowel sign', () => {
    // A vowel sign, or a second virama, followed by a virama is impossible in Unicode order.
    expect(toUnicodeOrder(['లక్షి్మ'])).toEqual(['లక్ష్మి']);
    expect(toUnicodeOrder(['జీన్్స'])).toEqual(['జీన్స్']);
  });

  it('leaves a typed conjunct alone', () => {
    const typed = ['లక్ష్మి', 'స్త్రీ'];
    expect(toUnicodeOrder(typed)).toEqual(typed);
  });
});

/** Non-blank lines, page numbers (`2.`) left out, sorted: a multiset to compare whole. */
function multiset(texts: readonly string[]): string[] {
  return texts
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter((t) => t !== '' && !/^\d+\.$/.test(t))
    .sort();
}

async function pdfAndText(id: string): Promise<{ pdf: () => Promise<string[]>; txt: string[] }> {
  const dir = path.join(SYNTHETIC, id);
  const bytes = new Uint8Array(await readFile(path.join(dir, 'script.pdf')));
  const txt = multiset((await readFile(path.join(dir, 'script.txt'), 'utf8')).split('\n'));
  return { pdf: async () => multiset((await extractPdf(bytes)).lines.map((l) => l.text)), txt };
}

describe('the synthetic Indic PDFs read as their text files', () => {
  // Each drawn by pdfkit, which writes glyphs in drawn order. Measured
  // 2026-12-21: every one differs from its text file with the rule off.
  const drawnOrder = [
    'p-hindi-devanagari',
    'p2-hindi-devanagari-english-slugs',
    'zt-marathi-dialogue',
    'zr-punjabi-dialogue',
    'q-tamil-dialogue',
    'zf-malayalam-dialogue',
    'ze-telugu-dialogue',
  ];

  for (const id of drawnOrder) {
    it(`${id}: the same lines, and not without the rule`, async () => {
      const { pdf, txt } = await pdfAndText(id);
      expect(txt.length).toBeGreaterThan(0);
      expect(await pdf()).toEqual(txt);
      expect(await withDisabled('pdf:indic-drawn-order', pdf)).not.toEqual(txt);
    });
  }

  // Latin-script and legacy-font PDFs: the rule finds nothing to undo.
  for (const id of ['j-indian-short-a4', 'zz-hindi-legacy-font']) {
    it(`${id}: unchanged by the rule`, async () => {
      const { pdf, txt } = await pdfAndText(id);
      expect(txt.length).toBeGreaterThan(0);
      expect(await pdf()).toEqual(txt);
      expect(await withDisabled('pdf:indic-drawn-order', pdf)).toEqual(txt);
    });
  }
});
