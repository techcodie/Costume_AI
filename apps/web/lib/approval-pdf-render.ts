/**
 * THE APPROVAL PDF, DRAWN — A4 landscape, every page numbered "Page x of y",
 * the table's header repeated at the top of every page it runs onto (0233).
 *
 * lib/approval-pdf.ts decides what is said; this decides where it goes. pdfkit
 * draws (already the API's PDF library, for invoices), and the fonts are the
 * embedded Noto files lib/pdf-fonts.ts describes, so Hindi, Bengali, Tamil and
 * the other Indian scripts print as letters, not boxes.
 *
 * ── NOTHING IS CUT OFF, AND NOTHING IS SPLIT WHERE IT NEED NOT BE ──
 *
 * All text is laid out into lines (lib/pdf-text.ts) BEFORE anything is drawn,
 * so every height is known. A table row goes whole onto the next page when it
 * fits on one; only a row taller than a whole page is split, at a line, and
 * the next page repeats the table's header and names the scene it continues.
 * A row that would leave a sliver on the page it starts on starts on the next.
 *
 * ── A FONT THAT CANNOT SHAPE A WORD DOES NOT TAKE THE DOCUMENT WITH IT ──
 *
 * Unpatched, fontkit 2.0.4 throws on a valid NULL anchor in some Indian
 * fonts' mark positioning (Telugu శ్రీ, Gurmukhi ਸ੍ਰੀ: "Cannot read properties
 * of null (reading 'xCoordinate')"); patches/fontkit@2.0.4.patch makes it skip
 * the anchor as harfbuzz does. In case another font finds another throw, a run
 * that throws is still measured and drawn again with mark positioning off —
 * legible, the marks less finely placed — and counted (`unshaped`); if that
 * throws too it prints in the body face and is counted as unprintable, like
 * any character no font holds. The cover says how many there were.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import PDFDocument from 'pdfkit';

import { PDF_FONT_FAMILIES, cmapCoverage, scriptFamilyOf, type PdfFontFamily } from './pdf-fonts';
import { wrapSpans, type FontChooser, type Line } from './pdf-text';
import type { ApprovalPdfModel, PdfParagraph, PdfRole } from './approval-pdf';

/** Where the font files are: apps/web/assets/fonts/noto, found from the server's working folder as Next's own docs do. */
export const DEFAULT_FONT_DIR = path.join(process.cwd(), 'assets', 'fonts', 'noto');

/* ── page geometry, in points (1/72 inch) ── */
const PAGE = { width: 841.89, height: 595.28 }; // A4 landscape
const MARGIN = { left: 34, right: 34, top: 46, bottom: 40 };
const CONTENT_W = PAGE.width - MARGIN.left - MARGIN.right;
const BOTTOM = PAGE.height - MARGIN.bottom;
const CELL_PAD = { x: 3.6, y: 3.2 };
const LINE = 1.4; // line height, as a multiple of the type size: room for Indian scripts' marks above and below
const PARA_GAP = 1.6;
const BULLET_INDENT = 8;
const RULE_INDENT = 6;

const INK = '#1b1b1b';
const MUTED = '#575757';
const FAINT = '#7a7a7a';
const HAIRLINE = '#bdbdbd';
const HEAD_FILL = '#eeece7';
const STATE_INK: Record<'waiting' | 'approved' | 'changes', string> = { waiting: '#1b1b1b', approved: '#1d6236', changes: '#8a4300' };

/** A role at a base size: what lib/approval-pdf.ts's roles look like. Words carry every distinction; the look only helps. */
interface Style { size: number; bold: boolean; color: string; oblique: boolean }
function styleOf(role: PdfRole, base: number): Style {
  switch (role) {
    case 'strong': return { size: base, bold: true, color: INK, oblique: false };
    case 'name': return { size: base * 0.94, bold: true, color: INK, oblique: false };
    case 'small': return { size: base * 0.9, bold: false, color: MUTED, oblique: false };
    case 'mark': return { size: base * 0.84, bold: false, color: MUTED, oblique: false };
    case 'soft': return { size: base * 0.84, bold: false, color: MUTED, oblique: true };
    case 'unset': return { size: base, bold: false, color: FAINT, oblique: true };
    default: return { size: base, bold: false, color: INK, oblique: false };
  }
}
const sameStyle = (a: Style, b: Style): boolean => a.size === b.size && a.bold === b.bold && a.color === b.color && a.oblique === b.oblique;

