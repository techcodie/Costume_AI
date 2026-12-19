/**
 * Layout for the synthetic scripts i-o: one authored structure, rendered to
 * plain text at screenplay geometry, to Fountain, and to Final Draft XML.
 *
 * The TRUTH for each script is authored alongside its content (who speaks in
 * each scene is the set of cues the author wrote, minus anything the author
 * marked as not a person). Nothing here reads a rendered script back — the
 * truth never comes from parsing, ours or the parser's.
 *
 * Text geometry follows the corpus fixtures (see test/corpus/scripts/
 * text-standard.txt): action and headings at column 0, cue at column 22,
 * dialogue at column 10, parenthetical at column 15, transitions right-aligned
 * to column 62, page numbers `N.` at column 60 on the first row of every page
 * after the first.
 */

export type Part = string | { paren: string };

export type Block =
  /** A scene heading as the writer typed it. `force` = Fountain needs a leading `.` */
  | { kind: 'heading'; text: string }
  /**
   * A line the writer set above a heading (`SCENE 1` on its own line, a
   * `SEGMENT 3 - ...` label), with `gap` blank lines between it and the heading.
   */
  | { kind: 'preheading'; text: string; gap: number }
  | { kind: 'action'; text: string }
  | { kind: 'dialogue'; cue: string; ext: string | null; parts: Part[] }
  | { kind: 'transition'; text: string }
  /** On-screen text set at the cue margin with nothing spoken under it. */
  | { kind: 'centered'; text: string }
  /** Pre-laid rows (a title block typed into the body). Text/PDF only. */
  | { kind: 'raw'; lines: string[] };

export const COL = { action: 0, cue: 22, dialogue: 10, paren: 15, transitionEnd: 62, pageNo: 60 } as const;
export const WIDTH = { action: 60, dialogue: 35, paren: 26 } as const;

export function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter((w) => w !== '');
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    if (line === '') line = w;
    else if (line.length + 1 + w.length <= width) line = `${line} ${w}`;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line !== '') out.push(line);
  return out;
}

const pad = (col: number, text: string): string => `${' '.repeat(col)}${text}`;

export function cueText(b: { cue: string; ext: string | null }): string {
  return b.ext === null ? b.cue : `${b.cue} (${b.ext})`;
}

/** The rows one block occupies, with no blank lines. */
function blockRows(b: Block, cueCol: number = COL.cue): string[] {
  switch (b.kind) {
    case 'heading':
    case 'preheading':
      return [pad(COL.action, b.text)];
    case 'action':
      return b.text.split('\n').flatMap((para) => wrap(para, WIDTH.action).map((l) => pad(COL.action, l)));
    case 'dialogue': {
      const rows = [pad(cueCol, cueText(b))];
      for (const p of b.parts) {
        if (typeof p === 'string') rows.push(...wrap(p, WIDTH.dialogue).map((l) => pad(COL.dialogue, l)));
        else rows.push(...wrap(p.paren, WIDTH.paren).map((l) => pad(COL.paren, l)));
      }
      return rows;
    }
    case 'transition':
      return [pad(Math.max(0, COL.transitionEnd - b.text.length), b.text)];
    case 'centered':
      return [pad(cueCol, b.text)];
    case 'raw':
      return b.lines;
  }
}

export interface PageOptions {
  linesPerPage: number;
  /** Put `N.` top right on pages after the first. */
  pageNumbers: 'top-right' | 'none' | ((page: number, total: number) => { row: 'top' | 'bottom'; text: string });
  cueCol?: number;
}

/**
 * Paginate blocks into pages of text rows.
 *
 * Industry conventions applied (these are what Final Draft and Fade In do;
 * they are not parser rules):
 *  - a heading is never the last thing on a page; it moves with its body
 *  - a speech split across a page break gets (MORE) under the cue column and
 *    `CUE (CONT'D)` at the top of the next page
 *  - two blank lines before a heading, one between other blocks, none at the
 *    top of a page
 */
