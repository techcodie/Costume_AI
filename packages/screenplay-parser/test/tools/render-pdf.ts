/**
 * Render a plain-text screenplay fixture to a real PDF at correct screenplay
 * geometry, so the PDF path can be tested against known ground truth.
 *
 * US Letter, Courier 12pt, 1.5" left margin, 1" elsewhere, 55 lines per page.
 * Column N of the source lands at 1.5in + N * 7.2pt, which is exactly what
 * extract/text.ts assumes — so a fixture and its PDF twin should produce the
 * same margins.
 */
import { createWriteStream } from 'node:fs';
import PDFDocument from 'pdfkit';

/**
 * Fixed document metadata.
 *
 * pdfkit stamps CreationDate and ModDate from the clock, so an unpinned
 * generator produces a different binary every run. These fixtures are
 * COMMITTED, and a regeneration that changes every byte turns a real diff into
 * noise nobody reads. Pinned to the date the PDF path was written.
 */
export const FIXED_DATE = new Date(Date.UTC(2026, 7, 12, 0, 0, 0));

export function baseDocOptions(): ConstructorParameters<typeof PDFDocument>[0] {
  return {
    size: 'LETTER',
    margin: 0,
    autoFirstPage: false,
    info: { CreationDate: FIXED_DATE, ModDate: FIXED_DATE, Producer: 'costume-ai fixtures', Creator: 'costume-ai fixtures' },
  };
}

export const POINTS_PER_INCH = 72;
export const LEFT_MARGIN = 1.5 * POINTS_PER_INCH;
export const TOP_MARGIN = 1 * POINTS_PER_INCH;
export const CHAR_WIDTH = 7.2;
export const LINE_HEIGHT = 12;
export const LINES_PER_PAGE = 55;

export interface RenderOptions {
  /** Path to an embedded font, for the Devanagari fixture. */
  font?: string;
  /** Face name inside a .ttc collection. */
  fontFace?: string;
  /** Fixed lines per page, when the source has no form feeds. */
  linesPerPage?: number;
  /**
   * Break pages at the source's own printed page numbers instead of every
   * `linesPerPage` lines.
   *
   * A printed page number sits at the TOP OF A PHYSICAL PAGE — that is what it
   * means. A source whose furniture declares pages 22, 23, 24 must therefore
   * render to three physical pages, and paginating it at a fixed 55 lines
   * instead produced an artifact no PDF producer could emit: TWO printed
   * numbers on physical page one and NONE on page three. The parser reads the
   * first number on each page, correctly, so page two reported "24" while its
   * content was printed page 23, and every page attribution after it slid.
   *
   * Derived from the source rather than passed as line numbers, so it cannot
   * rot when the fixture is edited.
   */
  alignPagesToPrintedNumbers?: boolean;
}

/**
 * A page-number line: right-positioned, and nothing but a number.
 *
 * Deliberately stricter than the parser's own furniture test — this decides
 * where to CUT, and a false positive here silently reshapes the artifact.
 */
const RE_PRINTED_PAGE_NUMBER = /^\s{30,}\(?\d{1,3}[A-Z]?\)?\.?\s*$/;

/** Split a source into pages, one per printed page number. */
function splitAtPrintedNumbers(lines: string[]): string[][] {
  const pages: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (RE_PRINTED_PAGE_NUMBER.test(line) && current.some((l) => l.trim() !== '')) {
      pages.push(current);
      current = [];
    }
    current.push(line);
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

export async function renderTextToPdf(
  source: string,
  outPath: string,
  options: RenderOptions = {},
): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);

  if (options.font) {
    // A .ttc is a collection; pdfkit needs the face name to pick one out.
    if (options.font.endsWith('.ttc') && options.fontFace) {
      doc.registerFont('body', options.font, options.fontFace);
    } else {
      doc.registerFont('body', options.font);
    }
  }

  // Split on form feeds first; then on the source's own printed page numbers
  // if asked; otherwise paginate every LINES_PER_PAGE lines.
  const pages = source.includes('\f')
    ? source.split('\f').map((p) => p.replace(/^\n+|\n+$/g, '').split('\n'))
    : options.alignPagesToPrintedNumbers === true
      ? splitAtPrintedNumbers(source.replace(/\n+$/, '').split('\n'))
      : chunk(source.replace(/\n+$/, '').split('\n'), options.linesPerPage ?? LINES_PER_PAGE);

  for (const pageLines of pages) {
    doc.addPage({ size: 'LETTER', margin: 0 });
    if (options.font) doc.font('body');
    else doc.font('Courier');
    doc.fontSize(12);
    pageLines.forEach((raw, i) => {
      const expanded = raw.replace(/\t/g, '        ');
      const trimmed = expanded.replace(/\s+$/, '');
      if (trimmed.trim() === '') return;
      const column = trimmed.length - trimmed.trimStart().length;
      doc.text(trimmed.trimStart(), LEFT_MARGIN + column * CHAR_WIDTH, TOP_MARGIN + i * LINE_HEIGHT, {
        lineBreak: false,
      });
    });
  }

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
