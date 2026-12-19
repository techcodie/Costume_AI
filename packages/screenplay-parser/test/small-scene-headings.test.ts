/**
 * SCENE HEADINGS SET SMALLER THAN THE BODY.
 *
 * A series script printed every heading as a 9pt label over 12pt body text:
 *
 *     Scene 12      DAY 3      <location>
 *
 * and parsed as ONE scene. Three defects, each hiding the next:
 *
 *   1. The watermark filter's UNDERSIZE signal (meant for a per-page recipient
 *      footer) removed anything under 85% of the body size — every heading.
 *      It now removes small text only OUTSIDE the text block, where a footer
 *      lives. See SMALL IS NOT ENOUGH in src/layout/watermark.ts.
 *   2. The body size was the mode of ALL run heights, and pdf.js reports
 *      whitespace runs at height 0. On a page where spaces outnumbered any one
 *      text size the mode was 0, every visible run counted as oversize, and
 *      the whole page went — on a cover page that also opened the script, the
 *      first heading with it.
 *   3. The story-day label stayed in the location, so one place became a
 *      different place on every story day.
 *
 * Names are the corpus's own vocabulary; nothing here comes from the script.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseHeading } from '../src/heading.js';
import { parseScreenplay } from '../src/index.js';
import { partitionWatermarks } from '../src/layout/watermark.js';
import type { PositionedItem } from '../src/layout/lines.js';
import { baseDocOptions } from './tools/render-pdf.js';

const PLACES = ["VESNA'S APARTMENT", 'HARBOUR OFFICE', 'TRAM DEPOT', 'RIVER BRIDGE'];
const SCENES = 8;
const FOOTER = 'Issued to DRAGUTIN MILOSAVLJEVIC - do not distribute';

/**
 * Render the shape: 9pt three-part heading labels at the left margin, 12pt
 * body at the same margin, a cover page that also opens the script, and a 9pt
 * recipient footer below the body on every page.
 */
async function renderSmallHeadings(outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  const LEFT = 72;
  const LINE = 14;
  const BOTTOM = 700;
  let y = 0;

  const newPage = (): void => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font('Helvetica').fontSize(9).text(FOOTER, LEFT, 750, { lineBreak: false });
    y = 90;
  };
  const body = (text: string): void => {
    if (y > BOTTOM) newPage();
    doc.font('Courier').fontSize(12).text(text, LEFT, y, { lineBreak: false });
    y += LINE;
  };

  newPage();
  // The cover: more 9pt than 12pt on this page, as on the real one.
  for (const line of ['A SERIES IN TEN PARTS', 'Written for the corpus', 'VESNA - the lead', 'DRAGUTIN MILOSAVLJEVIC - her father', 'Draft one']) {
    doc.font('Helvetica').fontSize(9).text(line, LEFT, y, { lineBreak: false });
    y += LINE;
  }
  y += LINE;
  body('FADE IN:');

  // Paragraphs and speeches run to several lines, as they do on a real page:
  // the single line gap must be the commonest one, or it is not the leading.
  for (let n = 1; n <= SCENES; n += 1) {
    if (y > BOTTOM - 12 * LINE) newPage();
    y += LINE * 2;
    doc.font('Helvetica-Bold').fontSize(9).text(`Scene ${n}`, LEFT, y, { lineBreak: false });
    doc.font('Helvetica').fontSize(9).text(`DAY ${n * 3}`, LEFT + 60, y, { lineBreak: false });
    doc.font('Helvetica').fontSize(9)
      .text(PLACES[n % PLACES.length] ?? 'HARBOUR OFFICE', LEFT + 110, y, { lineBreak: false });
    y += LINE * 2;
    body('Rain on the glass. A kettle starts to sing in the');
    body('next room, and nobody moves to take it off the');
    body('flame. The radio mutters the shipping forecast.');
    body('');
    body(n % 2 === 0 ? 'VESNA' : 'DRAGUTIN MILOSAVLJEVIC');
    body('Nobody sleeps tonight. Not you, not me, not');
    body('the man downstairs with the dog.');
    body('');
    body('The light goes out across the water, one window');
    body('at a time.');
  }

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

describe('headings set smaller than the body, end to end', () => {
  let dir = '';
  let result: Awaited<ReturnType<typeof parseScreenplay>>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'small-headings-'));
    const pdf = path.join(dir, 'small-headings.pdf');
    await renderSmallHeadings(pdf);
    result = await parseScreenplay(new Uint8Array(await readFile(pdf)));
  });
  afterAll(async () => {
    if (dir !== '') await rm(dir, { recursive: true, force: true });
  });

  it('finds every scene, numbered as printed, the first one on the cover page included', async () => {
    expect(result.scenes.map((s) => s.displayNumber))
      .toEqual(Array.from({ length: SCENES }, (_, i) => String(i + 1)));
    expect(result.scenes[0]?.pageStart).toBe(1);
  });

  it('keeps the story day out of the location, and does not read it as a time of day', async () => {
    expect(result.scenes).toHaveLength(SCENES);
    for (const scene of result.scenes) {
      expect(PLACES).toContain(scene.location);
      expect(scene.slug).toMatch(/^DAY \d+ /);
      expect(scene.timeOfDay).toBeNull();
    }
  });

  it('still removes the small footer below the body', async () => {
    expect(result.scenes).toHaveLength(SCENES);
    expect(result.normalizedText).not.toContain('do not distribute');
  });
});