export function paginate(blocks: Block[], opts: PageOptions): string[][] {
  const cueCol = opts.cueCol ?? COL.cue;
  const furnitureTop = opts.pageNumbers === 'top-right' ? 2 : typeof opts.pageNumbers === 'function' ? 2 : 0;
  const furnitureBottom = typeof opts.pageNumbers === 'function' ? 2 : 0;
  const capacity = opts.linesPerPage - furnitureTop - furnitureBottom;

  const pages: string[][] = [];
  let cur: string[] = [];
  const flush = (): void => {
    while (cur.length > 0 && (cur[cur.length - 1] ?? '').trim() === '') cur.pop();
    pages.push(cur);
    cur = [];
  };
  const room = (): number => capacity - cur.length;

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b === undefined) continue;
    const blanks = cur.length === 0 ? 0 : b.kind === 'heading' || b.kind === 'preheading' ? 2 : 1;
    // A preheading sits directly on its heading.
    const prev = blocks[i - 1];
    const effBlanks = prev?.kind === 'preheading' && b.kind === 'heading' ? prev.gap : blanks;
    const rows = blockRows(b, cueCol);

    // Keep a heading (and a preheading) with at least two rows of what follows.
    if (b.kind === 'heading' || b.kind === 'preheading') {
      const next = blocks[i + 1];
      const after = next === undefined ? 0 : Math.min(2, blockRows(next, cueCol).length) + 1;
      const extra = b.kind === 'preheading' ? b.gap + 1 + after + 2 : after;
      if (effBlanks + rows.length + extra > room()) flush();
      if (cur.length > 0) for (let k = 0; k < effBlanks; k += 1) cur.push('');
      cur.push(...rows);
      continue;
    }

    if (effBlanks + rows.length <= room()) {
      for (let k = 0; k < effBlanks; k += 1) cur.push('');
      cur.push(...rows);
      continue;
    }

    // Does not fit.
    if (b.kind === 'dialogue' && rows.length >= 4) {
      // cue + at least two lines + (MORE) on this page, at least one after.
      const fit = room() - effBlanks - 1; // minus (MORE)
      if (fit >= 3 && rows.length - fit >= 1) {
        for (let k = 0; k < effBlanks; k += 1) cur.push('');
        // never end the page on a parenthetical
        let cut = fit;
        while (cut > 2 && (rows[cut - 1] ?? '').startsWith(' '.repeat(COL.paren)) && !(rows[cut - 1] ?? '').startsWith(' '.repeat(COL.paren + 1))) cut -= 1;
        cur.push(...rows.slice(0, cut), pad(cueCol, '(MORE)'));
        flush();
        cur.push(pad(cueCol, `${b.cue} (CONT'D)`), ...rows.slice(cut));
        continue;
      }
    }
    if (b.kind === 'action' && rows.length >= 4) {
      const fit = room() - effBlanks;
      if (fit >= 2 && rows.length - fit >= 2) {
        for (let k = 0; k < effBlanks; k += 1) cur.push('');
        cur.push(...rows.slice(0, fit));
        flush();
        cur.push(...rows.slice(fit));
        continue;
      }
    }
    flush();
    cur.push(...rows);
  }
  flush();

  // Furniture.
  const total = pages.length;
  return pages.map((rows, idx) => {
    const n = idx + 1;
    if (opts.pageNumbers === 'top-right') {
      return n === 1 ? ['', '', ...rows] : [pad(COL.pageNo, `${n}.`), '', ...rows];
    }
    if (typeof opts.pageNumbers === 'function') {
      const f = opts.pageNumbers(n, total);
      const body = [...rows];
      while (body.length < capacity) body.push('');
      return f.row === 'top' ? [f.text, '', ...body, '', ''] : ['', '', ...body, '', f.text];
    }
    return rows;
  });
}

/** Join pages the way a plain-text export of a paginated script does: form feeds. */
export function pagesToText(pages: string[][]): string {
  return `${pages.map((p) => p.join('\n')).join('\n\f')}\n`;
}

// ---------------------------------------------------------------------------
// Fountain
// ---------------------------------------------------------------------------

