/**
 * Regional-language family: English sluglines and action, cues and dialogue
 * in the language's own script.
 *
 *   zd-bengali-dialogue     Bengali     fountain, fdx, pdf, txt
 *   ze-telugu-dialogue      Telugu      fountain, fdx, pdf, txt
 *   zf-malayalam-dialogue   Malayalam   fountain, fdx, pdf, txt
 *
 * Built exactly as p2 is (build-indic.mts): the fdx declares every element, so
 * a difference there is about names alone; the txt adds classification by
 * margin; the PDF adds the text layer this producer (pdfkit with fontkit
 * shaping) writes. Two text-layer effects, measured by reading the raw pdf.js
 * items rather than the parser's lines: a vowel sign DRAWN before its
 * consonant comes out before it (Bengali বিশু -> িবশু), and for conjuncts built
 * from positioned glyphs (Telugu, some Bengali) pdf.js returns ONE item that
 * holds the cue and the first characters of the next line — at the cue's
 * position, before the parser sees anything. The rendered page is correct.
 * A PDF row's differences in these scripts therefore measure the producer's
 * text layer as much as the parser.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, pagesToText, toFdx, toFountain, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { LETTER_SCREENPLAY, textPages, writePdf, type FontSpec } from './lib/pdf.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZD_SCENES, ZD_TITLE, ZE_SCENES, ZE_TITLE, ZF_SCENES, ZF_TITLE } from './script-regional.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zd-bengali-dialogue', 'ze-telugu-dialogue', 'zf-malayalam-dialogue'];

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
  'the margin says a line is a cue. The Fountain file forces each such cue with `@`, as the Fountain spec ' +
  'requires. The PDF sets lines in that script in the macOS Sangam MN face at the screenplay columns, everything ' +
  'else in Courier. ';

const SPECS: Spec[] = [
  {
    id: 'zd-bengali-dialogue', scenes: ZD_SCENES, title: ZD_TITLE,
    font: { path: `${SUPPLEMENTAL}/Bangla Sangam MN.ttc`, face: 'BanglaSangamMN' }, script: /\p{Script=Bengali}/u,
    kind: 'Bengali drama: English sluglines and action, Bengali cues and dialogue',
    notes: 'LAAL PAAR, five scenes in an invented North Kolkata saree shop and tailor before Durga Puja. ' + COMMON +
      'NAME TRAP: রীনা (RINA, the daughter) and রানা (RANA, the apprentice) are two people who differ only by vowel ' +
      'signs, alone together in scene 3. বিশু (BISHU) starts with the pre-base vowel sign ি, which the PDF text ' +
      'layer returns before its consonant. A Bengali cue with a Latin extension: রানা (O.S.), scene 4.',
  },
  {
    id: 'ze-telugu-dialogue', scenes: ZE_SCENES, title: ZE_TITLE,
    font: { path: `${SUPPLEMENTAL}/Telugu Sangam MN.ttc`, face: 'TeluguSangamMN' }, script: /\p{Script=Telugu}/u,
    kind: 'Telugu drama: English sluglines and action, Telugu cues and dialogue',
    notes: 'PATTU PANCHE, five scenes about a groom\'s silk dhoti in an invented Telugu town. ' + COMMON +
      'NAME PAIR: రాము (VUSO, the groom) and రమ (RAMA, his sister) differ only by vowel signs and speak in the same ' +
      'scenes; unlike the Bengali and Malayalam pairs, the signs fall in different places, so a normaliser that turns ' +
      'marks into spaces still keeps them apart. Telugu draws no vowel sign before its consonant, but its conjuncts ' +
      '(లక్ష్మి, సుబ్బారావు, పెళ్లి) are positioned glyphs, and in this PDF pdf.js itself returns items that cross lines ' +
      '(the first cue\'s item holds the cue and the start of the next speech). A Telugu cue with a Latin extension: ' +
      'సుబ్బారావు (O.S.), scene 4.',
  },
  {
    id: 'zf-malayalam-dialogue', scenes: ZF_SCENES, title: ZF_TITLE,
    font: { path: `${SUPPLEMENTAL}/Malayalam Sangam MN.ttc`, face: 'MalayalamSangamMN' }, script: /\p{Script=Malayalam}/u,
    kind: 'Malayalam drama: English sluglines and action, Malayalam cues and dialogue',
    notes: 'CHUTTI, five scenes in an invented Kathakali green room and temple ground. ' + COMMON +
      'NAME TRAP: ലീല (LEELA, the costume mistress) and ലാലു (LALU, the young actor) differ only by vowel signs and ' +
      'speak in the same scenes. Malayalam pre-base vowel signs (െ േ ൈ, as in ചേച്ചി) come out of the PDF text ' +
      'layer before their consonant. Scene 4 repeats scene 1\'s heading. A Malayalam cue with a Latin extension: ' +
      'ലീല (O.S.), scene 4.',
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
