/**
 * THE LAW LIBRARY'S EXPORTS: a document (docs.ts) as an HTML page, a PDF or a Word file, written here with no
 * dependency (sir, 16 December 2026).
 *
 * These are sir's three writers, typed. The PDF is his: PDF 1.4, Helvetica and Helvetica-Bold in WinAnsi, JPEG
 * pictures passed through as DCTDecode, A4, and his footer on every page. The Word file is his XML, zipped by the
 * app's own stored-zip writer (lib/docx.ts). The HTML is his page, inline style and all.
 *
 * Where this differs from his file, on purpose:
 *   - A content stream's /Length and every xref offset are counted in BYTES. His /Length used the string's length;
 *     his own pdfStr makes every content stream ASCII, so the two agree today, and counting bytes keeps them agreeing
 *     if anything other than pdfStr's output ever reaches a stream.
 *   - A picture's size and colour space come from the JPEG's own header, which is what the bytes are; a picture that
 *     is not a JPEG, or whose header disagrees with the size it was handed with, is refused rather than drawn wrong.
 *   - Word's elements are in the order its schema requires (spacing before indent, colour before size), and a
 *     caption's quote marks are escaped inside its attribute.
 *   - A picture the document names but the caller did not hand over is refused, never left out: a dossier quietly
 *     missing its front view reads as a dossier that has none.
 */
import { DOCX_MIME, zipStored } from '../docx';
import { download } from '../xlsx';
import type { DocBlock, LawDoc } from './docs';

export { download, DOCX_MIME };
export const PDF_MIME = 'application/pdf';
export const HTML_MIME = 'text/html';

/** A picture's bytes (a JPEG, as GET /v1/fashion-law/images/:sha returns it) and its stored pixel size. */
export interface ExportImage { readonly bytes: Uint8Array; readonly w: number; readonly h: number }
/** Pictures by key (the picture's sha): every key imageKeys(doc) names. */
export type ExportImages = ReadonlyMap<string, ExportImage>;

/** How wide `text` is at `size` points, in points, in Helvetica (bold or not). */
export type Measure = (text: string, size: number, bold: boolean) => number;

/** Sir's file name: the title and the line under it, as lower-case words joined by dashes, at most 48 characters. */
export function fileName(doc: LawDoc, ext: 'pdf' | 'docx' | 'html'): string {
  const slug = `${doc.title}-${doc.sub}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'document';
  return `${slug}.${ext}`;
}

/* ── pictures ────────────────────────────────────────────────────────────── */

export interface JpegInfo { readonly w: number; readonly h: number; readonly components: number }

/** A JPEG's size and colour components, read from its frame header (SOFn); null for anything that is not a JPEG. */
export function jpegInfo(u: Uint8Array): JpegInfo | null {
  const at = (i: number): number => u[i] ?? 0;
  if (u.length < 4 || at(0) !== 0xff || at(1) !== 0xd8) return null;
  let p = 2;
  while (p + 3 < u.length) {
    if (at(p) !== 0xff) return null;
    const m = at(p + 1);
    if (m === 0xff) { p += 1; continue; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { p += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null;
    const len = (at(p + 2) << 8) | at(p + 3);
    if (len < 2) return null;
    // SOF0–SOF15, less DHT (C4), JPG (C8) and DAC (CC), which share the range.
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (p + 9 >= u.length) return null;
      const h = (at(p + 5) << 8) | at(p + 6);
      const w = (at(p + 7) << 8) | at(p + 8);
      return w > 0 && h > 0 ? { w, h, components: at(p + 9) } : null;
    }
    p += 2 + len;
  }
  return null;
}

const COLOUR_SPACE: Readonly<Record<number, string>> = { 1: '/DeviceGray', 3: '/DeviceRGB' };

/** The picture handed over for `key`, checked: present, a JPEG, grey or RGB, and the size it was handed with. */
function picture(images: ExportImages, key: string): { readonly bytes: Uint8Array; readonly info: JpegInfo; readonly space: string } {
  const img = images.get(key);
  if (img === undefined) throw new Error(`The picture ${key} was not handed to the export.`);
  const info = jpegInfo(img.bytes);
  if (info === null) throw new Error(`The picture ${key} is not a JPEG.`);
  const space = COLOUR_SPACE[info.components];
  if (space === undefined) throw new Error(`The picture ${key} has ${info.components} colour components; only grey and RGB JPEGs are written.`);
  if (info.w !== img.w || info.h !== img.h) throw new Error(`The picture ${key} is ${info.w}x${info.h}, not the ${img.w}x${img.h} it was handed with.`);
  return { bytes: img.bytes, info, space };
}

/* ── HTML ────────────────────────────────────────────────────────────────── */

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

const HTML_STYLE = 'body{font:15px/1.55 Georgia,serif;color:#14161c;max-width:760px;margin:0 auto;padding:32px 20px}h1{font:800 28px/1.1 Arial,sans-serif;margin:0 0 4px}.sub{color:#5b6270;margin:0 0 24px;font-family:Arial,sans-serif}h2{font:700 17px Arial,sans-serif;margin:26px 0 8px;border-top:2px solid #14161c;padding-top:10px}.kv b{display:inline-block;min-width:120px;font-family:Arial,sans-serif;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#5b6270}table{border-collapse:collapse;width:100%;font:13px Arial,sans-serif}th,td{border:1px solid #cfd3da;padding:6px 8px;text-align:left;vertical-align:top}th{background:#eef0f3}.im{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}figure{margin:0}img{max-width:100%;border:1px solid #cfd3da}figcaption{font:12px Arial,sans-serif;color:#5b6270}.note{font:12px Arial,sans-serif;color:#5b6270;border-top:1px solid #cfd3da;margin-top:28px;padding-top:10px}';

function htmlBlock(b: DocBlock, imageUrl: (key: string) => string): string {
  switch (b.t) {
    case 'h2': return `<h2>${esc(b.x)}</h2>`;
    case 'p': return `<p>${esc(b.x)}</p>`;
    case 'li': return `<ul><li>${esc(b.x)}</li></ul>`;
    case 'kv': return `<p class="kv"><b>${esc(b.k)}</b> ${esc(b.v)}</p>`;
    case 'note': return `<p class="note">${esc(b.x)}</p>`;
    case 'tbl':
      return `<table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'imgs':
      return `<div class="im">${b.list.map((i) => `<figure><img src="${esc(imageUrl(i.key))}" alt="${esc(i.c)}"><figcaption>${esc(i.c)}</figcaption></figure>`).join('')}</div>`;
  }
}

