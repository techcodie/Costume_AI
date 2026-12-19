/**
 * Indic family: scripts whose text is not Latin.
 *
 *   p-hindi-devanagari                everything in Devanagari                  fdx, pdf, txt
 *   p2-hindi-devanagari-english-slugs English sluglines/action, Hindi cues        fountain, fdx, pdf, txt
 *   q-tamil-dialogue                  English sluglines/action/cues, Tamil speech fountain, fdx, pdf, txt
 *
 * Each format isolates one layer. The fdx declares every line's type, so it
 * tests only how names are normalised. The txt adds classification by margin
 * alone. The PDF adds the text layer an Indic font produces: pdfkit, like many
 * PDF producers, maps glyphs back to text in DRAWN order, so a vowel sign drawn
 * before its consonant (ि in किरण, ெ in Tamil) comes out before it. The truth is
 * what is PRINTED, so a PDF row that differs on such a word is measuring the
 * text layer as much as the parser; each script carries few such names so the
 * effect can be attributed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, pagesToText, toFdx, toFountain, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import {
  FONT_DEVANAGARI, FONT_TAMIL, hasDevanagari, hasTamil, LETTER_SCREENPLAY, textPages, writePdf,
} from './lib/pdf.js';
import { checkPrinted, report, sceneTruth, writeTruth, type Format, type TruthFile } from './lib/truth.js';
import { P2_SCENES, P_SCENES, P_TITLE } from './script-p.js';
import { Q_SCENES, Q_TITLE } from './script-q.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['p-hindi-devanagari', 'p2-hindi-devanagari-english-slugs', 'q-tamil-dialogue'];

const isCaseless = (s: string): boolean => /\p{L}/u.test(s) && !/\p{Lu}|\p{Ll}|\p{Lt}/u.test(s);

/** Fountain recognises an unforced cue only in capitals; a caseless name is forced with `@`, as the spec says. */
const forceCaselessCues = (blocks: Block[]): Block[] =>
  blocks.map((b) => (b.kind === 'dialogue' && isCaseless(b.cue) ? { ...b, cue: `@${b.cue}` } : b));

interface Spec {
  id: string;
  scenes: AuthoredScene[];
  title: Record<string, string>;
  formats: Format[];
  font: 'deva' | 'tamil';
  kind: string;
  notes: string;
}

const NAME_TRAPS =
  'NAME TRAPS: मीना (MEENA) and मोना (MONA) are two different women who differ only by a vowel sign, and so are रीना ' +
  '(REENA, the bride) and रानी (RANI, the neighbour); both pairs speak in the same scenes. किरण (KIRAN) begins with क ' +
  'followed by the PRE-BASE vowel sign ि, which is drawn before the consonant: in the PDF text layer it comes out as ' +
  'िकरण (see build-indic.mts). Latin extensions follow Devanagari names: `रानी (O.S.)`, `किरण (V.O.)`. A SUPER line ' +
  'opens scene 1 (not a speaker). ';

const SPECS: Spec[] = [
  {
    id: 'p-hindi-devanagari', scenes: P_SCENES, title: P_TITLE, formats: ['fdx', 'pdf', 'txt'], font: 'deva',
    kind: 'Hindi family drama, entirely in Devanagari',
    notes: 'दहेज़ का संदूक, a seven-scene Hindi family drama typed entirely in Devanagari, as a Hindi writer types it in ' +
      'Word: headings `दृश्य 1 – अंदर – <जगह> – दिन`, Hindi action, Hindi cues and dialogue, screenplay columns. ' +
      'CONVENTION ASSUMED, NOT CONFIRMED: that heading form (दृश्य = scene, अंदर/बाहर = INT/EXT, दिन/शाम/रात = DAY/EVENING/NIGHT, ' +
      'Latin digits, en dashes) is our best guess at how such scripts are typed. Following the README\'s SCENE rule, ' +
      'the keyword and number `दृश्य n` are removed from `heading` and the number goes in `number`. ' + NAME_TRAPS +
      'The fdx declares every element (headings are Scene Heading paragraphs with the दृश्य text, no Number attribute). ' +
      'The PDF sets Devanagari lines in Kohinoor Devanagari (macOS) at the screenplay columns. No fountain: a ' +
      'Devanagari Fountain file would have to force every heading and cue, which is not how these scripts arrive.',
  },
  {
    id: 'p2-hindi-devanagari-english-slugs', scenes: P2_SCENES, title: P_TITLE, formats: ['fountain', 'fdx', 'pdf', 'txt'], font: 'deva',
    kind: 'Hindi family drama: English sluglines and action, Devanagari cues and dialogue',
    notes: 'The p-hindi-devanagari film with English `INT./EXT.` sluglines and English action, and the SAME Devanagari cues ' +
      'and dialogue — the mix a Mumbai writing room often produces. Separates p\'s two questions: here every heading ' +
      'is a standard slugline, so a difference is about the caseless CUES and the NAMES. ' + NAME_TRAPS +
      'Cues have no capitals to find (Devanagari is caseless): only the margin says they are cues. The Fountain ' +
      'file forces each cue with `@`, as the Fountain spec requires for a name without capitals.',
  },
  {
    id: 'q-tamil-dialogue', scenes: Q_SCENES, title: Q_TITLE, formats: ['fountain', 'fdx', 'pdf', 'txt'], font: 'tamil',
    kind: 'Tamil drama: English sluglines, action and cues; Tamil dialogue',
    notes: 'PATTU, a six-scene drama in an invented Chennai silk shop, typed as a Tamil crew types a draft: English ' +
      'sluglines and action, cues in Latin capitals, dialogue and most parentheticals in Tamil script. Traps: (1) a ' +
      'cased cue over CASELESS dialogue on every speech. (2) MURUGESAN sings four short lines under an English ' +
      '`(singing)` direction (scene 4). (3) `சரி.` — a one-word reply alone at the dialogue margin, twice. (4) the ' +
      'shop sign வள்ளி சில்க்ஸ் inside an English action line (scene 1). (5) English words inside Tamil lines ' +
      '(`Top shelf-ல இருக்கு`, scene 5). (6) Tamil vowel signs drawn before (ெ ே ை) or around (ொ ோ) their consonant, ' +
      'which the PDF text layer returns in drawn order. The BRIDE in scene 6 is seen and never speaks. The PDF sets ' +
      'Tamil lines in Tamil Sangam MN (macOS) at the screenplay columns; cues and English lines in Courier.',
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
    const fontFor = s.font === 'deva'
      ? (line: string): string => (hasDevanagari(line) ? 'deva' : 'Courier')
      : (line: string): string => (hasTamil(line) ? 'tamil' : 'Courier');
    await writePdf(
      textPages(pages, LETTER_SCREENPLAY, fontFor),
      { fonts: s.font === 'deva' ? { deva: FONT_DEVANAGARI } : { tamil: FONT_TAMIL } },
      path.join(dir, 'script.pdf'),
    );
    if (s.formats.includes('fdx')) await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
    if (s.formats.includes('fountain')) await writeFile(path.join(dir, 'script.fountain'), toFountain(s.title, forceCaselessCues(blocks)));
    const truth: TruthFile = {
      id: s.id, kind: s.kind, screenplay: true, formats: s.formats, notes: s.notes, scenes: s.scenes.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    report(s.id, checkPrinted(truth, text), `${s.scenes.length} scenes, ${pages.length} pages`);
  }
}
