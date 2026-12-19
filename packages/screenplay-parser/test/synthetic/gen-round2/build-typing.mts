/**
 * Typing family: scripts typed without screenwriting software.
 *
 *   zi-slug-case-variants   twelve ways to type a slugline           fountain, fdx, pdf, txt
 *   zj-flush-left-docs      every element at the left margin, A4     pdf, txt
 *
 * zi uses the standard screenplay layout and renderer, so only the headings
 * differ from a clean script. zj is laid out here: A4, one-inch margins,
 * Helvetica 11 on 12.65pt lines (a word processor's single spacing for an
 * 11pt sans), paragraphs wrapped at 82 characters, no page numbers, and
 * nothing indented. Its txt is the plain-text export of the same document:
 * one paragraph per line, never hard-wrapped, with a UTF-8 byte-order mark
 * and CRLF line endings, as Windows editors and some word-processor exports
 * write them. The PDF has neither, so it is the control for those two bytes.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { cueText, paginate, pagesToText, toFdx, toFountain, wrap, type Block } from '../gen-i-o/layout.js';
import { A4, writePdf, type PdfPage } from './lib/pdf.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZI_SCENES, ZI_TITLE, ZJ_SCENES } from './script-typing.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zi-slug-case-variants', 'zj-flush-left-docs'];

/** One block as word-processor paragraphs, nothing indented: a cue sits directly above its speech. */
function paragraphs(b: Block): string[] {
  switch (b.kind) {
    case 'heading':
    case 'preheading':
    case 'action':
    case 'transition':
    case 'centered':
      return b.text.split('\n');
    case 'dialogue':
      return [cueText(b), ...b.parts.map((part) => (typeof part === 'string' ? part : part.paren))];
    case 'raw':
      return b.lines;
  }
}

/** Paragraph groups, one per block; a blank paragraph separates groups. */
const groups = (blocks: Block[]): string[][] => blocks.map(paragraphs);

const ZJ_LINE = 12.65;
const ZJ_MARGIN = 72;
const ZJ_WRAP = 82;
const ZJ_ROWS = Math.floor((A4[1] - 2 * ZJ_MARGIN) / ZJ_LINE);

/** Lay the groups onto A4 pages, wrapping each paragraph; a block is never split from its first line. */
function flushLeftPages(gs: string[][]): string[][] {
  const pages: string[][] = [];
  let cur: string[] = [];
  for (const g of gs) {
    const rows = g.flatMap((para) => wrap(para, ZJ_WRAP));
    const need = (cur.length === 0 ? 0 : 1) + rows.length;
    if (cur.length + need > ZJ_ROWS && cur.length > 0) {
      pages.push(cur);
      cur = [];
    }
    if (cur.length > 0) cur.push('');
    for (const r of rows) {
      if (cur.length === ZJ_ROWS) {
        pages.push(cur);
        cur = [];
      }
      cur.push(r);
    }
  }
  if (cur.length > 0) pages.push(cur);
  return pages;
}

export async function build(only: Set<string> | null): Promise<void> {
  if (only === null || only.has('zi-slug-case-variants')) {
    const id = 'zi-slug-case-variants';
    const dir = path.join(ROOT, id);
    await mkdir(dir, { recursive: true });
    const blocks = ZI_SCENES.flatMap((s) => s.blocks);
    const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    await writeFile(path.join(dir, 'script.fountain'), toFountain(ZI_TITLE, blocks));
    await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
    const truth: TruthFile = {
      id, kind: 'drama, sluglines typed twelve different ways', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
      notes: 'ALTERATIONS: twelve short scenes in one invented pamibovi, each slugline typed a different way, as scripts ' +
        'typed in Word arrive: `Int. Kapoor Pamibovi - Day` (title case), all lower case, `INT KAPOOR PAMIBOVI DAY` ' +
        '(no punctuation), `EXT - SITARA MARKET - DAY`, `I/E.`, `INT./EXT.`, `EXT/INT.`, `INTERIOR.` spelled out, ' +
        '`INT.KAPOOR PAMIBOVI-DAY` (no spaces), `(DAY)` in brackets, a trailing full stop, and one standard heading as ' +
        'the control. Headings are in truth exactly as printed. Everything else is standard screenplay layout. ' +
        'CONVENTION ASSUMED, NOT CONFIRMED: that each of these is meant as a scene heading by the writer who typed it. ' +
        'In the Fountain file the two forms outside Fountain\'s list (`EXT/INT.`, `INTERIOR.`) are forced with a ' +
        'leading full stop, as the Fountain spec requires.',
      scenes: ZI_SCENES.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    report(id, checkPrinted(truth, text), `${ZI_SCENES.length} scenes, ${pages.length} pages`);
  }

  if (only === null || only.has('zj-flush-left-docs')) {
    const id = 'zj-flush-left-docs';
    const dir = path.join(ROOT, id);
    await mkdir(dir, { recursive: true });
    const gs = groups(ZJ_SCENES.flatMap((s) => s.blocks));
    // The plain-text export: one paragraph per line, a blank line between blocks, BOM and CRLF.
    const exported = gs.map((g) => g.join('\r\n')).join('\r\n\r\n');
    await writeFile(path.join(dir, 'script.txt'), `﻿${exported}\r\n`);
    const pages = flushLeftPages(gs);
    const pdfPages: PdfPage[] = pages.map((rows) => ({
      size: A4,
      runs: rows.flatMap((row, i) => (row === '' ? [] : [{ x: ZJ_MARGIN, y: ZJ_MARGIN + i * ZJ_LINE, text: row, font: 'Helvetica', size: 11 }])),
    }));
    await writePdf(pdfPages, {}, path.join(dir, 'script.pdf'));
    const truth: TruthFile = {
      id, kind: 'student short typed in a word processor, no indentation, A4', screenplay: true, formats: ['pdf', 'txt'],
      notes: 'THE FINAL JURY: six scenes at an invented fashion college, typed in a word processor with NOTHING indented ' +
        '— headings, action, cues, parentheticals, speeches and transitions all at the left margin, a blank line ' +
        'between blocks, each cue on its own line directly above its speech. Many first drafts arrive like this. Only ' +
        'content can tell a cue from action: `SILENCE.` and `THE JURY BEGINS.` are all-caps action lines at the same ' +
        'margin as every cue; `MAA` is a one-word cue; two speeches are one word long. PDF: A4, Helvetica 11, 12.65pt ' +
        'lines, one-inch margins, no page numbers. Because most blocks are one or two lines long, the gap BETWEEN blocks ' +
        '(a blank line, 25.3pt) is more common on each page than the gap between lines inside a block (12.65pt). ' +
        'TXT: the plain-text export of the same document, one paragraph per ' +
        'line with no hard wraps, a UTF-8 byte-order mark and CRLF line endings; the PDF is its control for those.',
      scenes: ZJ_SCENES.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    report(id, checkPrinted(truth, exported), `${ZJ_SCENES.length} scenes, ${pages.length} pages`);
  }
}