/** Sir's toHTML: one page, its own style inline, every text escaped. `imageUrl` gives a picture's address by its key. */
export function toHtml(doc: LawDoc, imageUrl: (key: string) => string): string {
  const body = doc.blocks.map((b) => htmlBlock(b, imageUrl)).join('').replace(/<\/ul><ul>/g, '');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title)}</title><style>${HTML_STYLE}</style></head><body><h1>${esc(doc.title)}</h1><p class="sub">${esc(doc.sub)}</p>${body}</body></html>`;
}

/* ── PDF ─────────────────────────────────────────────────────────────────── */

/** WinAnsi's codes for the typographic marks Helvetica has but Latin-1 does not. */
const WIN: Readonly<Record<string, number>> = { '•': 0x95, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '…': 0x85, '·': 0xb7 };

/**
 * Sir's pdfStr: text as a PDF string in WinAnsi. ₹ (not in WinAnsi) is written "Rs "; the marks above and Latin-1 as
 * octal escapes; a tab or newline as a space; anything else Helvetica cannot show as "?". The result is ASCII.
 */
function pdfStr(text: string): string {
  let o = '';
  for (const ch of text.replace(/₹/g, 'Rs ')) {
    const c = ch.charCodeAt(0);
    const win = WIN[ch];
    if (ch === '\\' || ch === '(' || ch === ')') o += `\\${ch}`;
    else if (c >= 32 && c < 127) o += ch;
    else if (win !== undefined) o += `\\${win.toString(8)}`;
    else if (c >= 160 && c < 256) o += `\\${c.toString(8)}`;
    else if (c === 9 || c === 10) o += ' ';
    else o += '?';
  }
  return o;
}

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 50;
const BODY_W = PAGE_W - 2 * MARGIN;

/** Sir's footer, on every page. */
export function pdfFooter(page: number, pages: number): string {
  return `Fashion Law Library  |  General information, not legal advice  |  Page ${page} of ${pages}`;
}

interface PdfPage { readonly ops: string[]; readonly im: number[] }

/**
 * Sir's toPDF: A4, 50pt margins, his sizes and spacing, pictures three to a row. `images` holds every key the
 * document names (imageKeys). `measure` sizes text for wrapping: browserMeasure() on the page, any fixed rule in a test.
 */
export function toPdf(doc: LawDoc, images: ExportImages, measure: Measure): Uint8Array {
  const meas = (t: string, sz: number, bold: boolean): number => measure(t.replace(/₹/g, 'Rs '), sz, bold);
  const wrap = (t: string, sz: number, w: number, bold = false): string[] => {
    const out: string[] = [];
    for (const par of t.split('\n')) {
      let line = '';
      for (const wd of par.split(/\s+/)) {
        const tr = line ? `${line} ${wd}` : wd;
        if (meas(tr, sz, bold) > w && line) { out.push(line); line = wd; } else line = tr;
      }
      out.push(line);
    }
    return out;
  };

  const pages: PdfPage[] = [];
  const used: { key: string; bytes: Uint8Array; info: JpegInfo; space: string }[] = [];
  let pg: PdfPage = { ops: [], im: [] };
  let y = 0;
  const np = (): void => { pg = { ops: [], im: [] }; pages.push(pg); y = PAGE_H - MARGIN; };
  np();
  const need = (h: number): void => { if (y - h < MARGIN + 24) np(); };
  const txt = (t: string, x: number, yy: number, sz: number, bold: boolean): void => {
    pg.ops.push(`BT /${bold ? 'F2' : 'F1'} ${sz} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${pdfStr(t)}) Tj ET`);
  };
  const rule = (yy: number): void => { pg.ops.push(`0.8 G 0.6 w ${MARGIN} ${yy.toFixed(1)} m ${PAGE_W - MARGIN} ${yy.toFixed(1)} l S 0 G`); };
  const imageIndex = (key: string): { idx: number; info: JpegInfo } => {
    const found = used.findIndex((u) => u.key === key);
    if (found >= 0) { const u = used[found]; if (u !== undefined) return { idx: found, info: u.info }; }
    const p = picture(images, key);
    used.push({ key, ...p });
    return { idx: used.length - 1, info: p.info };
  };

  txt(doc.title, MARGIN, y - 18, 20, true); y -= 30;
  if (doc.sub) for (const l of wrap(doc.sub, 11, BODY_W)) { txt(l, MARGIN, y - 4, 11, false); y -= 15; }
  y -= 6; rule(y); y -= 14;

  for (const b of doc.blocks) {
    if (b.t === 'h2') {
      need(40); y -= 10;
      for (const l of wrap(b.x, 13, BODY_W, true)) { need(18); txt(l, MARGIN, y - 12, 13, true); y -= 17; }
      y -= 2;
    } else if (b.t === 'p' || b.t === 'note') {
      const sz = b.t === 'note' ? 9 : 10.5;
      for (const l of wrap(b.x, sz, BODY_W)) { need(sz + 5); txt(l, MARGIN, y - sz, sz, false); y -= sz + 4.5; }
      y -= 5;
    } else if (b.t === 'li') {
      wrap(b.x, 10.5, BODY_W - 16).forEach((l, i) => {
        need(15);
        if (i === 0) txt('•', MARGIN + 4, y - 10.5, 10.5, false);
        txt(l, MARGIN + 16, y - 10.5, 10.5, false); y -= 15;
      });
      y -= 2;
    } else if (b.t === 'kv') {
      const key = b.k.toUpperCase();
      wrap(b.v, 10.5, BODY_W - 110).forEach((l, i) => {
        need(15);
        if (i === 0) txt(key, MARGIN, y - 10, 8, true);
        txt(l, MARGIN + 110, y - 10.5, 10.5, false); y -= 15;
      });
      y -= 2;
    } else if (b.t === 'tbl') {
      const tw = b.w ?? b.head.map(() => 1);
      const ts = tw.reduce((a, c) => a + c, 0);
      const cw = tw.map((x) => (x / ts) * BODY_W);
      const row = (cells: readonly string[], bold: boolean): void => {
        const ls = cells.map((c, i) => wrap(c, 9.5, (cw[i] ?? 0) - 8, bold));
        const h = Math.max(...ls.map((l) => l.length)) * 12 + 8;
        need(h);
        let x = MARGIN;
        ls.forEach((lines, i) => {
          const w = cw[i] ?? 0;
          if (bold) pg.ops.push(`0.93 g ${x.toFixed(1)} ${(y - h).toFixed(1)} ${w.toFixed(1)} ${h} re f 0 g`);
          pg.ops.push(`0.75 G 0.5 w ${x.toFixed(1)} ${(y - h).toFixed(1)} ${w.toFixed(1)} ${h} re S 0 G`);
          lines.forEach((l, j) => txt(l, x + 4, y - 12 - j * 12 + 1, 9.5, bold));
          x += w;
        });
        y -= h;
      };
      row(b.head, true);
      for (const r of b.rows) row(r, false);
      y -= 8;
    } else {
      const per = 3;
      const gap = 10;
      const w = (BODY_W - gap * (per - 1)) / per;
      for (let i = 0; i < b.list.length; i += per) {
        const grp = b.list.slice(i, i + per).map((m) => ({ m, ...imageIndex(m.key) }));
        const hs = grp.map((g) => Math.min(170, (w * g.info.h) / g.info.w));
        const mh = Math.max(...hs) + 26;
        need(mh);
        grp.forEach((g, j) => {
          const ih = hs[j] ?? 0;
          const iw = Math.min(w, ih / (g.info.h / g.info.w));
          const x = MARGIN + j * (w + gap);
          pg.im.push(g.idx);
          pg.ops.push(`q ${iw.toFixed(1)} 0 0 ${ih.toFixed(1)} ${x.toFixed(1)} ${(y - ih).toFixed(1)} cm /Im${g.idx} Do Q`);
          wrap(g.m.c, 8.5, w).slice(0, 2).forEach((l, k) => txt(l, x, y - ih - 10 - k * 10, 8.5, false));
        });
        y -= mh;
      }
      y -= 4;
    }
  }
  pages.forEach((p, i) => p.ops.push(`BT /F1 8 Tf ${MARGIN} 28 Td (${pdfStr(pdfFooter(i + 1, pages.length))}) Tj ET`));

  // Objects: 1 catalog, 2 page tree, 3 Helvetica, then the pictures, then each page and its contents, then Helvetica-Bold.
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const off = new Map<number, number>();
  let len = 0;
  const put = (x: string | Uint8Array): void => { const u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); len += u.length; };
  const begin = (n: number): void => { off.set(n, len); put(`${n} 0 obj\n`); };
  const imObj = (i: number): number => 4 + i;
  const pgObj = (i: number): number => 4 + used.length + i * 2;
  const ctObj = (i: number): number => pgObj(i) + 1;
  const F2 = 4 + used.length + pages.length * 2;

  put('%PDF-1.4\n');
  begin(1); put('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  begin(2); put(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pgObj(i)} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  begin(3); put('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
  used.forEach((m, i) => {
    begin(imObj(i));
    put(`<< /Type /XObject /Subtype /Image /Width ${m.info.w} /Height ${m.info.h} /ColorSpace ${m.space} /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.bytes.length} >>\nstream\n`);
    put(m.bytes);
    put('\nendstream\nendobj\n');
  });
  pages.forEach((p, i) => {
    const xo = [...new Set(p.im)].map((k) => `/Im${k} ${imObj(k)} 0 R`).join(' ');
    begin(pgObj(i));
    put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${ctObj(i)} 0 R /Resources << /Font << /F1 3 0 R /F2 ${F2} 0 R >> /XObject << ${xo} >> >> >>\nendobj\n`);
    const c = enc.encode(p.ops.join('\n'));
    begin(ctObj(i));
    put(`<< /Length ${c.length} >>\nstream\n`);
    put(c);
    put('\nendstream\nendobj\n');
  });
  begin(F2); put('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

  const total = F2 + 1;
  const xref = len;
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n += 1) {
    const o = off.get(n);
    if (o === undefined) throw new Error(`PDF object ${n} was never written.`);
    put(`${String(o).padStart(10, '0')} 00000 n \n`);
  }
  put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);

  const out = new Uint8Array(len);
  let at = 0;
  for (const u of parts) { out.set(u, at); at += u.length; }
  return out;
}