const RE_FOUNTAIN_AUTO_HEADING = /^(INT|EXT|EST|INT\.?\/EXT|I\/E)[.\s]/i;

export function toFountain(title: Record<string, string>, blocks: Block[]): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(title)) out.push(`${k}: ${v}`);
  out.push('');
  for (const b of blocks) {
    switch (b.kind) {
      case 'heading':
        // Fountain only recognises INT/EXT headings unforced; anything else
        // the writer must force with a leading full stop.
        out.push(RE_FOUNTAIN_AUTO_HEADING.test(b.text) ? b.text : `.${b.text}`, '');
        break;
      case 'preheading':
        // A line above a heading is action in Fountain; forced so an
        // all-caps line followed by the heading is not read as a cue.
        out.push(`!${b.text}`, '');
        break;
      case 'action':
        for (const para of b.text.split('\n')) {
          // An all-caps action line followed by text would be a character in
          // Fountain; a writer forces it with `!`.
          const caps = para === para.toUpperCase() && /[A-Z]/.test(para);
          out.push(caps ? `!${para}` : para, '');
        }
        break;
      case 'dialogue': {
        out.push(cueText(b));
        for (const p of b.parts) out.push(typeof p === 'string' ? p : p.paren);
        out.push('');
        break;
      }
      case 'transition':
        out.push(/TO:$/.test(b.text) ? b.text : `> ${b.text}`, '');
        break;
      case 'centered':
        out.push(`> ${b.text} <`, '');
        break;
      case 'raw':
        break;
    }
  }
  return `${out.join('\n').replace(/\n+$/, '')}\n`;
}

// ---------------------------------------------------------------------------
// Final Draft
// ---------------------------------------------------------------------------

const xml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toFdx(blocks: Block[]): string {
  const para = (type: string, text: string, attrs = ''): string =>
    `    <Paragraph Type="${type}"${attrs}>\n      <Text>${xml(text)}</Text>\n    </Paragraph>`;
  const out: string[] = [];
  for (const b of blocks) {
    switch (b.kind) {
      case 'heading':
        out.push(para('Scene Heading', b.text));
        break;
      case 'preheading':
        out.push(para('Action', b.text));
        break;
      case 'action':
        for (const p of b.text.split('\n')) out.push(para('Action', p));
        break;
      case 'dialogue':
        out.push(para('Character', cueText(b)));
        for (const p of b.parts) {
          out.push(typeof p === 'string' ? para('Dialogue', p) : para('Parenthetical', p.paren));
        }
        break;
      case 'transition':
        out.push(para('Transition', b.text));
        break;
      case 'centered':
        out.push(para('Action', b.text, ' Alignment="Center"'));
        break;
      case 'raw':
        break;
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    '<FinalDraft DocumentType="Script" Template="No" Version="5">',
    '',
    '  <Content>',
    '',
    ...out,
    '',
    '  </Content>',
    '',
    '</FinalDraft>',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Authoring helpers
// ---------------------------------------------------------------------------

export const h = (text: string): Block => ({ kind: 'heading', text });
export const pre = (text: string, gap = 0): Block => ({ kind: 'preheading', text, gap });
export const a = (text: string): Block => ({ kind: 'action', text });
export const t = (text: string): Block => ({ kind: 'transition', text });
export const centered = (text: string): Block => ({ kind: 'centered', text });
export const raw = (lines: string[]): Block => ({ kind: 'raw', lines });
export const p = (paren: string): Part => ({ paren: paren.startsWith('(') ? paren : `(${paren})` });
/** `d('RAJAN', 'line')`, `d('RAJAN (V.O.)', ...)` — an extension in brackets is split off. */
export function d(cue: string, ...parts: Part[]): Block {
  const m = /^(.*?)\s*\(([^)]+)\)$/.exec(cue);
  return m === null
    ? { kind: 'dialogue', cue, ext: null, parts }
    : { kind: 'dialogue', cue: m[1] ?? cue, ext: m[2] ?? null, parts };
}
