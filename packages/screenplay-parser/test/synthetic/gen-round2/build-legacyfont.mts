/**
 * Family zz: a Hindi short typed in a LEGACY HINDI FONT (script-zz.ts).
 *
 *   zz-hindi-legacy-font                 every line Hindi, headings too       pdf, txt
 *   zz2-hindi-legacy-font-english-slugs  English sluglines over Hindi lines   pdf, txt
 *
 * A legacy Hindi font (Kruti Dev is the best-known) predates Unicode Hindi. It
 * draws Devanagari glyphs at LATIN character codes, so a writer who types in
 * it is storing Latin letters, and the text layer of the file they export is
 * Latin letters: का is stored as `dk`, है। as `gSA`, मीना as `ehuk`. On paper
 * the page is ordinary Hindi.
 *
 * `legacyHindi` below applies a Kruti Dev-style keyboard table for exactly the
 * characters script-zz uses and throws on anything else, so no Devanagari can
 * leak through unencoded. Its exactness does not change what is tested: the
 * parser has no such table, so any Latin stand-in reads the same to it.
 *
 * Both files carry the letters the way such a file's text layer holds them.
 * The PDF draws them in Courier, so a person opening it sees what the parser
 * reads; a real file draws the same codes as Devanagari through its font. The
 * truth is what a reader of the real file sees on paper.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZZ2_SCENES, ZZ_SCENES } from './script-zz.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zz-hindi-legacy-font', 'zz2-hindi-legacy-font-english-slugs'];

const HALANT = '्';
const NUKTA = '़';
const I_SIGN = 'ि';

/** A consonant with its vowel bar: the form that ends a syllable. */
const FULL = new Map<string, string>([
  ['क', 'd'], ['ख', '[k'], ['ग', 'x'], ['घ', '?k'], ['च', 'p'], ['छ', 'N'], ['ज', 't'], ['झ', '>'],
  ['ट', 'V'], ['ठ', 'B'], ['ड', 'M'], ['ढ', '<'], ['ण', '.k'], ['त', 'r'], ['थ', 'Fk'], ['द', 'n'],
  ['ध', '/k'], ['न', 'u'], ['प', 'i'], ['फ', 'Q'], ['ब', 'c'], ['भ', 'Hk'], ['म', 'e'], ['य', ';'],
  ['र', 'j'], ['ल', 'y'], ['व', 'o'], ['श', "'k"], ['ष', '"k'], ['स', 'l'], ['ह', 'g'],
  [`ड${NUKTA}`, 'M+'], [`ढ${NUKTA}`, '<+'],
]);

/** A consonant without its bar, as it joins the next one in a conjunct. */
const HALF = new Map<string, string>([
  ['क', 'D'], ['ग', 'X'], ['च', 'P'], ['ज', 'T'], ['त', 'R'], ['न', 'U'], ['प', 'I'], ['ब', 'C'],
  ['म', 'E'], ['ल', 'Y'], ['व', 'O'], ['श', "'"], ['स', 'L'],
]);

const VOWEL = new Map<string, string>([
  ['अ', 'v'], ['आ', 'vk'], ['इ', 'b'], ['ई', 'bZ'], ['उ', 'm'], ['ऊ', 'Å'], ['ए', ','], ['ऐ', ',s'],
  ['ओ', 'vks'], ['औ', 'vkS'],
]);

/** Vowel signs and nasal marks, typed after the syllable (ि is the exception). */
const SIGN = new Map<string, string>([
  ['ा', 'k'], ['ी', 'h'], ['ु', 'q'], ['ू', 'w'], ['ृ', '`'], ['े', 's'], ['ै', 'S'], ['ो', 'ks'],
  ['ौ', 'kS'], ['ं', 'a'], ['ँ', '¡'], [I_SIGN, 'f'],
]);

const OTHER = new Map<string, string>([[' ', ' '], ['।', 'A'], [',', ']'], ['-', '&'], ['!', '!']]);

/** Hindi as a legacy-font file sosike it. Throws on a character the table does not cover. */
export function legacyHindi(text: string): string {
  const cs = [...text.normalize('NFD')];
  let out = '';
  let i = 0;
  const fail = (what: string): never => {
    throw new Error(`legacyHindi: no mapping for ${what} in "${text}"`);
  };
  while (i < cs.length) {
    const c = cs[i] ?? '';
    const vowel = VOWEL.get(c);
    if (vowel !== undefined) {
      out += vowel;
      i += 1;
      while (cs[i] === 'ं' || cs[i] === 'ँ') {
        out += SIGN.get(cs[i] ?? '') ?? fail(cs[i] ?? '');
        i += 1;
      }
      continue;
    }
    if (FULL.has(c)) {
      // One syllable: consonants joined by halants, then its signs.
      const letters: string[] = [];
      for (;;) {
        let letter = cs[i] ?? '';
        if (!FULL.has(letter)) fail(letter);
        i += 1;
        if (cs[i] === NUKTA) {
          letter += NUKTA;
          i += 1;
        }
        letters.push(letter);
        if (cs[i] === HALANT && FULL.has(cs[i + 1] ?? '')) {
          i += 1;
          continue;
        }
        break;
      }
      const signs: string[] = [];
      while (i < cs.length && SIGN.has(cs[i] ?? '')) {
        signs.push(cs[i] ?? '');
        i += 1;
      }
      let body = letters
        .map((l, k) => (k === letters.length - 1 ? FULL.get(l) : HALF.get(l)) ?? fail(l))
        .join('');
      // दृ is one key of its own.
      if (letters.length === 1 && letters[0] === 'द' && signs[0] === 'ृ') {
        body = '–';
        signs.shift();
      }
      // ि is typed BEFORE the syllable it follows in Unicode.
      const iSign = signs.includes(I_SIGN);
      out += (iSign ? 'f' : '') + body + signs.filter((s) => s !== I_SIGN).map((s) => SIGN.get(s) ?? fail(s)).join('');
      continue;
    }
    const other = OTHER.get(c) ?? (/[0-9]/.test(c) ? c : undefined);
    if (other === undefined) fail(c);
    out += other ?? '';
    i += 1;
  }
  return out;
}

