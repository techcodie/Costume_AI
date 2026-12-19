/**
 * Series family: several episodes in one file, as a production sends them.
 *
 *   zx-multi-episode-file   three short episodes of a web series in one PDF / txt   pdf, txt
 *
 * Each episode opens with its OWN title page (series title, episode number and
 * title, writer) in the middle of the document, and its scene numbers start
 * again at 1 — so the file holds scene 1 three times, and the same standing
 * sets (the pamibovi, the house) recur in every episode. Locked numbers in both
 * margins, render-a-h shooting geometry, as zp and r.
 *
 * Every name, place and line is invented.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, readFountain, sceneSkeleton, toBlocks, type Row } from '../render-a-h/render.js';
import { LETTER, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { checkPrinted, report, writeTruth, type TruthFile, type TruthScene } from './lib/truth.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zx-multi-episode-file'];

const X = (col: number): number => 108 + col * 7.2;
const Y = (row: number): number => 72 + row * 12;
const SHIFT = 6;

interface Episode { number: number; title: string; fountain: string }

const EPISODES: Episode[] = [
  {
    number: 1, title: 'THE FIRST FITTING',
    fountain: `INT. SITARA PAMIBOVI - DAY #1#

A pamibovi in a market lane: bridal lehengas on mannequins in the window, bolts of silk on the walls. SITARA (40), the owner, in a hand-block-printed cotton saree and reading glasses on her head, pins a hem. Her nephew ARJUN (24), in a hoodie and track pants, sweeps.

SITARA
Three weddings this month and one tailor.

ARJUN
Two tailors. I can sew.

INT. MALHOTRA HOUSE - LIVING ROOM - NIGHT #2#

A bride-to-be, FASOB (26), in a T-shirt and pyjamas, holds a fabric swatch against her face in front of a mirror. Her mother, MRS. MALHOTRA (55), in a silk nightgown and a shawl, shakes her head.

MRS. MALHOTRA
Not peach. Peach is for engagements.

FASOB
It is my engagement, Mummy.

EXT. SITARA PAMIBOVI - NIGHT #3#

Arjun pulls down the shutter. Sitara counts the day's cash under the street lamp.

ARJUN
Did she take the peach?

SITARA
She took the peach. Her mother took the receipt.
`,
  },
  {
    number: 2, title: 'THE SECOND FITTING',
    fountain: `INT. SITARA PAMIBOVI - DAY #1#

Fasob stands on a stool in a half-finished peach lehenga, the blouse held together with pins. Sitara kneels at the hem; Arjun holds the pin box.

FASOB
It feels heavier than it looks.

SITARA
Four kilos of zari. You will dance in it for six hours.

INT. MALHOTRA HOUSE - KITCHEN - DAY #2#

Mrs. Malhotra, in a printed housecoat, makes tea and talks into a phone wedged against her shoulder.

MRS. MALHOTRA
(into phone)
Peach. I said nothing. I am her mother, I say nothing.

INT. SITARA PAMIBOVI - NIGHT #3#

Arjun alone at the sewing machine, a YouTube tutorial playing on his phone propped against a spool.

ARJUN
(to the phone)
Slower. Please.
`,
  },
  {
    number: 3, title: 'THE LAST FITTING',
    fountain: `INT. SITARA PAMIBOVI - DAY #1#

The peach lehenga finished on a mannequin. Fasob and Mrs. Malhotra both stare at it. Sitara waits.

MRS. MALHOTRA
(at last)
It is not peach. It is apricot.

FASOB
It is the same colour, Mummy.

SITARA
It is apricot.

EXT. BANQUET HALL - NIGHT #2#

Fairy lights. Fasob in the lehenga, dancing. Arjun, in a borrowed sherwani with the sleeves pinned up, watches the hem he sewed.

ARJUN
It is holding.

SITARA
(beside him, in a gold silk saree)
It is holding.
`,
  },
];

/** The truth, scene by scene, in document order: numbers restart in every episode. */
const ZX_TRUTH: TruthScene[] = [
  { heading: 'INT. SITARA PAMIBOVI - DAY', number: '1', speakers: ['SITARA', 'ARJUN'], omitted: false, trap: 'Episode 1, scene 1, after the first title page.' },
  { heading: 'INT. MALHOTRA HOUSE - LIVING ROOM - NIGHT', number: '2', speakers: ['MRS. MALHOTRA', 'FASOB'], omitted: false },
  { heading: 'EXT. SITARA PAMIBOVI - NIGHT', number: '3', speakers: ['ARJUN', 'SITARA'], omitted: false, trap: 'The last scene of episode 1, followed by the title page of episode 2: none of that page is in this scene.' },
  { heading: 'INT. SITARA PAMIBOVI - DAY', number: '1', speakers: ['FASOB', 'SITARA'], omitted: false, trap: 'Episode 2, scene 1: the same number AND the same heading as the first scene of the file.' },
  { heading: 'INT. MALHOTRA HOUSE - KITCHEN - DAY', number: '2', speakers: ['MRS. MALHOTRA'], omitted: false },
  { heading: 'INT. SITARA PAMIBOVI - NIGHT', number: '3', speakers: ['ARJUN'], omitted: false },
  { heading: 'INT. SITARA PAMIBOVI - DAY', number: '1', speakers: ['MRS. MALHOTRA', 'FASOB', 'SITARA'], omitted: false, trap: 'Episode 3, scene 1: scene 1 for the third time.' },
  { heading: 'EXT. BANQUET HALL - NIGHT', number: '2', speakers: ['ARJUN', 'SITARA'], omitted: false },
];

