/**
 * Renderer for synthetic scripts a-h: one hand-written Fountain source becomes
 * a PDF, a plain-text export and a Final Draft file, each laid out the way the
 * tool that writes that format would lay it out.
 *
 * DELIBERATELY INDEPENDENT OF THE PARSER. This file reads Fountain with its own
 * reader and never imports from src/: a renderer sharing the parser's reading
 * would reproduce the parser's mistakes in the artifact, and the comparison
 * would then pass on exactly the inputs it exists to catch.
 *
 * Geometry is the corpus renderer's (test/tools/render-pdf.ts): US Letter,
 * Courier 12pt, 1.5in left margin, 12pt leading, 55 body rows a page, column N
 * at 1.5in + N * 7.2pt. Element columns follow the standard template — action
 * 0, dialogue 10, parenthetical 16, cue 22, transitions flush right at 60.
 */
import { createWriteStream } from 'node:fs';
import PDFDocument from 'pdfkit';

import { baseDocOptions, CHAR_WIDTH, LEFT_MARGIN, LINE_HEIGHT, TOP_MARGIN } from '../../tools/render-pdf.js';

// ---------------------------------------------------------------------------
// Fountain -> elements
// ---------------------------------------------------------------------------

export type SpeechLine = { kind: 'dialogue' | 'paren' | 'lyric'; text: string };

export type Element =
  | { t: 'heading'; text: string; number: string | null }
  | { t: 'action'; text: string }
  | { t: 'centered'; text: string }
  | { t: 'transition'; text: string }
  | { t: 'speech'; cue: string; dual: boolean; lines: SpeechLine[] }
  | { t: 'pagebreak' };

export interface Script {
  title: Record<string, string>;
  elements: Element[];
}

/** Fountain: a heading begins INT, EXT, EST, INT./EXT, INT/EXT or I/E, then a dot or space. */
const RE_HEADING = /^(INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)[.\s]/i;
/** Fountain: `#12A#` at the end of a heading is its scene number. */
const RE_SCENE_NUMBER = /\s*#([^#]+)#\s*$/;

const isUpper = (s: string): boolean => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s.replace(/\([^)]*\)/g, ''));

/** Strip Fountain emphasis and notes; they are markup, not text. */
function clean(s: string): string {
  return s.replace(/\[\[[^\]]*\]\]/g, '').replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1').replace(/_([^_]+)_/g, '$1').trimEnd();
}

export function readFountain(source: string): Script {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const title: Record<string, string> = {};
  let i = 0;
  if (/^[A-Za-z][A-Za-z ]*:/.test(lines[0] ?? '')) {
    let key = '';
    for (; i < lines.length && (lines[i] ?? '').trim() !== ''; i += 1) {
      const line = lines[i] ?? '';
      const kv = /^([A-Za-z][A-Za-z ]*):\s*(.*)$/.exec(line);
      if (kv && !/^\s/.test(line)) {
        key = (kv[1] ?? '').toLowerCase();
        title[key] = (kv[2] ?? '').trim();
      } else if (key !== '') {
        title[key] = `${title[key] ?? ''}\n${line.trim()}`.trim();
      }
    }
  }

  // Paragraphs: runs of non-blank lines.
  const paragraphs: string[][] = [];
  let current: string[] = [];
  let boneyard = false;
  for (; i < lines.length; i += 1) {
    const raw = lines[i] ?? '';
    if (boneyard) {
      if (raw.includes('*/')) boneyard = false;
      continue;
    }
    if (raw.trim().startsWith('/*')) {
      if (!raw.includes('*/')) boneyard = true;
      continue;
    }
    if (raw.trim() === '') {
      if (current.length > 0) paragraphs.push(current);
      current = [];
    } else {
      current.push(raw.trim());
    }
  }
  if (current.length > 0) paragraphs.push(current);

  const elements: Element[] = [];
  for (const para of paragraphs) {
    const first = para[0] ?? '';
    if (/^={3,}$/.test(first)) {
      elements.push({ t: 'pagebreak' });
      continue;
    }
    if (first.startsWith('#') || (first.startsWith('=') && !first.startsWith('==='))) continue; // section, synopsis
    if (para.length === 1 && ((first.startsWith('.') && !first.startsWith('..')) || RE_HEADING.test(first))) {
      const body = first.startsWith('.') ? first.slice(1) : first;
      const m = RE_SCENE_NUMBER.exec(body);
      elements.push({ t: 'heading', text: clean(m ? body.slice(0, m.index) : body).trim(), number: m?.[1]?.trim() ?? null });
      continue;
    }
    if (para.length === 1 && first.startsWith('>') && first.endsWith('<')) {
      elements.push({ t: 'centered', text: clean(first.slice(1, -1)).trim() });
      continue;
    }
    if (para.length === 1 && (first.startsWith('>') || (isUpper(first) && /TO:$/.test(first)))) {
      elements.push({ t: 'transition', text: clean(first.replace(/^>\s*/, '')) });
      continue;
    }
    const forced = first.startsWith('@');
    if (para.length >= 2 && (forced || (isUpper(first) && !first.startsWith('!')))) {
      let cue = forced ? first.slice(1).trim() : first;
      const dual = cue.endsWith('^');
      if (dual) cue = cue.slice(0, -1).trim();
      const body: SpeechLine[] = para.slice(1).map((l) =>
        l.startsWith('(') ? { kind: 'paren', text: clean(l) } : l.startsWith('~') ? { kind: 'lyric', text: clean(l.slice(1).trim()) } : { kind: 'dialogue', text: clean(l) },
      );
      elements.push({ t: 'speech', cue, dual, lines: body });
      continue;
    }
    for (const line of para) {
      const text = clean(line.startsWith('!') ? line.slice(1) : line.startsWith('~') ? line.slice(1).trim() : line);
      if (text !== '') elements.push({ t: 'action', text });
    }
  }
  return { title, elements };
}