/** Text widths from the browser's own Helvetica (or Arial), as sir's page measures them. Browser only. */
export function browserMeasure(): Measure {
  const cv = document.createElement('canvas').getContext('2d');
  if (cv === null) throw new Error('This browser cannot measure text, so the PDF cannot be laid out.');
  return (text, size, bold) => {
    cv.font = `${bold ? 'bold ' : ''}${size}px Helvetica,Arial,sans-serif`;
    return cv.measureText(text).width;
  };
}

/* ── Word ────────────────────────────────────────────────────────────────── */

/** Sir's xe, with quote marks too (a caption sits inside an attribute): XML text, less the control characters XML refuses. */
const xe = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/** A run: bold (and a size), or small grey text at a size, or plain. */
const R = (t: string, o: { b?: boolean; sz?: number } = {}): string => {
  const size = o.sz === undefined ? '' : `<w:sz w:val="${o.sz}"/>`;
  const pr = o.b === true ? `<w:rPr><w:b/>${size}</w:rPr>` : o.sz !== undefined ? `<w:rPr><w:color w:val="666666"/>${size}</w:rPr>` : '';
  return `<w:r>${pr}<w:t xml:space="preserve">${xe(t)}</w:t></w:r>`;
};

/** A paragraph: a style, a hanging indent for a bullet, and the space after it (120 twips unless said). */
const P = (runs: string, o: { st?: string; ind?: boolean; after?: number } = {}): string =>
  `<w:p><w:pPr>${o.st === undefined ? '' : `<w:pStyle w:val="${o.st}"/>`}<w:spacing w:after="${o.after ?? 120}"/>${o.ind === true ? '<w:ind w:left="360" w:hanging="260"/>' : ''}</w:pPr>${runs}</w:p>`;