const textRow = (row: Row): string => {
  let s = '';
  for (const run of [...row].sort((x, y) => x.col - y.col)) {
    const col = run.col + SHIFT;
    if (s.length < col) s = s.padEnd(col);
    else if (s.length > 0) s += ' ';
    s += run.text;
  }
  return s;
};

/** An episode title page: centred, in the body face, as each episode's file begins. */
function titleRows(ep: Episode): Array<{ row: number; text: string }> {
  const centre = (s: string): { col: number; text: string } => ({ col: Math.max(0, Math.floor((60 - s.length) / 2)), text: s });
  return [
    { row: 16, ...centre('SITARA PAMIBOVI') },
    { row: 18, ...centre(`EPISODE ${ep.number}`) },
    { row: 19, ...centre(`"${ep.title}"`) },
    { row: 22, ...centre('Written by') },
    { row: 23, ...centre('Placeholder Writer') },
  ].map((r) => ({ row: r.row, text: `${' '.repeat(r.col)}${r.text}` }));
}

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zx-multi-episode-file')) return;
  const id = 'zx-multi-episode-file';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const problems: string[] = [];
  const skeleton = EPISODES.flatMap((ep) => sceneSkeleton(readFountain(ep.fountain)));
  skeleton.forEach((s, i) => {
    const t = ZX_TRUTH[i];
    if (t === undefined || t.heading !== s.heading || t.number !== s.number || t.speakers.join('|') !== s.speakers.join('|')) {
      problems.push(`scene ${i + 1}: Fountain source and truth disagree`);
    }
  });
  if (skeleton.length !== ZX_TRUTH.length) problems.push(`${skeleton.length} scenes in the source, ${ZX_TRUTH.length} in the truth`);

  const texts: string[] = [];
  const pdfPages: PdfPage[] = [];
  let printed = 0;
  for (const ep of EPISODES) {
    // The episode's title page: unnumbered.
    const title = titleRows(ep);
    const lines: string[] = [];
    for (const r of title) {
      while (lines.length < r.row) lines.push('');
      lines.push(`${' '.repeat(SHIFT)}${r.text}`);
    }
    texts.push(lines.join('\n'));
    pdfPages.push({ size: LETTER, runs: title.map((r): TextRun => ({ x: X(r.text.length - r.text.trimStart().length), y: Y(r.row), text: r.text.trim() })) });
    // The episode's script pages, numbered from 1 again.
    const pages = paginate(toBlocks(readFountain(ep.fountain)), { rows: 52, shooting: true });
    pages.forEach((rows, i) => {
      printed += 1;
      const label = i === 0 ? '' : `${i + 1}.`;
      const head = label === '' ? '' : `${' '.repeat(60 + SHIFT - label.length)}${label}`;
      texts.push([head, '', ...rows.map(textRow)].join('\n'));
      const runs: TextRun[] = label === '' ? [] : [{ x: X(60 - label.length), y: Y(-2), text: label }];
      rows.forEach((row, r) => {
        for (const run of row) runs.push({ x: X(run.col), y: Y(r), text: run.text });
      });
      pdfPages.push({ size: LETTER, runs });
    });
  }
  const text = `${texts.join('\n\f\n')}\n`;
  await writeFile(path.join(dir, 'script.txt'), text);
  await writePdf(pdfPages, {}, path.join(dir, 'script.pdf'));

  const truth: TruthFile = {
    id, kind: 'web series: three episodes in one file, numbering restarting per episode', screenplay: true,
    formats: ['pdf', 'txt'],
    notes: 'SITARA PAMIBOVI, three short episodes of an invented web series in ONE file, as a production sends a block ' +
      'of episodes. Each episode opens with its own title page (series title, `EPISODE n`, the episode title in ' +
      'quotes, writer) in the middle of the document, and its scene numbers start again at 1, in both margins — so ' +
      'the file holds scene 1 three times, scene 2 three times and scene 3 twice. The standing set ' +
      '`INT. SITARA PAMIBOVI - DAY` is scene 1 of every episode. Page labels also restart per episode. The truth ' +
      'keeps every scene in document order with its printed number; a repeated number here is the production\'s ' +
      'numbering, not an error. CONVENTION ASSUMED, NOT CONFIRMED: that a combined file restarts numbering per ' +
      'episode (some productions prefix the episode, `2.14` or `E2-14`).',
    scenes: ZX_TRUTH,
  };
  await writeTruth(ROOT, truth);
  report(id, [...problems, ...checkPrinted(truth, text)], `${ZX_TRUTH.length} scenes, ${EPISODES.length} episodes, ${printed} script pages + ${EPISODES.length} title pages`);
}
