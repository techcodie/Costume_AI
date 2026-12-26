/**
 * HEADING HINTS ON A PDF WHOSE PAGES ARE NOT ALIKE.
 *
 * Most pages are 12pt body at one line spacing. Some are only short notes in
 * 9pt, each a paragraph apart. On those pages the page's own measurements
 * misled the hinted split three ways, one `it` for each:
 *
 *   1. the paragraph gap was taken for the line spacing, so no heading on the
 *      page stood clear of the line above it;
 *   2. a long heading was wide and larger than the notes, so the watermark
 *      filter removed it;
 *   3. a table listing the scenes (`3 | PLACE - TIME`) opened with a number
 *      and held a time word, so its rows were read as headings.
 *
 * Every word here is invented.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { isClearlyBetterSplit, parseScreenplay, readHeadingHints, type ParseResult } from '../src/index.js';
import { partitionWatermarks } from '../src/layout/watermark.js';
import type { PositionedItem } from '../src/layout/lines.js';
import { baseDocOptions } from './tools/render-pdf.js';

const LEFT = 72;
const LINE = 14;
const WIDE_HEADING = '5. SALA DE MAPAS DEL PUERTO VIEJO JUNTO AL PUENTE DEL RIO - NOCHE';
const STAMP = 'COPIA DE DRAGUTIN MILOSAVLJEVIC';

async function render(outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  let y = 0;
  // Each page opens on a line of its own: one repeated across pages is a running header.
  const page = (opening: string): void => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    y = 90;
    put(12, opening, 0);
  };
  const put = (size: number, text: string, gap: number, x = LEFT): void => {
    y += gap;
    doc.font('Helvetica').fontSize(size).text(text, x, y, { lineBreak: false });
  };
  const bodyScene = (heading: string): void => {
    put(12, heading, LINE * 2);
    put(12, 'La lluvia golpea el cristal y una tetera empieza a', LINE * 2);
    for (const text of ['silbar en la otra sala, pero nadie se mueve para', 'apartarla del fuego. La radio murmura el parte del', 'tiempo y despues calla.']) {
      put(12, text, LINE);
    }
    // Speech in its own columns, so that lines are typed by where they sit.
    put(12, 'VESNA', LINE * 2, 260);
    put(12, 'Nadie duerme esta noche.', LINE, 170);
    put(12, 'Ni siquiera el perro.', LINE, 170);
  };

  page('Una historia de invierno en la costa.');
  for (const n of [1, 2, 3, 4]) bodyScene(`${n}. TALLER DE VESNA - DIA`);
  // A list at the document's own line spacing: numbered, and naming a time.
  put(12, 'VESNA lee la lista:', LINE * 2);
  for (const n of [1, 2, 3]) put(12, `${n}. ABRIGO GRIS - NOCHE`, LINE);

  // Only separate short notes, so this page's commonest gap is a paragraph's.
  page('Notas del segundo cuaderno.');
  for (const heading of [WIDE_HEADING, '6. MUELLE - DIA']) {
    put(12, heading, LINE * 2);
    for (const note of ['ALEXEI espera.', 'El mapa sigue abierto.', 'Nadie habla.', 'Se apaga la luz.']) put(9, note, LINE * 2);
  }

  page('Amanece despacio sobre el agua.');
  for (const n of [7, 8]) bodyScene(`${n}. TALLER DE VESNA - DIA`);
  // Headings the parser reads by itself, after the line its own parse drops.
  for (const n of [9, 10]) bodyScene(`${n}. INT. WAR ROOM - NIGHT`);

  page('Resumen de los lugares.');
  for (const n of [3, 4, 5, 6]) put(12, `${n} | MUELLE - NOCHE`, LINE * 2);

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

const HINTS = readHeadingHints({
  language: 'Spanish',
  headingStyles: [{ keyword: '', numberPosition: 'before_keyword', digitSystem: 'ascii', separators: ['-'] }],
  intWords: [], extWords: [],
  timeOfDayWords: [{ word: 'NOCHE', meaning: 'NIGHT' }, { word: 'DIA', meaning: 'DAY' }],
});

describe('a hinted PDF with pages of small, separate notes', () => {
  let dir = '';
  let first: ParseResult;
  let hinted: ParseResult;
  const numbers = (): (string | null)[] => hinted.scenes.map((s) => s.displayNumber);

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'hinted-pdf-'));
    const pdf = path.join(dir, 'hinted.pdf');
    await render(pdf);
    const bytes = await readFile(pdf);
    first = await parseScreenplay(new Uint8Array(bytes));
    if (HINTS === null) throw new Error('the hints did not survive cleaning');
    hinted = await parseScreenplay(new Uint8Array(bytes), { headingHints: HINTS });
  });
  afterAll(async () => {
    if (dir !== '') await rm(dir, { recursive: true, force: true });
  });

  it('finds each heading once, and neither the list nor the table', () => {
    expect(numbers()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  });

  it('measures a heading\'s gap in the document\'s line spacing, not only the page\'s', () => {
    // The page's own spacing says these have no blank line above them.
    const heading = hinted.scenes.find((s) => s.displayNumber === '6');
    expect(hinted.lines[heading?.lineStart ?? -1]).toMatchObject({ page: 2, blankBefore: 0 });
  });

  it('keeps the wide heading only when the parse was given hints', () => {
    expect(hinted.lines.map((l) => l.text)).toContain(WIDE_HEADING);
    expect(first.lines.map((l) => l.text)).not.toContain(WIDE_HEADING);
  });

  it('is still seen to keep the parser\'s own scenes, whose line numbers moved', () => {
    expect(first.scenes.length).toBeGreaterThan(0);
    const starts = new Set(hinted.scenes.map((s) => s.lineStart));
    expect(first.scenes.some((s) => !starts.has(s.lineStart))).toBe(true);
    expect(isClearlyBetterSplit(first, hinted)).toBe(true);
  });
});

describe('the watermark filter on a hinted parse', () => {
  const run = (page: number, y: number, height: number, width: number, angle = 0): PositionedItem =>
    ({ page, x: LEFT, y, width, height, text: STAMP, fontName: 'f', angle, pageHeight: 792 });
  // Page 1 is 12pt body; page 2 is 9pt notes.
  const pages = [
    ...Array.from({ length: 30 }, (_, i) => run(1, 100 + i * 14, 12, 440)),
    ...Array.from({ length: 12 }, (_, i) => run(2, 100 + i * 28, 9, 440)),
  ];

  it('keeps a wide run of body size on the page of notes; without hints it is removed, as before', () => {
    const heading = run(2, 460, 12, 420);
    expect(partitionWatermarks([...pages, heading], true).removed).toEqual([]);
    expect(partitionWatermarks([...pages, heading]).removed).toEqual([heading]);
  });

  it.each([
    ['wide and larger than the body, on a body page', run(1, 300, 16, 430)],
    ['wide and larger than the body, on the page of notes', run(2, 300, 16, 430)],
    ['at an angle', run(2, 300, 12, 420, 0.8)],
    ['far larger than the body, and narrow', run(1, 300, 40, 200)],
    ['a small recipient line in the bottom margin', run(1, 765, 9, 200)],
  ])('still removes a watermark that is %s', (_, stamp) => {
    expect(partitionWatermarks([...pages, stamp], true).removed).toEqual([stamp]);
  });
});
