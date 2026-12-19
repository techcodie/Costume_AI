/**
 * A SMALL BOOK FOR THE LIBRARY TOUR: pages of plain text written out as a real
 * PDF with a text layer, so the Research shelf reads it page by page exactly as
 * it reads a book somebody uploads.
 *
 * Zero dependencies: one Helvetica font, one content stream per page, and a
 * cross-reference table whose offsets are counted, not guessed — a wrong
 * offset is a file some readers open and others refuse. promo-timeline.test.ts
 * checks every offset lands on its object.
 *
 * Printable ASCII only. Helvetica's built-in encoding covers it, and anything
 * else would need an embedded font; a book page that silently lost its accents
 * would be searched for words it no longer contains.
 */

const WRAP = 78;
const LEADING = 16;
const TOP = 720;
const LEFT = 72;
const LINES_PER_PAGE = 40;

/** PDF string escaping: backslash and both parentheses. */
export function pdfString(text: string): string {
  return `(${text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

/** Word-wrapped lines of at most `width` characters; a longer word stands on its own line. */
export function wrap(text: string, width = WRAP): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter((w) => w !== '')) {
      if (line === '') line = word;
      else if (line.length + 1 + word.length <= width) line += ` ${word}`;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}

/** The PDF bytes for these pages. Throws on anything it would have to drop. */
export function bookPdf(pages: readonly string[]): Uint8Array {
  if (pages.length === 0) throw new Error('a book needs at least one page');
  for (const [i, page] of pages.entries()) {
    const bad = [...page].find((ch) => ch !== '\n' && (ch < ' ' || ch > '~'));
    if (bad !== undefined) throw new Error(`page ${i + 1}: only printable ASCII can be written without an embedded font (found U+${bad.codePointAt(0)?.toString(16).padStart(4, '0')})`);
    if (wrap(page).length > LINES_PER_PAGE) throw new Error(`page ${i + 1}: more than ${LINES_PER_PAGE} lines will not fit on one page`);
  }

  const n = pages.length;
  const fontObj = 3 + 2 * n;
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`);
  for (const [i, page] of pages.entries()) {
    const shown = wrap(page).map((l) => `${pdfString(l)} Tj T*`).join(' ');
    const stream = `BT /F1 12 Tf ${LEADING} TL ${LEFT} ${TOP} Td ${shown} ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + 2 * i} 0 R /Resources << /Font << /F1 ${fontObj} 0 R >> >> >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  // ASCII throughout, so a string's length IS its byte length and the offsets below are exact.
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [i, o] of objects.entries()) {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}
