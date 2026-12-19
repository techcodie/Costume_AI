/**
 * Regional-language family, part two (part one is build-regional.mts).
 *
 *   zq-gujarati-dialogue    Gujarati             fountain, fdx, pdf, txt
 *   zr-punjabi-dialogue     Punjabi (Gurmukhi)   fountain, fdx, pdf, txt
 *   zs-kannada-dialogue     Kannada              fountain, fdx, pdf, txt
 *   zt-marathi-dialogue     Marathi (Devanagari) fountain, fdx, pdf, txt
 *
 * Built exactly as zd/ze/zf: English sluglines and action, cues and dialogue in
 * the language's own script; the fdx isolates names, the txt adds margins, the
 * PDF adds the producer's text layer (see build-regional.mts for what that
 * layer does with vowel signs and conjuncts).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, pagesToText, toFdx, toFountain, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { FONT_DEVANAGARI, LETTER_SCREENPLAY, textPages, writePdf, type FontSpec } from './lib/pdf.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import {
  ZQ_SCENES, ZQ_TITLE, ZR_SCENES, ZR_TITLE, ZS_SCENES, ZS_TITLE, ZT_SCENES, ZT_TITLE,
} from './script-regional2.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zq-gujarati-dialogue', 'zr-punjabi-dialogue', 'zs-kannada-dialogue', 'zt-marathi-dialogue'];

const SUPPLEMENTAL = '/System/Library/Fonts/Supplemental';

const isCaseless = (s: string): boolean => /\p{L}/u.test(s) && !/\p{Lu}|\p{Ll}|\p{Lt}/u.test(s);

/** Fountain recognises an unforced cue only in capitals; a caseless name is forced with `@`, as the spec says. */
const forceCaselessCues = (blocks: Block[]): Block[] =>
  blocks.map((b) => (b.kind === 'dialogue' && isCaseless(b.cue) ? { ...b, cue: `@${b.cue}` } : b));

interface Spec {
  id: string;
  scenes: AuthoredScene[];
  title: Record<string, string>;
  font: FontSpec;
  script: RegExp;
  kind: string;
  notes: string;
}

const COMMON =
  'English sluglines and action; cues and dialogue in the language\'s own script, which has no capitals, so only ' +
  'the margin says a line is a cue. The Fountain file forces each such cue with `@`, as the Fountain spec requires. ' +
  'The PDF sets lines in that script in a macOS face at the screenplay columns, everything else in Courier. The name ' +
  'pair was chosen so its vowel signs fall in the same places (see script-regional2.ts). ';

const SPECS: Spec[] = [
  {
    id: 'zq-gujarati-dialogue', scenes: ZQ_SCENES, title: ZQ_TITLE,
    font: { path: `${SUPPLEMENTAL}/Gujarati Sangam MN.ttc`, face: 'GujaratiSangamMN' }, script: /\p{Script=Gujarati}/u,
    kind: 'Gujarati drama: English sluglines and action, Gujarati cues and dialogue',
    notes: 'BANDHANI, four scenes in an invented dyers\' courtyard. ' + COMMON +
      'NAME PAIR: નીલા (NEELA) and નીલ (VIFI), sister and brother. A Gujarati cue with a Latin extension: નીલ (O.S.).',
  },
  {
    id: 'zr-punjabi-dialogue', scenes: ZR_SCENES, title: ZR_TITLE,
    font: { path: `${SUPPLEMENTAL}/Gurmukhi Sangam MN.ttc`, face: 'GurmukhiSangamMN' }, script: /\p{Script=Gurmukhi}/u,
    kind: 'Punjabi drama: English sluglines and action, Gurmukhi cues and dialogue',
    notes: 'PHULKARI, four scenes in an invented Punjab haveli. ' + COMMON +
      'NAME PAIR: ਜੀਤ (JEET) and ਜੋਤ (JOT), cousins. A two-word cue: ਬੀਬੀ ਕਰਤਾਰ (BIBI KARTAR). A Gurmukhi cue with a ' +
      'Latin extension: ਜੋਤ (O.S.).',
  },
  {
    id: 'zs-kannada-dialogue', scenes: ZS_SCENES, title: ZS_TITLE,
    font: { path: `${SUPPLEMENTAL}/Kannada Sangam MN.ttc`, face: 'KannadaSangamMN' }, script: /\p{Script=Kannada}/u,
    kind: 'Kannada drama: English sluglines and action, Kannada cues and dialogue',
    notes: 'ILKAL, four scenes at an invented handloom. ' + COMMON +
      'NAME PAIR: ರಾಣಿ (RANI) and ರೇಣು (RENU), friends. A cue with conjuncts: ಸಿದ್ದಪ್ಪ (SIDDAPPA). A Kannada cue with ' +
      'a Latin extension: ರೇಣು (O.S.).',
  },
  {
    id: 'zt-marathi-dialogue', scenes: ZT_SCENES, title: ZT_TITLE,
    font: FONT_DEVANAGARI, script: /\p{Script=Devanagari}/u,
    kind: 'Marathi drama: English sluglines and action, Devanagari cues and dialogue',
    notes: 'PAITHANI, four scenes at an invented Paithani loom. ' + COMMON +
      'NAME PAIR: शीला (SHEELA) and शालू (SHALU), mother and daughter. गोविंद (GOVIND) holds the pre-base vowel sign ि. ' +
      'A Devanagari cue with a Latin extension: शीला (O.S.). Marathi shares Devanagari with Hindi ' +
      '(p, p2), so this is the same script in a second language.',
  },
];

export async function build(only: Set<string> | null): Promise<void> {
  for (const s of SPECS) {
    if (only !== null && !only.has(s.id)) continue;
    const dir = path.join(ROOT, s.id);
    await mkdir(dir, { recursive: true });
    const blocks = s.scenes.flatMap((sc) => sc.blocks);
    const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    await writeFile(path.join(dir, 'script.txt'), text);
    const fontFor = (line: string): string => (s.script.test(line) ? 'indic' : 'Courier');
    await writePdf(textPages(pages, LETTER_SCREENPLAY, fontFor), { fonts: { indic: s.font } }, path.join(dir, 'script.pdf'));
    await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
    await writeFile(path.join(dir, 'script.fountain'), toFountain(s.title, forceCaselessCues(blocks)));
    const truth: TruthFile = {
      id: s.id, kind: s.kind, screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'], notes: s.notes,
      scenes: s.scenes.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    report(s.id, checkPrinted(truth, text), `${s.scenes.length} scenes, ${pages.length} pages`);
  }
}
