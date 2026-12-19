/**
 * Not-a-script family: what arrives when someone uploads the wrong document.
 *
 *   zw-treatment   a short film treatment: prose, act headings, characters in capitals   pdf, txt
 *
 * A treatment tells the story in prose before there is a screenplay. It has
 * no sluglines and no cues, so it has no scenes; the right answer is an empty
 * breakdown that says so, not one invented from act headings or from names in
 * capitals. Reported in the not-a-screenplay table.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { wrap } from '../gen-i-o/layout.js';
import { LETTER, writePdf, type PdfPage } from './lib/pdf.js';
import { report, writeTruth, type TruthFile } from './lib/truth.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zw-treatment'];

/** Paragraphs as typed; an all-caps line is a heading. Every name and place is invented. */
const TREATMENT: string[] = [
  'THE BUTTON BOX',
  'A treatment by Placeholder Writer',
  'LOGLINE',
  'When a costume assistant inherits her grandmother\'s tin of buttons, she sets out to find the coat each one came from, and finds the family her grandmother sewed for.',
  'ACT ONE',
  'VOBIM (30), a costume assistant on television serials, lives out of a suitcase of other people\'s clothes: borrowed blazers, hired sherwanis, a bridal lehenga she is not allowed to sit down in. When her grandmother NANI dies, the only thing left to her is a tin box of buttons, brass and horn and mother-of-pearl, and one enamel parrot.',
  'Her cousin NOOR (32), who sells vintage clothes online, wants the box for its value. Vobim wants it because she remembers Nani sewing the parrot onto a red velvet coat that nobody in the family ever wore.',
  'ACT TWO',
  'The search takes Vobim through the button lanes of the old city, a film studio\'s costume godown, and a retired tailor who measured three generations of one family for weddings and funerals alike. Each button matches a garment and a story: a police inspector\'s tunic, a dancer\'s blouse, a groom\'s achkan.',
  'MRS. IRANI (65), who is buying Nani\'s old shop, turns out to have worn the red velvet coat as a child, in the one photograph of her own mother.',
  'ACT THREE',
  'Vobim and Noor return the parrot button to Mrs. Irani, sewn onto a new coat that Vobim has cut from the lining of the old one. The box is not sold. Vobim starts keeping her own.',
  'TONE AND LOOK',
  'Warm, crowded, tactile. The film lives in close-ups of hands and cloth. Costume is the story: every period is told through what people wore and what they kept.',
];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zw-treatment')) return;
  const id = 'zw-treatment';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  // Plain text: paragraphs separated by a blank line, wrapped at 72 as an email or a typed page is.
  const rows = TREATMENT.flatMap((para, i) => [...(i === 0 ? [] : ['']), ...wrap(para, 72)]);
  await writeFile(path.join(dir, 'script.txt'), `${rows.join('\n')}\n`);
  // PDF: Times 12 on 14pt lines, one-inch margins, as a word processor sets a document.
  const perPage = Math.floor((LETTER[1] - 144) / 14);
  const pages: PdfPage[] = [];
  for (let i = 0; i < rows.length; i += perPage) {
    pages.push({
      size: LETTER,
      runs: rows.slice(i, i + perPage).flatMap((row, r) => (row === '' ? [] : [{
        x: 72, y: 72 + r * 14, text: row, font: /^[A-Z ]+$/.test(row) ? 'Times-Bold' : 'Times-Roman', size: 12,
      }])),
    });
  }
  await writePdf(pages, {}, path.join(dir, 'script.pdf'));
  const truth: TruthFile = {
    id, kind: 'film treatment (prose, not a screenplay)', screenplay: false, formats: ['pdf', 'txt'],
    notes: `THE BUTTON BOX as a short TREATMENT (${pages.length} page(s) in the PDF): the story in prose before there is a screenplay, the kind of ` +
      'document that gets uploaded by mistake or on purpose early in pre-production. All-caps lines are section ' +
      'headings (LOGLINE, ACT ONE, ACT TWO, ACT THREE, TONE AND LOOK); characters are introduced in capitals inside ' +
      'paragraphs (VOBIM (30), NANI, NOOR (32), MRS. IRANI (65)). There are no sluglines, no cues and no segments, so ' +
      'the truth has NO scenes: the right result is an empty breakdown that says why. Times 12 in the PDF; plain ' +
      'paragraphs wrapped at 72 in the txt.',
    scenes: [],
  };
  await writeTruth(ROOT, truth);
  report(id, [], `0 scenes, ${pages.length} pages`);
}