const TABLE_W = 9300;

function docxTable(b: Extract<DocBlock, { t: 'tbl' }>): string {
  const tw = b.w ?? b.head.map(() => 1);
  const ts = tw.reduce((a, c) => a + c, 0);
  const gw = tw.map((x) => Math.round((x / ts) * TABLE_W));
  const cell = (t: string, i: number, head: boolean): string =>
    `<w:tc><w:tcPr><w:tcW w:w="${gw[i] ?? 0}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF0F3"/>' : ''}</w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${R(t, { b: head })}</w:p></w:tc>`;
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:color="BBBBBB"/>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${TABLE_W}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${gw.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${b.head.map((h, i) => cell(h, i, true)).join('')}</w:tr>${b.rows.map((r) => `<w:tr>${r.map((c, i) => cell(c, i, false)).join('')}</w:tr>`).join('')}</w:tbl>${P('', { after: 80 })}`;
}

function docxPicture(n: number, info: JpegInfo, caption: string): string {
  const w = Math.min(info.w, 420);
  const h = Math.round((info.h * w) / info.w);
  const cx = w * 9525;
  const cy = h * 9525;
  return P(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Image ${n}" descr="${xe(caption)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="img${n}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdM${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`, { after: 20 })
    + P(R(caption, { sz: 18 }));
}

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="44"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>';

