/**
 * A FILE FOR SIR'S ASSISTANT, AND THE APP'S HELP AS NOTES — pure: no database, no network.
 *
 * What the routes rely on: a file is refused for its kind before its size, a body that is not base64 is refused
 * outright, an old .doc is kept as unreadable with a reason, a .docx keeps its paragraphs as sentence ends, and
 * nothing that reaches the table carries a character Postgres cannot keep. A file's page furniture (a header, a
 * footer, a page number down its pages) and its repeated passages are left out and counted; a PDF's passages keep
 * their page, and no passage runs across two. The guides become one note per page that has a guide, each under a
 * source the table accepts.
 */
import { deflateRawSync } from 'node:zlib';

import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';

import {
  FILE_BODY_LIMIT, FILE_MAX_BYTES, NOT_UTF8, NO_TEXT, OLD_DOC, PASSAGES_MAX, TEXT_MAX_CHARS, clean, decodeFile, docxPages, extOf, readFile, txtPages,
} from '../src/assistant/files.js';
import { guideNotes } from '../src/assistant/guides.js';
import { GUIDES, PAGES } from '../src/help/guides.generated.js';

const b64 = (s: string | Uint8Array): string => Buffer.from(s).toString('base64');

/** A zip holding one deflated entry (as research-extract.test.ts builds one). */
function oneEntryZip(name: string, content: Uint8Array): Uint8Array {
  const data = deflateRawSync(content);
  const nameBytes = Buffer.from(name, 'utf8');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(content.length, 22); local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);
  const localPart = Buffer.concat([local, nameBytes, data]);
  const centralPart = Buffer.concat([central, nameBytes]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralPart.length, 12); end.writeUInt32LE(localPart.length, 16);
  return new Uint8Array(Buffer.concat([localPart, centralPart, end]));
}
const para = (p: string): string => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`;
const docxXml = (body: string): Uint8Array => oneEntryZip('word/document.xml', new TextEncoder().encode(`<w:document><w:body>${body}</w:body></w:document>`));
const docx = (paras: string[]): Uint8Array => docxXml(paras.map(para).join(''));
/** A paragraph holding nothing but Word's explicit page break. */
const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

/**
 * A PDF of `pages`, each line drawn on a line of its own, top to bottom, as pdfkit writes one. A line given as pieces
 * draws each piece at its own distance from the left edge, in points, on the one baseline.
 */
async function pdf(pages: readonly (readonly (string | readonly (readonly [x: number, text: string])[])[])[]): Promise<Uint8Array> {
  const doc = new PDFDocument({ autoFirstPage: false });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on('end', () => resolve()));
  for (const lines of pages) {
    doc.addPage({ margins: { top: 20, bottom: 20, left: 72, right: 72 } });
    lines.forEach((line, j) => {
      for (const [x, text] of typeof line === 'string' ? [[72, line] as const] : line) doc.fontSize(11).text(text, x, 40 + j * 24, { lineBreak: false });
    });
  }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

/** Ten pages' own sentences, one fabric each, so a passage says which page it came from. Invented for the test. */
const FABRICS = ['Silk', 'Linen', 'Wool', 'Cotton', 'Velvet', 'Organza', 'Chiffon', 'Denim', 'Tweed', 'Satin'];
const sentences = (f: string): string[] => [`${f} is pressed on the reverse.`, `Store ${f.toLowerCase()} folded in tissue.`, `${f} costumes are aired after each show.`];
const HEADER = 'Atelier Ltd - Confidential';

describe('decodeFile: kind, then size, then bytes', () => {
  it('takes raw base64, and the same with a data: prefix', () => {
    const raw = decodeFile({ name: 'care.txt', type: 'text/plain', data: b64('Hand wash only.') }, FILE_MAX_BYTES);
    const prefixed = decodeFile({ name: 'care.txt', type: 'text/plain', data: `data:text/plain;base64,${b64('Hand wash only.')}` }, FILE_MAX_BYTES);
    for (const d of [raw, prefixed]) {
      expect(d.ok).toBe(true);
      if (d.ok) expect(Buffer.from(d.file.bytes).toString('utf8')).toBe('Hand wash only.');
    }
  });

  it('refuses data that is not base64, as the shape and not as a kind or a size', () => {
    expect(decodeFile({ name: 'care.txt', type: 'text/plain', data: 'not base64!' }, FILE_MAX_BYTES)).toEqual({ ok: false, why: 'shape', name: 'care.txt' });
    expect(decodeFile({ name: 'care.txt', type: 'text/plain', data: 'abc' }, FILE_MAX_BYTES)).toEqual({ ok: false, why: 'shape', name: 'care.txt' });
    expect(decodeFile({ name: '', type: 'text/plain', data: b64('x') }, FILE_MAX_BYTES)).toEqual({ ok: false, why: 'shape', name: null });
    expect(decodeFile('care.txt', FILE_MAX_BYTES)).toEqual({ ok: false, why: 'shape', name: null });
  });

  it('goes by the extension, as his pickers do; the declared type only when the name has none', () => {
    expect(extOf('Look.PDF', '')).toBe('pdf');
    expect(extOf('notes.docx', 'application/pdf')).toBe('docx');
    expect(extOf('old.doc', '')).toBe('doc');
    expect(extOf('photo.png', 'application/pdf')).toBeNull();
    expect(extOf('README', 'text/plain; charset=utf-8')).toBe('txt');
    expect(extOf('README', 'image/png')).toBeNull();
  });

  it('refuses the kind before the size: a large picture is the wrong kind, not too large', () => {
    const big = b64(new Uint8Array(2 * 1024 * 1024));
    expect(decodeFile({ name: 'sketch.png', type: 'image/png', data: big }, 1024 * 1024)).toEqual({ ok: false, why: 'type', name: 'sketch.png' });
    expect(decodeFile({ name: 'lookbook.pdf', type: 'application/pdf', data: big }, 1024 * 1024)).toEqual({ ok: false, why: 'size', name: 'lookbook.pdf' });
  });

  it('a file of exactly the limit is taken; one byte over is not', () => {
    const limit = 3000;
    expect(decodeFile({ name: 'a.txt', type: '', data: b64(new Uint8Array(limit).fill(65)) }, limit).ok).toBe(true);
    expect(decodeFile({ name: 'a.txt', type: '', data: b64(new Uint8Array(limit + 1).fill(65)) }, limit)).toEqual({ ok: false, why: 'size', name: 'a.txt' });
  });

  it('the route body limit carries 5 MB of base64 and its JSON', () => {
    expect(FILE_BODY_LIMIT).toBeGreaterThan(Math.ceil(FILE_MAX_BYTES / 3) * 4 + 1024);
    expect(FILE_BODY_LIMIT).toBeGreaterThan(7 * 1024 * 1024);
  });
});

describe('readFile', () => {
  const asFile = (name: string, bytes: Uint8Array) => {
    const d = decodeFile({ name, type: '', data: b64(bytes) }, FILE_MAX_BYTES);
    if (!d.ok) throw new Error(`fixture ${name} did not decode: ${d.why}`);
    return d.file;
  };

  it('an old .doc is kept as unreadable, saying to save it as .docx or PDF', async () => {
    const r = await readFile(asFile('fittings.doc', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])));
    expect(r).toEqual({ status: 'unreadable', text: '', passages: [], pages: null, cleaned: null, reason: OLD_DOC });
    expect(OLD_DOC).toMatch(/\.docx or PDF/);
  });

  it('a .txt is read as UTF-8, its BOM dropped, cut into two-sentence passages', async () => {
    const r = await readFile(asFile('care.txt', new Uint8Array([0xef, 0xbb, 0xbf, ...Buffer.from('Wash cold. Dry flat. Iron low.')])));
    expect(r).toEqual({
      status: 'indexed', text: 'Wash cold. Dry flat. Iron low.', passages: ['Wash cold. Dry flat.', 'Iron low.'], pages: null,
      cleaned: { repeatedLines: 0, duplicatePassages: 0 }, reason: null,
    });
  });

  it('a .txt that is not UTF-8 is unreadable with its reason, not a page of replacement characters', async () => {
    const r = await readFile(asFile('latin.txt', new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x20, 0xff])));
    expect(r).toEqual({ status: 'unreadable', text: '', passages: [], pages: null, cleaned: null, reason: NOT_UTF8 });
  });

  it('an empty .txt has no text', async () => {
    expect(await readFile(asFile('blank.txt', new TextEncoder().encode('  \n\t ')))).toEqual({ status: 'no_text', text: '', passages: [], pages: null, cleaned: null, reason: NO_TEXT });
  });

  it('NUL and other control characters never reach the table', async () => {
    const r = await readFile(asFile('odd.txt', new TextEncoder().encode('Silk\u0000 frays.\r\nLinen\u0007 creases.')));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.text).toBe('Silk  frays.\nLinen  creases.');
    for (const p of r.passages) expect(/[\u0000-\u0008\u000B-\u001F\u007F]/.test(p)).toBe(false);
    expect(clean('a\u0000b\r\nc\rd')).toBe('a b\nc\nd');
  });

  it('a .docx keeps its paragraphs: a heading with no full stop is its own sentence', async () => {
    const r = await readFile(asFile('guide.docx', docx(['Fabric care', 'Wash silk cold. Never wring it.'])));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.status).toBe('indexed');
    expect(r.text).toBe('Fabric care\nWash silk cold. Never wring it.');
    expect(r.passages).toEqual(['Fabric care Wash silk cold.', 'Never wring it.']);
  });

  it('a .docx that is not a zip is unreadable', async () => {
    const r = await readFile(asFile('broken.docx', new TextEncoder().encode('this is not a zip')));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.status).toBe('unreadable');
    expect(r.passages).toEqual([]);
  });

  it('text past what the table keeps is refused whole, never cut short', async () => {
    // A .txt this long is past the size limit as well (TEXT_MAX_CHARS is FILE_MAX_BYTES), so decodeFile would refuse
    // it first: it is handed to readFile as decoded, the way a .docx that unzips to this much text reaches it.
    const long = new TextEncoder().encode('a'.repeat(TEXT_MAX_CHARS + 1));
    expect(decodeFile({ name: 'long.txt', type: '', data: b64(long) }, FILE_MAX_BYTES)).toEqual({ ok: false, why: 'size', name: 'long.txt' });
    expect(await readFile({ name: 'long.txt', ext: 'txt', bytes: long })).toBe('tooLong');
    // So many sentences that the passages alone are past the table's count — each passage its own, or it would be
    // left out as a repeat and the count never reached ("k.x." for k in base 36: two sentences, one passage).
    const many = new TextEncoder().encode(Array.from({ length: PASSAGES_MAX + 1 }, (_, k) => `${k.toString(36)}.x.`).join(''));
    expect(many.length).toBeLessThanOrEqual(TEXT_MAX_CHARS);
    expect(await readFile(asFile('many.txt', many))).toBe('tooLong');
  });
});

describe('readFile: page furniture and repeated passages left out, a PDF’s pages kept', () => {
  const asFile = (name: string, bytes: Uint8Array) => {
    const d = decodeFile({ name, type: '', data: b64(bytes) }, FILE_MAX_BYTES);
    if (!d.ok) throw new Error(`fixture ${name} did not decode: ${d.why}`);
    return d.file;
  };

  it('a 10-page PDF loses its header and "Page N of 10" from every page; each passage keeps its page and none runs across two', async () => {
    const bytes = await pdf(FABRICS.map((f, i) => [HEADER, ...sentences(f), `Page ${i + 1} of 10`]));
    const r = await readFile(asFile('house-rules.pdf', bytes));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.status).toBe('indexed');
    expect(r.cleaned).toEqual({ repeatedLines: 20, duplicatePassages: 0 });
    expect(r.text).not.toContain('Confidential');
    expect(r.text).not.toMatch(/Page \d+ of 10/);
    // Two passages a page (three sentences, two to a passage), each on the page its fabric is on.
    expect(r.passages).toHaveLength(20);
    expect(r.pages).toEqual(FABRICS.flatMap((_, i) => [i + 1, i + 1]));
    r.passages.forEach((p, at) => {
      const on = FABRICS.filter((f) => p.toLowerCase().includes(f.toLowerCase()));
      expect(on, p).toEqual([FABRICS[(r.pages?.[at] ?? 0) - 1]]);
    });
    expect(r.passages.slice(0, 2)).toEqual(['Silk is pressed on the reverse. Store silk folded in tissue.', 'Silk costumes are aired after each show.']);
  });

  it('a footer printed in two pieces on one baseline, the company left and the page number right, is left out whole', async () => {
    const bytes = await pdf(FABRICS.map((f, i) => [...sentences(f), [[72, 'Company Ltd - Confidential'], [430, `Page ${i + 1} of 10`]]]));
    const r = await readFile(asFile('pieced.pdf', bytes));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.status).toBe('indexed');
    // Once a line, though two pieces of it went.
    expect(r.cleaned).toEqual({ repeatedLines: 10, duplicatePassages: 0 });
    expect(r.text).not.toContain('Confidential');
    expect(r.text).not.toMatch(/Page \d+ of 10/);
    expect(r.pages).toEqual(FABRICS.flatMap((_, i) => [i + 1, i + 1]));
  });

  it('a line on only 2 of 10 pages stays in the text the bot can quote', async () => {
    const bytes = await pdf(FABRICS.map((f, i) => [...(i === 2 || i === 7 ? ['Draft for review'] : []), HEADER, ...sentences(f), `Page ${i + 1} of 10`]));
    const r = await readFile(asFile('drafts.pdf', bytes));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.cleaned).toEqual({ repeatedLines: 20, duplicatePassages: 0 });
    const drafts = r.passages.flatMap((p, at) => (p.includes('Draft for review') ? [r.pages?.[at]] : []));
    expect(drafts).toEqual([3, 8]);
  });

  it('a .txt with form feeds is cut into pages for its furniture, but names no page: its pages are not the printed ones', async () => {
    const pages = FABRICS.slice(0, 4).map((f) => [HEADER, ...sentences(f)].join('\n'));
    expect(txtPages(pages.join('\f'))).toEqual(pages);
    const r = await readFile(asFile('care.txt', new TextEncoder().encode(pages.join('\f'))));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.cleaned).toEqual({ repeatedLines: 4, duplicatePassages: 0 });
    expect(r.pages).toBeNull();
    expect(r.text).not.toContain('Confidential');
    expect(r.text).not.toContain('\f');
  });

  it('a .txt with no page breaks is one page: a line repeated in it is the file’s own', async () => {
    const text = FABRICS.slice(0, 4).map((f) => [HEADER, ...sentences(f)].join('\n')).join('\n');
    const r = await readFile(asFile('care.txt', new TextEncoder().encode(text)));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.cleaned).toEqual({ repeatedLines: 0, duplicatePassages: 0 });
    expect(r.text).toBe(text);
  });

  it('a .docx is cut at its explicit page breaks for its furniture, and names no page', async () => {
    const body = FABRICS.slice(0, 5).map((f) => [HEADER, ...sentences(f)].map(para).join('')).join(PAGE_BREAK);
    const xml = `<w:document><w:body>${body}</w:body></w:document>`;
    expect(docxPages(xml)).toHaveLength(5);
    const r = await readFile(asFile('rules.docx', docxXml(body)));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.status).toBe('indexed');
    expect(r.cleaned).toEqual({ repeatedLines: 5, duplicatePassages: 0 });
    expect(r.pages).toBeNull();
    expect(r.text.split('\n')).toEqual(FABRICS.slice(0, 5).flatMap(sentences));
  });

  it('a passage that repeats an earlier one word for word is kept once, and counted', async () => {
    const r = await readFile(asFile('care.txt', new TextEncoder().encode('Wash cold. Dry flat.\nWash cold. Dry flat.\nIron low.')));
    if (r === 'tooLong') throw new Error('a short file read as too long');
    expect(r.passages).toEqual(['Wash cold. Dry flat.', 'Iron low.']);
    expect(r.cleaned).toEqual({ repeatedLines: 0, duplicatePassages: 1 });
    // The text the admin sees is the file's: only the passages the bot searches are kept once.
    expect(r.text).toBe('Wash cold. Dry flat.\nWash cold. Dry flat.\nIron low.');
  });
});

describe('guideNotes: the app help, one note per page that has a guide', () => {
  const notes = guideNotes();
  const withGuide = PAGES.filter((p) => GUIDES[p.key] !== undefined);

  it('has one note for each such page, and only those', () => {
    expect(withGuide.length).toBeGreaterThan(0);
    expect(notes.map((n) => n.source)).toEqual(withGuide.map((p) => `guide:${p.key}`));
  });

  it('each note is the page by name and address, its sentences one to a line and each ended, cut into passages', () => {
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      const page = withGuide.find((p) => `guide:${p.key}` === n.source);
      if (page === undefined) throw new Error(`a note for no page: ${n.source}`);
      expect(n.title).toBe(page.name);
      expect(n.href).toBe(page.href);
      expect(n.source).toMatch(/^guide:[a-z0-9][a-z0-9-]{0,79}$/);
      expect(n.passages.length).toBeGreaterThan(0);
      for (const line of n.text.split('\n')) expect(line).toMatch(/[.!?]["'”’)]*$/);
    }
  });

  it('the Scene Studio guide is its purpose, about and steps', () => {
    const g = GUIDES['scene'];
    const n = notes.find((x) => x.source === 'guide:scene');
    if (g === undefined || n === undefined) throw new Error('the help has no Scene Studio guide');
    expect(n.text.split('\n')).toHaveLength(2 + g.steps.length);
    expect(n.text.startsWith(g.purpose.trim())).toBe(true);
  });
});