/** What the author wrote, per scene — used only to cross-check a hand-written truth. */
export function sceneSkeleton(script: Script): { heading: string; number: string | null; speakers: string[] }[] {
  const out: { heading: string; number: string | null; speakers: string[] }[] = [];
  for (const el of script.elements) {
    if (el.t === 'heading') out.push({ heading: el.text, number: el.number, speakers: [] });
    else if (el.t === 'speech') {
      const scene = out[out.length - 1];
      const name = el.cue.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
      if (scene && !scene.speakers.includes(name)) scene.speakers.push(name);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Elements -> rows of positioned runs
// ---------------------------------------------------------------------------

export interface Run { col: number; text: string }
export type Row = Run[];

const WIDTH = 60;
const COL = { action: 0, dialogue: 10, paren: 16, cue: 22 } as const;
const WRAP = { action: 60, dialogue: 35, paren: 25 } as const;
/** Dual dialogue: two columns of 28, cues indented inside each. */
const DUAL = { left: { dialogue: 0, paren: 4, cue: 10 }, right: { dialogue: 31, paren: 35, cue: 41 }, wrap: 27, parenWrap: 22 } as const;
/** Scene numbers in the margins: about 0.9in from the left edge and 7.6in. */
const NUM_LEFT = -6;
const NUM_RIGHT = 61;

export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter((w) => w !== '')) {
    if (line === '') line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line !== '') out.push(line);
  return out.length === 0 ? [''] : out;
}

type BlockKind = 'heading' | 'action' | 'speech' | 'dual' | 'transition' | 'centered' | 'pagebreak';

interface Block {
  kind: BlockKind;
  rows: Row[];
  /** For speech: the cue text (for a `(CONT'D)` after a page break) and the first body row. */
  cue?: string;
  sceneNumber?: string | null;
}

function speechRows(cue: string, lines: SpeechLine[], at: { dialogue: number; paren: number; cue: number }, dw: number, pw: number): Row[] {
  const rows: Row[] = [[{ col: at.cue, text: cue }]];
  for (const l of lines) {
    if (l.kind === 'paren') for (const w of wrap(l.text, pw)) rows.push([{ col: at.paren, text: w }]);
    else for (const w of wrap(l.text, dw)) rows.push([{ col: at.dialogue, text: w }]);
  }
  return rows;
}

export function toBlocks(script: Script): Block[] {
  const blocks: Block[] = [];
  const els = script.elements;
  for (let k = 0; k < els.length; k += 1) {
    const el = els[k];
    if (!el) continue;
    switch (el.t) {
      case 'pagebreak':
        blocks.push({ kind: 'pagebreak', rows: [] });
        break;
      case 'heading': {
        const row: Row = [{ col: COL.action, text: el.text }];
        if (el.number !== null) row.unshift({ col: NUM_LEFT, text: el.number }), row.push({ col: NUM_RIGHT, text: el.number });
        blocks.push({ kind: 'heading', rows: [row], sceneNumber: el.number });
        break;
      }
      case 'action':
        blocks.push({ kind: 'action', rows: wrap(el.text, WRAP.action).map((t) => [{ col: COL.action, text: t }]) });
        break;
      case 'centered':
        blocks.push({ kind: 'centered', rows: wrap(el.text, 40).map((t) => [{ col: Math.max(0, Math.floor((WIDTH - t.length) / 2)), text: t }]) });
        break;
      case 'transition':
        blocks.push({ kind: 'transition', rows: [[{ col: WIDTH - el.text.length, text: el.text }]] });
        break;
      case 'speech': {
        const next = els[k + 1];
        if (next && next.t === 'speech' && next.dual) {
          const left = speechRows(el.cue, el.lines, DUAL.left, DUAL.wrap, DUAL.parenWrap);
          const right = speechRows(next.cue, next.lines, DUAL.right, DUAL.wrap, DUAL.parenWrap);
          const rows: Row[] = [];
          for (let r = 0; r < Math.max(left.length, right.length); r += 1) rows.push([...(left[r] ?? []), ...(right[r] ?? [])]);
          blocks.push({ kind: 'dual', rows });
          k += 1;
        } else {
          blocks.push({ kind: 'speech', rows: speechRows(el.cue, el.lines, COL, WRAP.dialogue, WRAP.paren), cue: el.cue });
        }
        break;
      }
    }
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export interface PaginateOptions {
  /** Body rows a page. */
  rows: number;
  /** Shooting-script furniture: (CONTINUED) / CONTINUED: across a mid-scene break. */
  shooting: boolean;
}

/** Name in a cue, extensions removed, for the `(CONT'D)` cue on the next page. */
const cueName = (cue: string): string => cue.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();

export function paginate(blocks: Block[], o: PaginateOptions): Row[][] {
  const pages: Row[][] = [];
  let page: Row[] = [];
  let scene: string | null = null;
  let inScene = false;
  // Rows kept free at the foot for `(CONTINUED)` in a shooting script.
  const foot = o.shooting ? 2 : 0;
  const room = (): number => o.rows - foot - page.length;

  const breakPage = (continuing: boolean): void => {
    if (o.shooting && continuing && inScene) {
      page.push([], [{ col: WIDTH - '(CONTINUED)'.length, text: '(CONTINUED)' }]);
    }
    pages.push(page);
    page = [];
    if (o.shooting && continuing && inScene) {
      const row: Row = [{ col: 0, text: 'CONTINUED:' }];
      if (scene !== null) row.unshift({ col: NUM_LEFT, text: scene }), row.push({ col: NUM_RIGHT, text: scene });
      page.push(row, []);
    }
  };

  for (let b = 0; b < blocks.length; b += 1) {
    const block = blocks[b];
    if (!block) continue;
    if (block.kind === 'pagebreak') {
      if (page.length > 0) breakPage(false);
      continue;
    }
    const afterContinued = page.length === 2 && page[1]?.length === 0 && (page[0] ?? []).some((r) => r.text === 'CONTINUED:');
    const gap = page.length === 0 || afterContinued ? 0 : 1;
    let need = gap + block.rows.length;
    if (block.kind === 'heading') {
      // A heading never sits alone at the foot: keep it with two rows of what follows.
      const next = blocks[b + 1];
      need += 1 + Math.min(2, next?.rows.length ?? 0);
    }
    if (need <= room()) {
      if (gap === 1) page.push([]);
      page.push(...block.rows);
      if (block.kind === 'heading') {
        scene = block.sceneNumber ?? null;
        inScene = true;
      }
      continue;
    }

    // Does not fit.
    const avail = room() - gap;
    if (block.kind === 'speech' && block.cue !== undefined) {
      const body = block.rows.slice(1);
      // Industry rule: at least two lines of the speech either side of the break, and never end a page on a parenthetical.
      let k = Math.min(body.length - 2, avail - 2);
      while (k >= 2 && (body[k - 1]?.[0]?.col ?? 0) === COL.paren) k -= 1;
      if (k >= 2) {
        if (gap === 1) page.push([]);
        page.push(block.rows[0] ?? [], ...body.slice(0, k), [{ col: COL.cue, text: '(MORE)' }]);
        breakPage(true);
        page.push([{ col: COL.cue, text: `${cueName(block.cue)} (CONT'D)` }], ...body.slice(k));
        continue;
      }
    }
    if (block.kind === 'action' && block.rows.length > 4 && avail >= 2) {
      if (gap === 1) page.push([]);
      page.push(...block.rows.slice(0, avail));
      breakPage(true);
      page.push(...block.rows.slice(avail));
      continue;
    }
    breakPage(block.kind !== 'heading');
    page.push(...block.rows);
    if (block.kind === 'heading') {
      scene = block.sceneNumber ?? null;
      inScene = true;
    }
  }
  if (page.length > 0) pages.push(page);
  return pages;
}

// ---------------------------------------------------------------------------
// Writers
// ---------------------------------------------------------------------------

export interface TitlePage { title: string; credit: string; author: string; contact: string }

function titleRows(t: TitlePage): Row[] {
  const rows: Row[] = Array.from({ length: 50 }, () => []);
  const centre = (s: string): Run => ({ col: Math.max(0, Math.floor((WIDTH - s.length) / 2)), text: s });
  rows[18] = [centre(t.title.toUpperCase())];
  rows[21] = [centre(t.credit)];
  rows[23] = [centre(t.author)];
  rows[46] = [{ col: 0, text: t.contact }];
  return rows;
}

export interface WriteOptions {
  title: TitlePage | null;
  /** True when headings carry numbers: the text export shifts right so the left number fits. */
  numbered: boolean;
}

/** Plain-text export: columns as spaces, pages split by form feed, page number at the head of pages 2+. */
export function toText(pages: Row[][], o: WriteOptions): string {
  const shift = o.numbered ? -NUM_LEFT : 0;
  const line = (row: Row): string => {
    let s = '';
    for (const run of [...row].sort((a, b) => a.col - b.col)) {
      const col = run.col + shift;
      if (s.length < col) s = s.padEnd(col);
      else if (s.length > 0) s += ' ';
      s += run.text;
    }
    return s;
  };
  const out: string[] = [];
  if (o.title !== null) out.push(titleRows(o.title).map(line).join('\n').replace(/\n+$/, ''));
  pages.forEach((rows, i) => {
    const head = i === 0 ? [] : [`${' '.repeat(WIDTH - String(i + 1).length - 1 + shift)}${i + 1}.`, ''];
    out.push([...head, ...rows.map(line)].join('\n'));
  });
  return `${out.join('\n\f\n')}\n`;
}

/** PDF with real geometry: every run its own text object, so dual columns and margin numbers arrive as fragments. */
export async function toPdf(pages: Row[][], o: WriteOptions, outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  const draw = (rows: Row[], pageNumber: number | null): void => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font('Courier').fontSize(12);
    if (pageNumber !== null) {
      const s = `${pageNumber}.`;
      doc.text(s, LEFT_MARGIN + (WIDTH - s.length) * CHAR_WIDTH, TOP_MARGIN - 2 * LINE_HEIGHT, { lineBreak: false });
    }
    rows.forEach((row, r) => {
      for (const run of row) {
        doc.text(run.text, LEFT_MARGIN + run.col * CHAR_WIDTH, TOP_MARGIN + r * LINE_HEIGHT, { lineBreak: false });
      }
    });
  };
  if (o.title !== null) draw(titleRows(o.title), null);
  pages.forEach((rows, i) => draw(rows, i === 0 ? null : i + 1));
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Final Draft 8+ XML. Dual dialogue is wrapped the way Final Draft wraps it: a bare Paragraph around DualDialogue. */
export function toFdx(script: Script, t: TitlePage | null): string {
  const p = (type: string, text: string, extra = ''): string =>
    `    <Paragraph${extra} Type="${type}">\n      <Text>${xml(text)}</Text>\n    </Paragraph>`;
  const speech = (cue: string, lines: SpeechLine[], indent: string): string[] => [
    `${indent}${p('Character', cue).replace(/\n/g, `\n${indent}`)}`,
    ...lines.map((l) => `${indent}${p(l.kind === 'paren' ? 'Parenthetical' : 'Dialogue', l.text).replace(/\n/g, `\n${indent}`)}`),
  ];
  const body: string[] = [];
  const els = script.elements;
  for (let k = 0; k < els.length; k += 1) {
    const el = els[k];
    if (!el) continue;
    if (el.t === 'heading') body.push(p('Scene Heading', el.text, el.number === null ? '' : ` Number="${xml(el.number)}"`));
    else if (el.t === 'action') body.push(p('Action', el.text));
    else if (el.t === 'centered') body.push(p('Action', el.text, ' Alignment="Center"'));
    else if (el.t === 'transition') body.push(p('Transition', el.text));
    else if (el.t === 'speech') {
      const next = els[k + 1];
      if (next && next.t === 'speech' && next.dual) {
        body.push('    <Paragraph>', '      <DualDialogue>', ...speech(el.cue, el.lines, '    '), ...speech(next.cue, next.lines, '    '), '      </DualDialogue>', '    </Paragraph>');
        k += 1;
      } else body.push(...speech(el.cue, el.lines, ''));
    }
  }
  const title = t === null ? '' : [
    '  <TitlePage>', '    <Content>',
    p('Action', t.title.toUpperCase(), ' Alignment="Center"'),
    p('Action', t.credit, ' Alignment="Center"'),
    p('Action', t.author, ' Alignment="Center"'),
    '    </Content>', '  </TitlePage>',
  ].join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
    '<FinalDraft DocumentType="Script" Template="No" Version="5">',
    '  <Content>',
    ...body,
    '  </Content>',
    title,
    '</FinalDraft>',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Plain documents (not screenplays): a word-processor page
// ---------------------------------------------------------------------------

export interface PlainOptions {
  font: 'Helvetica' | 'Courier';
  size: number;
  leading: number;
  left: number;
  top: number;
  rowsPerPage: number;
  /** Width of one source column in points, for text indented with spaces. */
  colWidth: number;
  /** Page number centred in the footer, as a word processor prints it. */
  footerNumbers: boolean;
}

/**
 * Render a plain document the way a word processor prints it: each source line
 * is a paragraph, WRAPPED to the text block (1in right margin) at the font's
 * real advance widths; a line holding several spans separated by three or more
 * spaces (a tab stop in the original) puts each span at its own column and is
 * not wrapped. Paginated at form feeds or every `rowsPerPage` rows.
 */
export async function plainToPdf(source: string, o: PlainOptions, outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  doc.font(o.font).fontSize(o.size);
  const right = 612 - 72;
  type Placed = { x: number; text: string }[];
  /** Source line -> physical rows. */
  const layout = (raw: string): Placed[] => {
    const spans: { col: number; text: string }[] = [];
    const re = /\S+(?: {1,2}\S+)*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) spans.push({ col: m.index, text: m[0] });
    if (spans.length === 0) return [[]];
    if (spans.length > 1) return [spans.map((sp) => ({ x: o.left + sp.col * o.colWidth, text: sp.text }))];
    const only = spans[0] ?? { col: 0, text: '' };
    const x = o.left + only.col * o.colWidth;
    const rows: Placed[] = [];
    let line = '';
    for (const word of only.text.split(' ')) {
      const next = line === '' ? word : `${line} ${word}`;
      if (line !== '' && x + doc.widthOfString(next) > right) {
        rows.push([{ x, text: line }]);
        line = word;
      } else line = next;
    }
    rows.push([{ x, text: line }]);
    return rows;
  };
  const pages: Placed[][] = [];
  let cur: Placed[] = [];
  for (const raw of source.replace(/\n+$/, '').split('\n')) {
    if (raw.includes('\f')) {
      pages.push(cur);
      cur = [];
      continue;
    }
    for (const row of layout(raw)) {
      if (cur.length >= o.rowsPerPage) {
        pages.push(cur);
        cur = [];
      }
      cur.push(row);
    }
  }
  if (cur.length > 0) pages.push(cur);
  pages.forEach((rows, p) => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font(o.font).fontSize(o.size);
    rows.forEach((row, r) => {
      for (const run of row) doc.text(run.text, run.x, o.top + r * o.leading, { lineBreak: false });
    });
    if (o.footerNumbers) {
      const s = String(p + 1);
      doc.text(s, 306 - doc.widthOfString(s) / 2, 792 - 48, { lineBreak: false });
    }
  });
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}
