import { describe, expect, it } from 'vitest';

import { blankDossier } from '../lib/fashion-law/contract';
import type { Dossier } from '../lib/fashion-law/contract';
import { dossierDoc, imageKeys } from '../lib/fashion-law/docs';
import type { DocBlock, LawDoc } from '../lib/fashion-law/docs';
import { fileName, jpegInfo, pdfFooter, toDocx, toHtml, toPdf } from '../lib/fashion-law/export';
import type { ExportImage, Measure } from '../lib/fashion-law/export';
import { readZip } from '../lib/zip-read';

/** A 3x2 RGB JPEG and a 2x5 grey one, made for this test. */
const RGB_3X2 = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAACAAMDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAdEAABBAIDAAAAAAAAAAAAAAABAAIDBBESIXGB/8QAFQEBAQAAAAAAAAAAAAAAAAAAAgX/xAAaEQACAgMAAAAAAAAAAAAAAAAAAQIDMTNx/9oADAMBAAIRAxEAPwCUtau65c2giOtudoywcASOAHQAA8REVSnXHiA8n//Z', 'base64'));
const GREY_2X5 = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//wAALCAAFAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z', 'base64'));

/** A fixed rule instead of the browser's fonts: half the size per character, a little more for bold. */
const measure: Measure = (text, size, bold) => text.length * size * (bold ? 0.6 : 0.5);

/** The bytes as a string of one character per byte, so a string index IS a byte offset. */
const bytesAt = (u: Uint8Array): string => Buffer.from(u).toString('latin1');

const NON_ASCII_TITLE = 'Designer’s ‘first’ print — ₹5,000 fee “paid” … done';

function doc(over: Partial<LawDoc> = {}, extra: readonly DocBlock[] = []): LawDoc {
  return {
    title: 'A test <document> & more',
    sub: 'Its line under the title',
    blocks: [
      { t: 'h2', x: 'Heading <one>' },
      { t: 'p', x: 'A paragraph with "quotes" & an ampersand.' },
      { t: 'li', x: 'First bullet' },
      { t: 'li', x: 'Second bullet' },
      { t: 'kv', k: 'Matter', v: 'Festive 2027' },
      { t: 'tbl', head: ['Phase', 'Hours'], w: [3, 1], rows: [['Research', '4'], ['Total', '4']] },
      { t: 'note', x: 'A note at the end.' },
      ...extra,
    ],
    ...over,
  };
}

/** Many paragraphs: enough for several pages. */
const long = (n: number): DocBlock[] => Array.from({ length: n }, (_, i) => ({ t: 'p', x: `Paragraph ${i + 1}: ${'word '.repeat(40)}` }));

interface Parsed { readonly s: string; readonly offsets: Map<number, number>; readonly size: number; readonly xref: number }

/** Reads the PDF's own cross-reference table: where it says each object starts. */
function parsePdf(bytes: Uint8Array): Parsed {
  const s = bytesAt(bytes);
  const tail = /startxref\n(\d+)\n%%EOF$/.exec(s);
  if (tail === null) throw new Error('no startxref at the end');
  const xref = Number(tail[1]);
  const head = /^xref\n0 (\d+)\n/.exec(s.slice(xref));
  if (head === null) throw new Error(`startxref ${xref} does not point at "xref"`);
  const size = Number(head[1]);
  const offsets = new Map<number, number>();
  let at = xref + head[0].length;
  for (let n = 0; n < size; n += 1) {
    const entry = s.slice(at, at + 20);
    const m = /^(\d{10}) (\d{5}) ([nf]) \n$/.exec(entry);
    if (m === null) throw new Error(`xref entry ${n} is not 20 bytes of "oooooooooo ggggg n \\n": ${JSON.stringify(entry)}`);
    if (m[3] === 'n') offsets.set(n, Number(m[1]));
    at += 20;
  }
  return { s, offsets, size, xref };
}

/** Each stream's declared /Length against the bytes actually between "stream\n" and "\nendstream". */
function streamLengths(s: string): { declared: number; actual: number }[] {
  const out: { declared: number; actual: number }[] = [];
  const re = /\/Length (\d+) >>\nstream\n/g;
  for (let m = re.exec(s); m !== null; m = re.exec(s)) {
    const start = m.index + m[0].length;
    out.push({ declared: Number(m[1]), actual: s.indexOf('\nendstream', start) - start });
  }
  return out;
}

