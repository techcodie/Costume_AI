/**
 * "WHAT HAPPENS WITH A 200-PAGE, 5 MB PDF?" — the assistant's library, pure: no database, no network.
 *
 * A file the size check lets in must not then be refused for the text in it. A 200-page reference book set close
 * holds about a million characters (docs/big-files.md, measured), twice what the bound used to be, so the library
 * took the file and then told the admin to split it. These pin the bound to what a 5 MB file can hold.
 */
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';

import { FILE_MAX_BYTES, PASSAGES_MAX, TEXT_MAX_CHARS, TOO_LONG, readFile, type DecodedFile } from '../src/assistant/files.js';

const asFile = (name: string, bytes: Uint8Array): DecodedFile => ({ name, ext: name.endsWith('.pdf') ? 'pdf' : 'txt', bytes });

/** A PDF of `pages` A4 pages, each `lines` lines of close-set text that no other line repeats. */
function denseBook(pages: number, lines: number): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Uint8Array>((resolve) => doc.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks)))));
  for (let p = 1; p <= pages; p += 1) {
    doc.addPage({ size: 'A4', margin: 0 });
    doc.font('Helvetica').fontSize(8.5);
    for (let l = 0; l < lines; l += 1) {
      doc.text(`Plate ${p}-${l}: wool crepe drapes softly and holds a crease at the elbow, so press it under a damp cloth`, 40, 40 + l * 10.5, { lineBreak: false });
    }
  }
  doc.end();
  return done;
}

describe('a big file in the assistant library', () => {
  it('a 200-page PDF set close, about a million characters, is kept whole and every page is named', async () => {
    const r = await readFile(asFile('handbook.pdf', await denseBook(200, 50)));
    if (r === 'tooLong') throw new Error(`a 200-page PDF was refused as too long: ${TOO_LONG}`);
    expect(r.status).toBe('indexed');
    // Past the old bound of 500,000, or this would not be the case the bound was raised for.
    expect(r.text.length).toBeGreaterThan(900_000);
    expect(r.text.length).toBeLessThanOrEqual(TEXT_MAX_CHARS);
    expect(r.passages.length).toBeGreaterThan(0);
    expect(new Set(r.pages).size).toBe(200);
  }, 120_000);

  it('a text file as large as the file limit allows is never refused for its length', async () => {
    // UTF-8 is at least one byte a character, so a .txt the size check passes holds at most FILE_MAX_BYTES of them.
    expect(TEXT_MAX_CHARS).toBeGreaterThanOrEqual(FILE_MAX_BYTES);
    const sentence = 'Twill is a weave with a diagonal line. ';
    const full = new TextEncoder().encode(sentence.repeat(Math.ceil(FILE_MAX_BYTES / sentence.length)).slice(0, FILE_MAX_BYTES));
    expect(full.length).toBe(FILE_MAX_BYTES);
    const r = await readFile(asFile('glossary.txt', full));
    if (r === 'tooLong') throw new Error('a text file within the size limit was refused as too long');
    expect(r.status).toBe('indexed');
    expect(r.text.length).toBe(FILE_MAX_BYTES);
  }, 60_000);

  it('one character past the bound is refused whole, and the refusal names both limits', async () => {
    expect(await readFile(asFile('long.txt', new TextEncoder().encode('a'.repeat(TEXT_MAX_CHARS + 1))))).toBe('tooLong');
    expect(TOO_LONG).toBe('This file has more text than can be kept (5,242,880 characters, or 50,000 passages). Split it into smaller files.');
    expect(PASSAGES_MAX).toBe(50_000);
  });
});