/** Sir's toDOCX: Title and Heading 2 styles, bullets as hanging indents, tables with his borders, pictures as word/media/imgN.jpg. */
export function toDocx(doc: LawDoc, images: ExportImages): Uint8Array {
  const media: Uint8Array[] = [];
  let body = P(R(doc.title), { st: 'Title' }) + (doc.sub ? P(R(doc.sub, { sz: 22 })) : '');
  for (const b of doc.blocks) {
    if (b.t === 'h2') body += P(R(b.x), { st: 'Heading2' });
    else if (b.t === 'p') body += P(R(b.x));
    else if (b.t === 'note') body += P(R(b.x, { sz: 18 }));
    else if (b.t === 'li') body += P(R(`•\t${b.x}`), { ind: true, after: 60 });
    else if (b.t === 'kv') body += P(R(`${b.k.toUpperCase()}   `, { b: true, sz: 16 }) + R(b.v), { after: 60 });
    else if (b.t === 'tbl') body += docxTable(b);
    else {
      for (const m of b.list) {
        const p = picture(images, m.key);
        media.push(p.bytes);
        body += docxPicture(media.length, p.info, m.c);
      }
    }
  }
  const enc = new TextEncoder();
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map((_, i) => `<Relationship Id="rIdM${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/img${i + 1}.jpg"/>`).join('')}</Relationships>`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1300" w:bottom="1134" w:left="1300" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipStored([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(ROOT_RELS) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(rels) },
    { name: 'word/styles.xml', data: enc.encode(STYLES) },
    { name: 'word/document.xml', data: enc.encode(document) },
    ...media.map((data, i) => ({ name: `word/media/img${i + 1}.jpg`, data })),
  ]);
}