/* ── fonts: read once per process, embedded per document ── */
interface LoadedFamily { family: PdfFontFamily; regular: Buffer; bold: Buffer | null; covers: Set<number> }
const loaded = new Map<string, LoadedFamily[]>();
function fontsIn(dir: string): LoadedFamily[] {
  const hit = loaded.get(dir);
  if (hit !== undefined) return hit;
  const families = PDF_FONT_FAMILIES.map((family) => {
    const regular = readFileSync(path.join(dir, family.regular));
    const bold = family.bold === null ? null : readFileSync(path.join(dir, family.bold));
    return { family, regular, bold, covers: cmapCoverage(new Uint8Array(regular)) };
  });
  loaded.set(dir, families);
  return families;
}

/** pdfkit's object form of `features`, which its types do not describe: mark positioning off, for a run fontkit cannot position. */
const NO_MARK_POSITIONING = { mark: false, mkmk: false, abvm: false, blwm: false, dist: false, kern: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[];

/** One laid-out paragraph: its lines, and how it is set (bullet, rule). */
interface Laid { lines: Line<Style>[]; bullet: boolean; rule: boolean }
/** One line as it is placed: the paragraph it starts, its height, and where its baseline sits. */
interface Placed { line: Line<Style>; height: number; ascent: number; indent: number; bulletHere: boolean; rule: boolean; gapBefore: number }

export interface RenderResult {
  bytes: Buffer;
  pages: number;
  /** The distinct characters no embedded font holds, printed as empty boxes; the cover says how many. */
  unprintable: string[];
  /** Runs fontkit could not position marks for, drawn with mark positioning off. */
  unshaped: number;
  /** Table rows split across a page break because they are taller than a page. */
  splitRows: number;
  /** Every page's text as placed, for tests: [page][line]. */
  pageText: string[][];
}

export async function renderApprovalPdf(model: ApprovalPdfModel, options: { fontDir?: string; now?: Date } = {}): Promise<RenderResult> {
  const fonts = fontsIn(options.fontDir ?? DEFAULT_FONT_DIR);
  const body = fonts[0];
  if (body === undefined) throw new Error('impossible: no body font');
  const doc = new PDFDocument({
    size: [PAGE.width, PAGE.height], margin: 0, bufferPages: true, autoFirstPage: false, lang: 'en', displayTitle: true,
    // The body face from the start, so pdfkit never loads its built-in Helvetica (WinAnsi only).
    font: path.join(options.fontDir ?? DEFAULT_FONT_DIR, body.family.regular),
    info: {
      Title: model.title, Author: model.author, Subject: 'Costume breakdown sent for approval', Creator: 'CostumeAI', Producer: 'CostumeAI',
      CreationDate: options.now ?? new Date(),
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => { chunks.push(c); });
  const finished = new Promise<void>((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });

  for (const f of fonts) {
    doc.registerFont(`${f.family.key}-regular`, f.regular);
    if (f.bold !== null) doc.registerFont(`${f.family.key}-bold`, f.bold);
  }
  const byKey = new Map(fonts.map((f) => [f.family.key, f]));
  const chooser: FontChooser = {
    families: fonts.map((f) => ({ key: f.family.key, covers: (cp: number) => f.covers.has(cp) })),
    scriptFamilyOf: (cp) => scriptFamilyOf(cp),
  };
  const fontName = (family: string, bold: boolean): { name: string; faux: boolean } => {
    const f = byKey.get(family) ?? body;
    if (bold && f.bold !== null) return { name: `${f.family.key}-bold`, faux: false };
    return { name: `${f.family.key}-regular`, faux: bold };
  };

  /* Measuring, cached; a run fontkit cannot shape is remembered and measured again without mark positioning. */
  let unshaped = 0;
  const fallback = new Set<string>();
  const widths = new Map<string, number>();
  const measure = (text: string, family: string, style: Style): number => {
    const key = `${family}\u0000${style.bold ? 1 : 0}\u0000${style.size}\u0000${text}`;
    const hit = widths.get(key);
    if (hit !== undefined) return hit;
    const { name } = fontName(family, style.bold);
    doc.font(name).fontSize(style.size);
    let w: number;
    try {
      w = doc.widthOfString(text);
    } catch {
      fallback.add(`${name}\u0000${text}`);
      unshaped += 1;
      try { w = doc.widthOfString(text, { features: NO_MARK_POSITIONING }); } catch { w = text.length * style.size * 0.5; }
    }
    widths.set(key, w);
    return w;
  };

  const unprintable = new Set<number>();
  const lay = (paragraph: PdfParagraph, width: number, base: number): Laid => {
    const inset = (paragraph.bullet === true ? BULLET_INDENT : 0) + (paragraph.rule === true ? RULE_INDENT : 0);
    const spans = paragraph.spans.map((s) => ({ text: s.text, style: styleOf(s.role, base) }));
    const { lines, missing } = wrapSpans(spans, Math.max(width - inset, 12), chooser, measure, sameStyle);
    for (const cp of missing) unprintable.add(cp);
    return { lines, bullet: paragraph.bullet === true, rule: paragraph.rule === true };
  };
  /** Paragraphs into placed lines, each knowing its own height. */
  const place = (paragraphs: readonly PdfParagraph[], width: number, base: number): Placed[] => {
    const out: Placed[] = [];
    paragraphs.forEach((para, pi) => {
      const laid = lay(para, width, base);
      laid.lines.forEach((line, li) => {
        const size = Math.max(base * 0.84, ...line.pieces.map((pc) => pc.style.size));
        out.push({
          line, height: size * LINE, ascent: size * 1.02,
          indent: (laid.bullet ? BULLET_INDENT : 0) + (laid.rule ? RULE_INDENT : 0),
          bulletHere: laid.bullet && li === 0, rule: laid.rule, gapBefore: li === 0 && pi > 0 ? PARA_GAP : 0,
        });
      });
    });
    return out;
  };
  const heightOf = (lines: readonly Placed[]): number => lines.reduce((n, l) => n + l.gapBefore + l.height, 0);

  /* ── drawing ── */
  const pageText: string[][] = [];
  let onPage = -1;
  const newPage = (): void => { doc.addPage({ size: [PAGE.width, PAGE.height], margin: 0 }); pageText.push([]); onPage = pageText.length - 1; };
  const record = (text: string): void => { pageText[onPage]?.push(text); };

  const drawLine = (pl: Placed, x: number, top: number): void => {
    const baseline = top + pl.ascent;
    let cx = x + pl.indent;
    if (pl.bulletHere) {
      const size = pl.line.pieces[0]?.style.size ?? 8;
      doc.font(fontName('body', false).name).fontSize(size).fillColor(MUTED)
        .text('•', x + (pl.rule ? RULE_INDENT : 0), baseline, { lineBreak: false, baseline: 'alphabetic' });
    }
    for (const piece of pl.line.pieces) {
      const { name, faux } = fontName(piece.family, piece.style.bold);
      doc.font(name).fontSize(piece.style.size).fillColor(piece.style.color);
      if (faux) doc.lineWidth(piece.style.size * 0.045).strokeColor(piece.style.color);
      const opts: PDFKit.Mixins.TextOptions = {
        lineBreak: false, baseline: 'alphabetic', oblique: piece.style.oblique ? 10 : false, fill: true, stroke: faux,
        ...(fallback.has(`${name}\u0000${piece.text}`) ? { features: NO_MARK_POSITIONING } : {}),
      };
      try {
        doc.text(piece.text, cx, baseline, opts);
      } catch {
        // Measured with mark positioning off and still refused here: the body face, counted as unprintable.
        for (const ch of piece.text) unprintable.add(ch.codePointAt(0) ?? 0);
        doc.font(fontName('body', false).name).text(piece.text, cx, baseline, { lineBreak: false, baseline: 'alphabetic' });
      }
      cx += piece.width;
    }
    record(pl.line.pieces.map((pc) => pc.text).join(''));
  };
  /** Lines down the page from `top`, with a rule beside ruled paragraphs. Returns the y below the last. */
  const drawLines = (lines: readonly Placed[], x: number, top: number): number => {
    let y = top;
    for (const pl of lines) {
      y += pl.gapBefore;
      if (pl.rule) doc.save().moveTo(x + 1.2, y + 1).lineTo(x + 1.2, y + pl.height - 1).lineWidth(0.8).strokeColor(HAIRLINE).stroke().restore();
      drawLine(pl, x, y);
      y += pl.height;
    }
    return y;
  };

  /* Flowing text, page to page: a heading keeps with its first lines. Returns the y below. */
  let y = MARGIN.top;
  const flow = (lines: readonly Placed[], keepFirst = 1): void => {
    const first = heightOf(lines.slice(0, keepFirst));
    if (y + first > BOTTOM) { newPage(); y = MARGIN.top; }
    for (const pl of lines) {
      if (y + pl.gapBefore + pl.height > BOTTOM) { newPage(); y = MARGIN.top; }
      y = drawLines([pl], MARGIN.left, y);
    }
  };

  /* ── lay everything out first, so the cover can say how many characters could not be printed ── */
  const TABLE_BASE = 7.4;
  const totalWeight = model.table.columns.reduce((n, c) => n + c.weight, 0);
  const colW = model.table.columns.map((c) => (c.weight / totalWeight) * CONTENT_W);
  const colX = colW.map((_, i) => MARGIN.left + colW.slice(0, i).reduce((n, w) => n + w, 0));
  const rows = model.table.rows.map((r) => ({
    row: r,
    cells: r.cells.map((cell, i) => place(cell, (colW[i] ?? 40) - CELL_PAD.x * 2, TABLE_BASE)),
  }));
  const headCells = model.table.columns.map((c, i) => place(
    [{ spans: [{ text: c.title.toUpperCase(), role: 'strong' }, ...(c.mark === null ? [] : [{ text: ` ${c.mark}`, role: 'mark' as const }])] }],
    (colW[i] ?? 40) - CELL_PAD.x * 2, 6.6,
  ));
  const headH = Math.max(...headCells.map(heightOf)) + CELL_PAD.y * 2;
  const SECTION_BASE = 8.4;
  const sections = model.sections.map((s) => ({
    title: place([{ spans: [{ text: s.title.toUpperCase(), role: 'strong' }] }], CONTENT_W, 8.6),
    body: place(s.paragraphs, CONTENT_W, SECTION_BASE),
  }));

  /* ── the cover: laid out whole first, so its note can count every character the file cannot print ── */
  const COVER_BASE = 9;
  const LABEL_W = 92;
  const leftW = CONTENT_W * 0.56;
  const boxX = MARGIN.left + leftW + 18;
  const boxW = CONTENT_W - leftW - 18;
  const cover = {
    letterhead: place([{ spans: [{ text: model.cover.letterhead.toUpperCase(), role: 'mark' }] }], CONTENT_W, 9.5),
    sample: model.cover.sample === null ? null : place([model.cover.sample], CONTENT_W - 12, 8.6),
    heading: place([{ spans: [{ text: model.cover.heading, role: 'text' }] }], CONTENT_W, 12),
    production: place([{ spans: [{ text: model.cover.production, role: 'strong' }] }], CONTENT_W, 20),
    facts: model.cover.facts.map((f) => ({
      label: place([{ spans: [{ text: f.label.toUpperCase(), role: 'mark' }] }], LABEL_W - 6, COVER_BASE),
      value: place([f.value], leftW - LABEL_W, COVER_BASE),
    })),
    decisionLabel: place([{ spans: [{ text: 'DECISION', role: 'mark' }] }], boxW - 20, COVER_BASE),
    headline: place([{ spans: [{ text: model.cover.decision.headline, role: 'strong' }] }], boxW - 20, 15),
    decision: place(model.cover.decision.paragraphs, boxW - 20, 8.6),
  };
  const runLeft = place([{ spans: [{ text: model.running.left, role: 'mark' }] }], CONTENT_W * 0.55, 8);
  const runRight = place([{ spans: [{ text: model.running.right, role: 'mark' }] }], CONTENT_W * 0.42, 8);
  const footer = place([{ spans: [{ text: model.footer, role: 'mark' }] }], CONTENT_W - 90, 8);
  const notes = [...model.cover.notes];
  if (unprintable.size > 0) {
    const n = unprintable.size;
    notes.push({ spans: [{ text: `${n} different character${n === 1 ? ' is' : 's are'} in a script no font in this file holds, and print${n === 1 ? 's' : ''} as an empty box. The approval page shows ${n === 1 ? 'it' : 'them'} as written.`, role: 'small' }] });
  }
  const notesPlaced = place(notes, CONTENT_W, COVER_BASE);

  newPage();
  y = MARGIN.top - 14;
  y = drawLines(cover.letterhead, MARGIN.left, y) + 4;
  if (cover.sample !== null) {
    const h = heightOf(cover.sample) + 8;
    doc.save().rect(MARGIN.left, y, CONTENT_W, h).lineWidth(1).strokeColor(INK).stroke().restore();
    drawLines(cover.sample, MARGIN.left + 6, y + 4);
    y += h + 6;
  }
  y = drawLines(cover.heading, MARGIN.left, y);
  y = drawLines(cover.production, MARGIN.left, y) + 4;
  doc.save().moveTo(MARGIN.left, y).lineTo(MARGIN.left + CONTENT_W, y).lineWidth(1.4).strokeColor(INK).stroke().restore();
  y += 12;

  const factsH = cover.facts.reduce((n, f) => n + Math.max(heightOf(f.label), heightOf(f.value)) + 3, 0);
  const boxH = heightOf(cover.decisionLabel) + heightOf(cover.headline) + 6 + heightOf(cover.decision) + 20;
  const stateInk = STATE_INK[model.cover.decision.state];
  for (const pl of cover.headline) for (const pc of pl.line.pieces) pc.style = { ...pc.style, color: stateInk };
  if (y + Math.max(factsH, boxH) <= BOTTOM) {
    let fy = y;
    for (const f of cover.facts) {
      drawLines(f.label, MARGIN.left, fy + 0.6);
      const end = drawLines(f.value, MARGIN.left + LABEL_W, fy);
      fy = Math.max(end, fy + heightOf(f.label)) + 3;
    }
    doc.save().rect(boxX, y, boxW, boxH).lineWidth(1.6).strokeColor(stateInk).stroke().restore();
    let by = drawLines(cover.decisionLabel, boxX + 10, y + 10);
    by = drawLines(cover.headline, boxX + 10, by) + 6;
    drawLines(cover.decision, boxX + 10, by);
    y = Math.max(fy, y + boxH) + 10;
  } else {
    // Too much to sit side by side on one page (a long run of decisions): the same words, one after the other.
    for (const f of cover.facts) flow([...f.label, ...f.value], 2);
    y += 8;
    flow([...cover.decisionLabel, ...cover.headline, ...cover.decision], 2);
    y += 10;
  }
  if (notesPlaced.length > 0) { flow(notesPlaced); y += 6; }

  /* ── the sections, flowing ── */
  for (const s of sections) {
    y += 8;
    if (y + heightOf(s.title) + heightOf(s.body.slice(0, 2)) > BOTTOM) { newPage(); y = MARGIN.top; }
    doc.save().moveTo(MARGIN.left, y - 3).lineTo(MARGIN.left + CONTENT_W, y - 3).lineWidth(0.6).strokeColor(HAIRLINE).stroke().restore();
    y = drawLines(s.title, MARGIN.left, y) + 1;
    flow(s.body);
  }

  /* ── the table: always from the top of a page ── */
  let splitRows = 0;
  const drawHeader = (): void => {
    doc.save().rect(MARGIN.left, y, CONTENT_W, headH).fill(HEAD_FILL).restore();
    headCells.forEach((cell, i) => { drawLines(cell, (colX[i] ?? 0) + CELL_PAD.x, y + CELL_PAD.y); });
    gridLines(y, headH);
    y += headH;
  };
  const gridLines = (top: number, h: number): void => {
    doc.save().lineWidth(0.5).strokeColor(HAIRLINE);
    doc.rect(MARGIN.left, top, CONTENT_W, h).stroke();
    for (let i = 1; i < colX.length; i += 1) doc.moveTo(colX[i] ?? 0, top).lineTo(colX[i] ?? 0, top + h).stroke();
    doc.restore();
  };
  const tablePage = (): void => { newPage(); y = MARGIN.top; drawHeader(); };
  tablePage();
  const bodyH = BOTTOM - MARGIN.top - headH;

  for (const { row, cells } of rows) {
    let remaining = cells.map((c) => [...c]);
    let continued = false;
    for (;;) {
      const need = Math.max(...remaining.map(heightOf)) + CELL_PAD.y * 2;
      const avail = BOTTOM - y;
      if (need <= avail) {
        remaining.forEach((cell, i) => { drawLines(cell, (colX[i] ?? 0) + CELL_PAD.x, y + CELL_PAD.y); });
        gridLines(y, need);
        y += need;
        break;
      }
      // Whole on the next page when it fits on one; a sliver is never left behind.
      if (need <= bodyH || avail < bodyH * 0.3) { tablePage(); continue; }
      // Taller than a page: as many lines of each cell as fit, the rest on the next page under the repeated header.
      const room = avail - CELL_PAD.y * 2;
      const taken = remaining.map((cell) => {
        let h = 0; let k = 0;
        while (k < cell.length) {
          const pl = cell[k];
          if (pl === undefined || h + pl.gapBefore + pl.height > room) break;
          h += pl.gapBefore + pl.height; k += 1;
        }
        return k;
      });
      if (taken.every((k) => k === 0)) throw new Error(`impossible: no line of row ${row.key} fits on an empty page`);
      remaining.forEach((cell, i) => { drawLines(cell.slice(0, taken[i] ?? 0), (colX[i] ?? 0) + CELL_PAD.x, y + CELL_PAD.y); });
      gridLines(y, avail);
      if (!continued) splitRows += 1;
      continued = true;
      remaining = remaining.map((cell, i) => {
        const rest = cell.slice(taken[i] ?? 0);
        const head = rest[0];
        return head === undefined ? rest : [{ ...head, gapBefore: 0 }, ...rest.slice(1)];
      });
      // The scene cell names the row it continues, so the next page is never a row without a scene.
      remaining[0] = place([
        { spans: [{ text: row.label, role: 'strong' }] },
        { spans: [{ text: 'continued from the page before', role: 'mark' }] },
      ], (colW[0] ?? 40) - CELL_PAD.x * 2, TABLE_BASE);
      tablePage();
    }
  }

  /* ── every page: the running header and "Page x of y" ── */
  const range = doc.bufferedPageRange();
  const total = range.count;
  for (let i = 0; i < total; i += 1) {
    doc.switchToPage(range.start + i);
    onPage = i;
    if (i > 0) {
      drawLines(runLeft.slice(0, 1), MARGIN.left, 18);
      const rightLine = runRight[0];
      if (rightLine !== undefined) drawLines([rightLine], MARGIN.left + CONTENT_W - rightLine.line.width - rightLine.indent, 18);
      doc.save().moveTo(MARGIN.left, 32).lineTo(MARGIN.left + CONTENT_W, 32).lineWidth(0.5).strokeColor(HAIRLINE).stroke().restore();
    }
    const fy = PAGE.height - MARGIN.bottom + 12;
    drawLines(footer.slice(0, 2), MARGIN.left, fy);
    const number = place([{ spans: [{ text: `Page ${i + 1} of ${total}`, role: 'strong' }] }], 120, 8)[0];
    if (number !== undefined) drawLines([number], MARGIN.left + CONTENT_W - number.line.width, fy);
  }

  doc.end();
  await finished;
  return {
    bytes: Buffer.concat(chunks), pages: total, unprintable: [...unprintable].map((cp) => String.fromCodePoint(cp)), unshaped, splitRows, pageText,
  };
}