function encode(b: Block, keepHeadings: boolean): Block {
  switch (b.kind) {
    case 'heading':
      return keepHeadings ? b : { kind: 'heading', text: legacyHindi(b.text) };
    case 'action':
      return { kind: 'action', text: legacyHindi(b.text) };
    case 'dialogue':
      return {
        kind: 'dialogue',
        cue: legacyHindi(b.cue),
        ext: b.ext,
        parts: b.parts.map((p) => (typeof p === 'string' ? legacyHindi(p) : { paren: legacyHindi(p.paren) })),
      };
    default:
      throw new Error(`zz: no ${b.kind} blocks expected`);
  }
}

async function one(id: string, scenesIn: AuthoredScene[], keepHeadings: boolean, kind: string, notes: string): Promise<void> {
  const plain = scenesIn.flatMap((s) => s.blocks);
  const blocks = plain.map((b) => encode(b, keepHeadings));
  const opts = { linesPerPage: 55, pageNumbers: 'top-right' as const };
  const text = pagesToText(paginate(blocks, opts));
  if (/[ऀ-ॿ]/u.test(text)) throw new Error(`${id}: Devanagari left in the legacy-font text`);
  const d = path.join(ROOT, id);
  await mkdir(d, { recursive: true });
  await writeFile(path.join(d, 'script.txt'), text);
  await renderTextToPdf(text, path.join(d, 'script.pdf'));
  const scenes = scenesIn.map(sceneTruth);
  const t: TruthFile = { id, kind, screenplay: true, formats: ['pdf', 'txt'], notes, scenes };
  await writeTruth(ROOT, t);
  // The truth is checked against the page a reader sees: the same blocks before encoding.
  const seen = pagesToText(paginate(plain, opts));
  const cue = legacyHindi('मीना');
  report(id, checkPrinted(t, seen), `${scenes.length} scenes; the cue मीना is stored as "${cue}"`);
}

export async function build(only: Set<string> | null): Promise<void> {
  const common =
    'A LEGACY HINDI FONT (Kruti Dev is the best-known) draws Devanagari at Latin character codes, so the text layer of a ' +
    'file typed in one holds Latin letters: का is stored as `dk`, है। as `gSA`, मीना as `ehuk`. The encoding follows a ' +
    'Kruti Dev-style keyboard table for the characters this script uses (gen-round2/build-legacyfont.mts); its exactness ' +
    'does not change the test, because the parser has no such table. The txt and the PDF hold the letters as such a ' +
    "file's text layer does; the PDF draws them in Courier, so a person opening it sees what the parser reads, where a " +
    'real file draws the same codes as Devanagari. The truth is what a reader of the real file sees on paper. There is no ' +
    'ParseError code for a text layer in an unknown encoding, so the truth names no refusal: what the parser should do ' +
    '(refuse, or warn that the text is not readable) is a question for its owners, and the checker grades the parse it gives.';
  if (only === null || only.has('zz-hindi-legacy-font')) {
    await one(
      'zz-hindi-legacy-font',
      ZZ_SCENES,
      false,
      'Hindi family short typed in a legacy Hindi font, headings in Hindi',
      'मीना की साड़ी (Meena\'s sari): six scenes of an invented Hindi family short in screenplay columns, every line in ' +
        'Hindi, headings in the p-hindi-devanagari form `दृश्य 1 - अंदर - <जगह> - <समय>` (a convention assumed, not ' +
        'confirmed). ' + common,
    );
  }
  if (only === null || only.has('zz2-hindi-legacy-font-english-slugs')) {
    await one(
      'zz2-hindi-legacy-font-english-slugs',
      ZZ2_SCENES,
      true,
      'Hindi family short, English sluglines over Hindi typed in a legacy font',
      'The six scenes of zz-hindi-legacy-font with ENGLISH sluglines (`INT. KITCHEN - NIGHT`) typed in an ordinary font ' +
        'over Hindi cues, action and dialogue typed in the legacy font: the writer switches font to switch language, as ' +
        'the writer of p2 switches script. So the sluglines are readable and every cue is lower-case Latin. ' + common,
    );
  }
}