function expectWellFormed(bytes: Uint8Array): Parsed {
  const p = parsePdf(bytes);
  expect(p.s.startsWith('%PDF-1.4\n')).toBe(true);
  expect(p.s.endsWith('%%EOF')).toBe(true);
  expect(p.s.slice(p.xref, p.xref + 4)).toBe('xref');
  expect(p.offsets.size).toBe(p.size - 1);
  for (const [n, o] of p.offsets) expect(p.s.slice(o, o + `${n} 0 obj\n`.length), `object ${n} at ${o}`).toBe(`${n} 0 obj\n`);
  expect(new RegExp(`trailer\\n<< /Size ${p.size} /Root 1 0 R >>`).test(p.s)).toBe(true);
  const lengths = streamLengths(p.s);
  expect(lengths.length).toBeGreaterThan(0);
  for (const l of lengths) expect(l.actual).toBe(l.declared);
  return p;
}

/** Every name in a zip's central directory, as written there (readZip leaves out names starting with a dot, like _rels/.rels). */
function zipNames(u: Uint8Array): string[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  const names: string[] = [];
  for (let p = 0; p + 46 <= u.length; p += 1) {
    if (dv.getUint32(p, true) !== 0x02014b50) continue;
    const n = dv.getUint16(p + 28, true);
    names.push(new TextDecoder().decode(u.subarray(p + 46, p + 46 + n)));
    p += 45 + n;
  }
  return names;
}

const images = (entries: readonly [string, Uint8Array, number, number][]): Map<string, ExportImage> =>
  new Map(entries.map(([k, bytes, w, h]) => [k, { bytes, w, h }]));

describe('jpegInfo', () => {
  it('reads a JPEG\'s size and components from its own header', () => {
    expect(jpegInfo(RGB_3X2)).toEqual({ w: 3, h: 2, components: 3 });
    expect(jpegInfo(GREY_2X5)).toEqual({ w: 2, h: 5, components: 1 });
  });
  it('is null for what is not a JPEG', () => {
    expect(jpegInfo(new TextEncoder().encode('\x89PNG not a jpeg'))).toBeNull();
    expect(jpegInfo(RGB_3X2.slice(0, 20))).toBeNull();
  });
});

describe('toPdf', () => {
  it('is a PDF 1.4 whose xref points at every object, and whose startxref points at the xref', () => {
    expectWellFormed(toPdf(doc(), new Map(), measure));
  });

  it('counts its pages the way its footer does', () => {
    const p = expectWellFormed(toPdf(doc({}, long(120)), new Map(), measure));
    const count = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(p.s)?.[1] ?? -1);
    expect(count).toBeGreaterThan(2);
    expect(p.s.match(/\/Type \/Page /g)?.length ?? -1).toBe(count);
    const footers = [...p.s.matchAll(/Page (\d+) of (\d+)\) Tj/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(footers).toEqual(Array.from({ length: count }, (_, i) => [i + 1, count]));
    expect(p.s).toContain(`(${pdfFooter(1, count)}) Tj`);
  });

  it('keeps every offset and length right with curly quotes, dashes and ₹ in the text', () => {
    const d = doc({ title: NON_ASCII_TITLE, sub: '₹ — ‘sub’' }, [{ t: 'p', x: `Café, naïve, ${NON_ASCII_TITLE}` }, ...long(80)]);
    const p = expectWellFormed(toPdf(d, new Map(), measure));
    // WinAnsi: ’ is \222, ‘ \221, — \227, “ \223, ” \224, … \205; é and ï are Latin-1; ₹ is written "Rs ".
    expect(p.s).toContain('(Designer\\222s \\221first\\222 print \\227 Rs 5,000 fee \\223paid\\224 \\205 done) Tj');
    expect(p.s).toContain('Caf\\351, na\\357ve,');
  });

  it('writes every content stream as ASCII', () => {
    const s = bytesAt(toPdf(doc({ title: NON_ASCII_TITLE }, [{ t: 'p', x: 'emoji 😀 and Ω and 中' }]), new Map(), measure));
    const re = /\/Length (\d+) >>\nstream\n/g;
    let streams = 0;
    for (let m = re.exec(s); m !== null; m = re.exec(s)) {
      const body = s.slice(m.index + m[0].length, m.index + m[0].length + Number(m[1]));
      expect(/^[\x20-\x7e\n]*$/.test(body), body.slice(0, 80)).toBe(true);
      streams += 1;
    }
    expect(streams).toBe(1);
    expect(s).toContain('(emoji ? and ? and ?) Tj');
  });

  it('embeds a JPEG as itself, at its own width and height, once however often it is shown', () => {
    const d = doc({}, [{ t: 'imgs', list: [{ key: 'k-rgb', w: 3, h: 2, c: 'Front: full length' }, { key: 'k-grey', w: 2, h: 5, c: 'Back' }, { key: 'k-rgb', w: 3, h: 2, c: 'Front again' }] }]);
    const p = expectWellFormed(toPdf(d, images([['k-rgb', RGB_3X2, 3, 2], ['k-grey', GREY_2X5, 2, 5]]), measure));
    const xobjects = [...p.s.matchAll(/<< \/Type \/XObject \/Subtype \/Image \/Width (\d+) \/Height (\d+) \/ColorSpace (\/\w+) \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)];
    expect(xobjects.map((m) => [m[1], m[2], m[3], Number(m[4])])).toEqual([['3', '2', '/DeviceRGB', RGB_3X2.length], ['2', '5', '/DeviceGray', GREY_2X5.length]]);
    const first = xobjects[0];
    if (first === undefined) throw new Error('no image');
    const start = first.index + first[0].length;
    expect(p.s.slice(start, start + RGB_3X2.length)).toBe(bytesAt(RGB_3X2));
    expect(p.s).toMatch(/\/XObject << \/Im0 4 0 R \/Im1 5 0 R >>/);
    expect(p.s.match(/\/Im0 Do/g)?.length).toBe(2);
    expect(p.s).toContain('(Front: full length) Tj');
  });

  it('refuses a picture it was not handed, one that is not a JPEG, and one whose size disagrees', () => {
    const d = doc({}, [{ t: 'imgs', list: [{ key: 'k-rgb', w: 3, h: 2, c: 'Front' }] }]);
    expect(() => toPdf(d, new Map(), measure)).toThrow('The picture k-rgb was not handed to the export.');
    expect(() => toPdf(d, images([['k-rgb', new TextEncoder().encode('not a jpeg'), 3, 2]]), measure)).toThrow('is not a JPEG');
    expect(() => toPdf(d, images([['k-rgb', RGB_3X2, 300, 200]]), measure)).toThrow('is 3x2, not the 300x200');
  });

  it('lays a whole dossier out with its pictures', () => {
    const d: Dossier = { ...blankDossier('m-1'), title: 'Marigold kurta', views: [{ sha: 'k-rgb', w: 3, h: 2, label: 'Front', cap: '' }] };
    const dd = dossierDoc(d);
    expect(imageKeys(dd)).toEqual(['k-rgb']);
    const p = expectWellFormed(toPdf(dd, images([['k-rgb', RGB_3X2, 3, 2]]), measure));
    expect(p.s).toContain('(Design filing dossier) Tj');
    expect(p.s).toContain('/Im0 Do');
  });
});

