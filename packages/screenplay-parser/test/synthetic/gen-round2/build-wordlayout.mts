/**
 * Family x: the family-s script with its SLUGLINES styled the way a writer
 * working in a word processor styles them. Everything but the headings is
 * s-paper-letter's page, row for row (Courier 12 on 12pt, 1.5in left margin,
 * 55 rows, page numbers top right).
 *
 *   x-word-heading1-sluglines  every slugline in a heading style: 16pt bold sans, blue, wrapped at the right margin
 *   x2-centered-sluglines      every slugline bold, underlined and centred between the margins
 *
 * PDF only: a plain-text export keeps neither a type size nor an alignment.
 * Nothing here reads the parser. The truth is s-paper-letter's.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import PDFDocument from 'pdfkit';

import { paginate, pagesToText } from '../gen-i-o/layout.js';
import { LETTER_SCREENPLAY, textPages, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['x-word-heading1-sluglines', 'x2-centered-sluglines'];

const KIND = 'drama spec, costume-hire house (sluglines styled in a word processor)';
const SHARED =
  'THE LAST FITTING, the script of s-paper-letter (gen-round2/script-s.ts): the same eight scenes on the same US Letter ' +
  'pages, every row where s-paper-letter prints it, except that the SLUGLINES are styled the way a writer working in a ' +
  'word processor styles them. The words of every heading are unchanged and each still begins INT. or EXT. ';

/** The text column between a 1.5in left and a 1in right margin on Letter. */
const LEFT = LETTER_SCREENPLAY.left;
const TEXT_WIDTH = 612 - LEFT - 72;

const HEAD_FONT = 'Helvetica-Bold';
const HEAD_SIZE = 16;
const HEAD_COLOR = '#2f5496';

const isHeading = (r: TextRun): boolean => /^(INT|EXT)\. /.test(r.text);

/** Greedy word wrap at a width, as a word processor wraps a paragraph. */
function wrapAt(text: string, fits: (s: string) => boolean): string[] {
  const rows: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const next = cur === '' ? word : `${cur} ${word}`;
    if (cur !== '' && !fits(next)) {
      rows.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur !== '') rows.push(cur);
  return rows;
}

export async function build(only: Set<string> | null): Promise<void> {
  const want = (id: string): boolean => only === null || only.has(id);
  const blocks = S_SCENES.flatMap((s) => s.blocks);
  const scenes = S_SCENES.map(sceneTruth);
  const letterPages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const letterText = pagesToText(letterPages);
  const pages = textPages(letterPages, LETTER_SCREENPLAY);
  // pdfkit's own metrics for the standard faces, so a wrap here is the wrap the page shows.
  const metrics = new PDFDocument();
  const width = (s: string, font: string, size: number): number => metrics.font(font).fontSize(size).widthOfString(s);
  const truth = async (t: TruthFile, summary: string): Promise<void> => {
    await writeTruth(ROOT, t);
    report(t.id, checkPrinted(t, letterText), summary);
  };

  if (want('x-word-heading1-sluglines')) {
    const wrapped: string[] = [];
    const styled: PdfPage[] = pages.map((p) => ({
      ...p,
      runs: p.runs.flatMap((r): TextRun[] => {
        if (!isHeading(r)) return [r];
        const rows = wrapAt(r.text, (s) => width(s, HEAD_FONT, HEAD_SIZE) <= TEXT_WIDTH);
        if (rows.length > 2) throw new Error(`x: heading wraps to ${rows.length} rows: ${r.text}`);
        if (rows.length === 2) wrapped.push(r.text);
        // The heading's own row, raised so its larger type clears the action
        // below; a second row takes the blank row every heading has under it.
        return rows.map((text, i) => ({ ...r, text, x: LEFT, y: r.y - 6 + i * 16, font: HEAD_FONT, size: HEAD_SIZE, color: HEAD_COLOR }));
      }),
    }));
    const widest = Math.max(...S_SCENES.map((s) => Math.min(TEXT_WIDTH, width(s.heading ?? '', HEAD_FONT, HEAD_SIZE))));
    const d = path.join(ROOT, 'x-word-heading1-sluglines');
    await mkdir(d, { recursive: true });
    await writePdf(styled, {}, path.join(d, 'script.pdf'));
    await truth({
      id: 'x-word-heading1-sluglines', kind: KIND, screenplay: true, formats: ['pdf'],
      notes: SHARED + `Here every slugline is set in a HEADING STYLE: ${HEAD_SIZE}pt bold sans (${HEAD_FONT}) in dark blue, ` +
        'the size and colour of a word processor\'s built-in first-level heading, which a writer applies to scene headings ' +
        'to get an outline and a navigation pane. Body text stays Courier 12. A heading wider than the text column ' +
        `(${TEXT_WIDTH}pt between a 1.5in and a 1in margin) wraps onto a second row, as the word processor wraps it: ` +
        `${wrapped.length} of the ${S_SCENES.length} headings do (${wrapped.join('; ')}). The widest heading row measures ` +
        `${Math.round(widest)}pt. Each heading is one heading, both rows joined with a space as printed. Nothing on the page ` +
        'is a watermark: every heading is horizontal text inside the text column, where a scene heading belongs.',
      scenes,
    }, `${scenes.length} scenes, ${wrapped.length} headings wrapped at ${TEXT_WIDTH}pt`);
  }

  if (want('x2-centered-sluglines')) {
    const styled: PdfPage[] = pages.map((p) => ({
      ...p,
      runs: p.runs.map((r): TextRun => {
        if (!isHeading(r)) return r;
        const w = width(r.text, 'Courier-Bold', LETTER_SCREENPLAY.fontSize);
        return { ...r, font: 'Courier-Bold', underline: true, x: LEFT + (TEXT_WIDTH - w) / 2 };
      }),
    }));
    const xs = S_SCENES.map((s) => Math.round(LEFT + (TEXT_WIDTH - width(s.heading ?? '', 'Courier-Bold', 12)) / 2));
    const d = path.join(ROOT, 'x2-centered-sluglines');
    await mkdir(d, { recursive: true });
    await writePdf(styled, {}, path.join(d, 'script.pdf'));
    await truth({
      id: 'x2-centered-sluglines', kind: KIND, screenplay: true, formats: ['pdf'],
      notes: SHARED + 'Here every slugline is Courier Bold 12, UNDERLINED and CENTRED between the margins, as some writers ' +
        'set scene headings in a word processor. A centred line starts wherever its length puts it, so the eight headings ' +
        `start at different x positions, from ${Math.min(...xs)}pt to ${Math.max(...xs)}pt, where the action margin is ` +
        `${LEFT}pt, dialogue ${LEFT + 10 * LETTER_SCREENPLAY.charWidth}pt and the cue column ` +
        `${LEFT + 22 * LETTER_SCREENPLAY.charWidth}pt: the shorter the heading, the further right it starts. A heading ` +
        'is a heading wherever it starts.',
      scenes,
    }, `${scenes.length} scenes, centred headings at x ${Math.min(...xs)}..${Math.max(...xs)}pt`);
  }
}
