/**
 * READING A RESEARCH FILE MUST NEVER FAIL THE REQUEST ON WHAT IS INSIDE IT.
 *
 * Pure: no database, no storage, no network. Each case is a file a person (or
 * a hostile one) can upload as a document, and what reading it must come to:
 * a state (text, no_text, unreadable), or ExtractTimeout — never a throw from
 * deep inside, and never a passage Postgres would refuse to store (NUL; more
 * than research_document_passages_text_usable's 1,500 characters).
 */
import { deflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import {
  DOCX_TYPE, ExtractTimeout, PASSAGE_CHARS, codePointText, docxText, extractText, toPassages, within, zipEntry,
} from '../src/research/extract.js';
import { plain } from '../src/research/web.js';

/** A one-page PDF whose text layer is `lines`, offsets computed so the xref is right. */
function tinyPdf(lines: string[]): Uint8Array {
  const esc = (s: string): string => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = `BT /F1 12 Tf 72 720 Td 14 TL ${lines.map((l) => `(${esc(l)}) '`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** A zip holding one deflated entry, its central directory claiming `claimedSize` for the unpacked bytes. */
function oneEntryZip(name: string, content: Uint8Array, claimedSize = content.length): Uint8Array {
  const data = deflateRawSync(content);
  const nameBytes = Buffer.from(name, 'utf8');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(claimedSize, 22); local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20); central.writeUInt32LE(claimedSize, 24); central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);
  const localPart = Buffer.concat([local, nameBytes, data]);
  const centralPart = Buffer.concat([central, nameBytes]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralPart.length, 12); end.writeUInt32LE(localPart.length, 16);
  return new Uint8Array(Buffer.concat([localPart, centralPart, end]));
}

const docx = (bodyXml: string): Uint8Array => oneEntryZip('word/document.xml', new TextEncoder().encode(`<w:document><w:body>${bodyXml}</w:body></w:document>`));

describe('passages fit the table that keeps them', () => {
  it('a sentence end followed by a long word never makes a passage longer than PASSAGE_CHARS', () => {
    // Fills past two thirds of a passage, ends a sentence, adds a tail, then one word that cannot join the tail.
    const text = `${'word '.repeat(190)}end. ${'tail '.repeat(40)}${'x'.repeat(1300)} after`;
    const passages = toPassages(text);
    expect(passages.length).toBeGreaterThan(1);
    for (const p of passages) expect(p.length).toBeLessThanOrEqual(PASSAGE_CHARS);
    // Nothing is lost on the way: every word is still there, in order.
    expect(passages.join(' ').split(' ').filter((w) => w !== '')).toEqual(text.split(' ').filter((w) => w !== ''));
  });

  it('no passage carries NUL or another control character: they become spaces', () => {
    const passages = toPassages('VESNA\u0000 waits\u0007 by the\u001F door.');
    expect(passages).toEqual(['VESNA waits by the door.']);
    for (const p of passages) expect(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(p)).toBe(false);
  });

  it('empty and whitespace-only text is no passage at all', () => {
    expect(toPassages('')).toEqual([]);
    expect(toPassages(' \n\t  ')).toEqual([]);
  });
});

describe('a character reference that does not exist is not a crash', () => {
  it('codePointText', () => {
    expect(codePointText(0x41)).toBe('A');
    expect(codePointText(0x1f3ac)).toBe('🎬');
    expect(codePointText(0)).toBe('');
    expect(codePointText(0x110000)).toBe('�');
    expect(codePointText(0xd800)).toBe('�');
    expect(codePointText(Number.parseInt('9'.repeat(30), 10))).toBe('�');
  });

  it('a Word document’s text with out-of-range and NUL references', () => {
    expect(docxText('<w:p><w:r><w:t>A&#x110000;B&#0;C&#65;&#x1F3AC;</w:t></w:r></w:p>')).toBe('A�BCA🎬');
  });

  it('a web result’s text with the same', () => {
    expect(plain('VESNA &#x110000;&#99999999; waits &amp; &#65;')).toBe('VESNA �� waits & A');
  });
});

describe('a Word document is read within its limits', () => {
  it('reads the paragraphs of an honest file', async () => {
    const read = await extractText(docx('<w:p><w:r><w:t>DRAGUTIN MILOSAVLJEVIC signs the order.</w:t></w:r></w:p><w:p><w:r><w:t>NOVEMBER 3, 1991.</w:t></w:r></w:p>'), DOCX_TYPE);
    expect(read).toEqual({ state: 'text', pagesKnown: false, passages: [{ pageNo: null, text: 'DRAGUTIN MILOSAVLJEVIC signs the order. NOVEMBER 3, 1991.' }] });
  });

  it('refuses an entry that unpacks past its cap, even when the zip lies about its size (a zip bomb)', () => {
    const bomb = oneEntryZip('word/document.xml', new Uint8Array(4 * 1024 * 1024), 100);
    expect(bomb.length).toBeLessThan(16 * 1024);
    expect(zipEntry(bomb, 'word/document.xml', 64 * 1024)).toBeNull();
  });

  it('garbage, a truncated zip and an empty file are unreadable, not thrown', async () => {
    const whole = docx('<w:p><w:r><w:t>VESNA</w:t></w:r></w:p>');
    for (const bytes of [new Uint8Array(0), new Uint8Array([0x50, 0x4b, 0x03, 0x04]), whole.slice(0, whole.length - 10), new Uint8Array(5000).fill(0x41)]) {
      const read = await extractText(bytes, DOCX_TYPE);
      expect(read.state).toBe('unreadable');
      expect(read.passages).toEqual([]);
    }
  });
});

describe('a PDF is read within its limits', () => {
  it('reads an honest one-page PDF with its page number', async () => {
    const read = await extractText(tinyPdf(['VESNA studies the map by lamplight.', 'DRAGUTIN MILOSAVLJEVIC waits at the door, NOVEMBER 3, 1991.']), 'application/pdf');
    expect(read.state).toBe('text');
    expect(read.pagesKnown).toBe(true);
    expect(read.passages.length).toBeGreaterThan(0);
    expect(read.passages.every((p) => p.pageNo === 1)).toBe(true);
    expect(read.passages.map((p) => p.text).join(' ')).toContain('VESNA studies the map');
  });

  it('bytes that are not a PDF are unreadable, not thrown', async () => {
    for (const bytes of [new Uint8Array(0), new TextEncoder().encode('%PDF-1.4\nnot really'), new Uint8Array(2000).fill(0xff)]) {
      const read = await extractText(bytes, 'application/pdf');
      expect(['unreadable', 'no_text']).toContain(read.state);
      expect(read.passages).toEqual([]);
    }
  });

  it('a read that runs out of time is ExtractTimeout — the route turns it into a 422 and keeps nothing', async () => {
    await expect(extractText(tinyPdf(['VESNA']), 'application/pdf', 0)).rejects.toBeInstanceOf(ExtractTimeout);
  });

  it('within() lets work that finishes in time through, and stops work that does not', async () => {
    await expect(within(Promise.resolve('done'), Date.now() + 1000)).resolves.toBe('done');
    const never = new Promise<string>(() => undefined);
    const started = Date.now();
    await expect(within(never, Date.now() + 50)).rejects.toBeInstanceOf(ExtractTimeout);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('a picture is no text, said so', async () => {
    expect(await extractText(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/png')).toEqual({ state: 'no_text', pagesKnown: false, passages: [] });
  });
});