describe('toDocx', () => {
  it('is a zip with the content types, the document, its styles, its relationships and the pictures', async () => {
    const d = doc({}, [{ t: 'imgs', list: [{ key: 'k-rgb', w: 3, h: 2, c: 'Front "full" <length>' }, { key: 'k-grey', w: 2, h: 5, c: 'Back' }] }]);
    const bytes = toDocx(d, images([['k-rgb', RGB_3X2, 3, 2], ['k-grey', GREY_2X5, 2, 5]]));
    expect(zipNames(bytes)).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/document.xml', 'word/media/img1.jpg', 'word/media/img2.jpg',
    ]);
    const z = await readZip(bytes);
    if ('error' in z) throw new Error(z.error);
    expect(z.skipped).toEqual([]);
    expect(z.entries.map((e) => e.name)).toEqual([
      '[Content_Types].xml', 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/document.xml', 'word/media/img1.jpg', 'word/media/img2.jpg',
    ]);
    expect(new TextDecoder().decode(z.entries.find((e) => e.name === 'word/styles.xml')?.bytes)).toContain('w:styleId="Heading2"');
    const entry = (name: string): Uint8Array => {
      const e = z.entries.find((x) => x.name === name);
      if (e === undefined) throw new Error(`no ${name}`);
      return e.bytes;
    };
    expect([...entry('word/media/img1.jpg')]).toEqual([...RGB_3X2]);
    expect([...entry('word/media/img2.jpg')]).toEqual([...GREY_2X5]);
    const rels = new TextDecoder().decode(entry('word/_rels/document.xml.rels'));
    expect(rels).toContain('Id="rIdM1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/img1.jpg"');
    expect(rels).toContain('Id="rIdM2"');
    const types = new TextDecoder().decode(entry('[Content_Types].xml'));
    expect(types).toContain('<Default Extension="jpg" ContentType="image/jpeg"/>');
    const xml = new TextDecoder().decode(entry('word/document.xml'));
    expect(xml).toContain('<a:blip r:embed="rIdM1"/>');
    expect(xml).toContain('descr="Front &quot;full&quot; &lt;length&gt;"');
    // 3x2 pixels at 9525 EMU each.
    expect(xml).toContain('<wp:extent cx="28575" cy="19050"/>');
  });

  it('holds the title and every block\'s text, escaped', async () => {
    const d = doc();
    const z = await readZip(toDocx(d, new Map()));
    if ('error' in z) throw new Error(z.error);
    const xml = new TextDecoder().decode(z.entries.find((e) => e.name === 'word/document.xml')?.bytes);
    const xe = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const t = (s: string): string => `<w:t xml:space="preserve">${xe(s)}</w:t>`;
    const expected = [d.title, d.sub, ...d.blocks.flatMap((b): string[] => {
      switch (b.t) {
        case 'h2': case 'p': case 'note': return [b.x];
        case 'li': return [`•\t${b.x}`];
        case 'kv': return [`${b.k.toUpperCase()}   `, b.v];
        case 'tbl': return [...b.head, ...b.rows.flat()];
        case 'imgs': return b.list.map((m) => m.c);
      }
    })];
    expect(expected.length).toBeGreaterThan(10);
    for (const s of expected) expect(xml, s).toContain(t(s));
    expect(xml).toContain('A test &lt;document&gt; &amp; more');
    expect(xml).not.toContain('<document>');
  });

  it('writes paragraph and run properties in the order Word\'s schema requires', async () => {
    const z = await readZip(toDocx(doc(), new Map()));
    if ('error' in z) throw new Error(z.error);
    const xml = new TextDecoder().decode(z.entries.find((e) => e.name === 'word/document.xml')?.bytes);
    expect(xml).toContain('<w:spacing w:after="60"/><w:ind w:left="360" w:hanging="260"/>');
    expect(xml).not.toMatch(/<w:ind [^>]*\/><w:spacing/);
    expect(xml).toContain('<w:rPr><w:color w:val="666666"/><w:sz w:val="22"/></w:rPr>');
    expect(xml).not.toMatch(/<w:sz [^>]*\/><w:color/);
  });

  it('refuses a picture it was not handed', () => {
    expect(() => toDocx(doc({}, [{ t: 'imgs', list: [{ key: 'gone', w: 3, h: 2, c: 'Front' }] }]), new Map())).toThrow('The picture gone was not handed to the export.');
  });
});