/** A run on a US Letter page (792pt tall). y is the baseline from the top. */
function run(page: number, y: number, height: number, text: string, x = 72): PositionedItem {
  return { page, x, y, width: text.length * height * 0.6, height, text, fontName: 'f', angle: 0, pageHeight: 792 };
}

describe('the watermark filter', () => {
  // Body from 165 down to 735: this document's text runs into the bottom inch.
  const bodyLines = (page: number): PositionedItem[] =>
    Array.from({ length: 20 }, (_, i) => run(page, 165 + i * 30, 12, 'The light goes out across the water.'));

  it('keeps small text inside the text block, and removes a footer in the margin below it', () => {
    const heading = run(1, 415, 9, 'Scene 4');
    const footer = run(1, 765, 9, FOOTER);
    const { kept, removed } = partitionWatermarks([...bodyLines(1), heading, footer]);
    expect(kept).toContain(heading);
    expect(removed).toEqual([footer]);
  });

  it('removes a small header in the margin above the text block', () => {
    const header = run(1, 40, 9, FOOTER);
    const { removed } = partitionWatermarks([...bodyLines(1), header]);
    expect(removed).toEqual([header]);
  });

  it('measures the block over EVERY page: a small last line on a short page is still inside it', () => {
    // In the bottom inch, and below everything on its own short page — but
    // page 1's body reaches as low, so it is inside the document's block.
    const shortPage = [run(2, 165, 12, 'Rain on the glass.'), run(2, 195, 12, 'A kettle starts.')];
    const lateHeading = run(2, 735, 9, 'Scene 9');
    const { kept } = partitionWatermarks([...bodyLines(1), ...shortPage, lateHeading]);
    expect(kept).toContain(lateHeading);
  });

  it('keeps a small heading that opens every page, above every body line in the document', () => {
    const pages = [1, 2, 3].flatMap((page) => [run(page, 120, 9, `Scene ${page}`), ...bodyLines(page)]);
    const { removed } = partitionWatermarks(pages);
    expect(removed).toEqual([]);
  });

  it('does not let whitespace runs (height 0) set the body size', () => {
    // More spaces than words, as pdf.js reports them. With the mode taken over
    // every run the body size was 0 and every visible run was "oversize".
    const words = Array.from({ length: 10 }, (_, i) => run(1, 100 + i * 20, 12, 'VESNA'));
    const spaces = Array.from({ length: 15 }, (_, i) => run(1, 100 + i * 13, 0, ' '));
    const { kept, removed } = partitionWatermarks([...words, ...spaces]);
    expect(removed).toEqual([]);
    expect(kept.filter((k) => k.height > 0)).toHaveLength(words.length);
  });
});

describe('a story-day label leading the place', () => {
  it('is not part of the location', () => {
    expect(parseHeading('DAY 3 HARBOUR OFFICE').locationParts).toEqual(['HARBOUR OFFICE']);
    expect(parseHeading('DAY 120 - TRAM DEPOT - NIGHT')).toMatchObject({
      locationParts: ['TRAM DEPOT'],
      timeOfDayRaw: 'NIGHT',
    });
  });

  it('is not a time of day', () => {
    const heading = parseHeading('DAY 3 HARBOUR OFFICE');
    expect(heading.timeOfDayRaw).toBeNull();
    expect(heading.time).toBeNull();
  });

  it('leaves a heading alone that only looks like one', () => {
    // A time of day ENDS a heading; a place may begin with the letters DAY.
    expect(parseHeading('INT. HARBOUR OFFICE - DAY').locationParts).toEqual(['HARBOUR OFFICE']);
    expect(parseHeading('DAYBREAK CAFE - NIGHT').locationParts).toEqual(['DAYBREAK CAFE']);
    expect(parseHeading('DAY 3').locationParts).toEqual(['DAY 3']);
  });
});

describe('a flush-left SCENE n above its heading is read as a heading, not a speaker', () => {
  /*
   * Found by review. Content-only classification typed an all-caps line with
   * an adjacent next line as a cue, so a flush-left `SCENE 1` directly above
   * `INT. VESNA'S FLAT - NIGHT` became a cast member and the heading its
   * speech. Neither was offered to the boundary rules, and the whole document
   * came back as one scene with SCENE 1, SCENE 2 and SCENE 3 in its cast.
   */
  const SOURCE = [
    'SCENE 1',
    "INT. VESNA'S FLAT - NIGHT",
    '',
    'Vesna sits at the table.',
    '',
    'VESNA',
    'Turn it up.',
    '',
    'ALEXEI',
    'It is only an advert.',
    '',
    'SCENE 2',
    'EXT. TRUCK DEPOT - DAY',
    '',
    'Dragutin waits by the gate.',
    '',
    'DRAGUTIN',
    'You are late.',
    '',
    'SCENE 3',
    "INT. VESNA'S FLAT - NIGHT",
    '',
    'VESNA',
    'You came back.',
    '',
  ];

  it.each([
    ['flush left', SOURCE],
    ['every line indented 4', SOURCE.map((l) => (l === '' ? l : `    ${l}`))],
  ])('%s: three numbered scenes, and nobody called SCENE', async (_label, lines) => {
    const { parseScreenplay: parse } = await import('../src/index.js');
    const r = await parse(lines.join('\n'));
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['1', '2', '3']);
    expect(r.scenes.map((s) => s.characters.map((c) => c.cue))).toEqual([['VESNA', 'ALEXEI'], ['DRAGUTIN'], ['VESNA']]);
    expect(r.characters.map((c) => c.normalized).filter((n) => n.startsWith('SCENE'))).toEqual([]);
  });
});