describe('toHtml', () => {
  it('escapes every text, so a <script> in it stays text', () => {
    const html = toHtml(doc({ title: '<script>alert(1)</script>' }, [{ t: 'p', x: '<script>x()</script>' }, { t: 'kv', k: '<b>', v: '"v"' }]), (k) => k);
    expect(html).not.toContain('<script>');
    expect(html).toContain('<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>');
    expect(html).toContain('<p>&lt;script&gt;x()&lt;/script&gt;</p>');
    expect(html).toContain('<p class="kv"><b>&lt;b&gt;</b> &quot;v&quot;</p>');
  });
  it('takes each picture\'s address from imageUrl, by its key', () => {
    const html = toHtml(doc({}, [{ t: 'imgs', list: [{ key: 'abc"def', w: 3, h: 2, c: 'Front' }] }]), (k) => `/api/fashion-law/images/${k}`);
    expect(html).toContain('<figure><img src="/api/fashion-law/images/abc&quot;def" alt="Front"><figcaption>Front</figcaption></figure>');
  });
  it('runs bullets that follow each other into one list, and keeps sir\'s style inline', () => {
    const html = toHtml(doc(), () => '');
    expect(html).toContain('<ul><li>First bullet</li><li>Second bullet</li></ul>');
    expect(html.startsWith('<!doctype html><html lang="en"><head><meta charset="utf-8">')).toBe(true);
    expect(html).toContain('<style>body{font:15px/1.55 Georgia,serif;');
    expect(html).toContain('<table><thead><tr><th>Phase</th><th>Hours</th></tr></thead><tbody><tr><td>Research</td><td>4</td></tr>');
  });
});

describe('fileName', () => {
  it('is sir\'s slug of the title and the line under it, at most 48 characters', () => {
    expect(fileName({ title: 'Design filing dossier', sub: 'Marigold block-print kurta', blocks: [] }, 'pdf')).toBe('design-filing-dossier-marigold-block-print-kurta.pdf');
    expect(fileName({ title: 'Notice of design infringement', sub: 'Draft', blocks: [] }, 'docx')).toBe('notice-of-design-infringement-draft.docx');
    expect(fileName({ title: 'Fashion law answer', sub: 'Can I trade mark my label and tag? It is long, very long.', blocks: [] }, 'html'))
      .toBe('fashion-law-answer-can-i-trade-mark-my-label-and.html');
    expect(fileName({ title: '₹', sub: '', blocks: [] }, 'pdf')).toBe('document.pdf');
  });
});
