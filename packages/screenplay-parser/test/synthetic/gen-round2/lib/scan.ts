/**
 * A stand-in for an office or phone scan: each page is drawn, rasterised by
 * macOS `sips` (72 dpi, the page's own size in pixels), thresholded to black
 * and white the way a document scanner's B/W mode saves a page, and embedded
 * as a 1-bit PNG that IS the whole page. The result has NO text layer — what a
 * scanner produces before anybody runs OCR. One bit a pixel keeps a whole
 * script under 100 KB.
 *
 * macOS only, and the only step in round 2 that may not be byte-for-byte
 * reproducible everywhere: sips output can change between macOS versions. The
 * committed PDF is the source of record.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import { writePdf, type PdfPage, type TextRun } from './pdf.js';

const SIPS = '/usr/bin/sips';

/**
 * A 32-bit BMP as sips writes it (BITMAPV5HEADER, BI_BITFIELDS, BGRA) to a
 * 1-bit greyscale PNG. A pixel is ink when it is opaque and darker than mid
 * grey; transparent pixels are paper (an unpainted PDF page is transparent).
 */
function bmpToBilevelPng(bmp: Buffer): Buffer {
  if (bmp.toString('latin1', 0, 2) !== 'BM') throw new Error('sips did not write a BMP');
  const offset = bmp.readUInt32LE(10);
  const width = bmp.readInt32LE(18);
  const rawHeight = bmp.readInt32LE(22);
  const bits = bmp.readUInt16LE(28);
  if (bits !== 32) throw new Error(`expected a 32-bit BMP from sips, got ${bits}-bit`);
  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  const stride = width * 4;
  const rowBytes = Math.ceil(width / 8);
  const raw = Buffer.alloc((rowBytes + 1) * height); // each row: filter byte 0, then packed bits
  for (let y = 0; y < height; y += 1) {
    const src = offset + (topDown ? y : height - 1 - y) * stride;
    const dst = y * (rowBytes + 1);
    for (let x = 0; x < width; x += 1) {
      const p = src + x * 4;
      const b = bmp[p] ?? 255;
      const g = bmp[p + 1] ?? 255;
      const r = bmp[p + 2] ?? 255;
      const alpha = bmp[p + 3] ?? 0;
      const ink = alpha >= 128 && 0.299 * r + 0.587 * g + 0.114 * b < 128;
      // PNG greyscale: 1 = white. Paper bits are set; ink bits stay 0.
      if (!ink) raw[dst + 1 + (x >> 3)] = (raw[dst + 1 + (x >> 3)] ?? 0) | (0x80 >> (x & 7));
    }
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 1; // bit depth
  ihdr[9] = 0; // greyscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Rasterise each page; returns one PNG path per page inside `work`. */
async function rasterise(pages: PdfPage[], work: string): Promise<string[]> {
  if (!existsSync(SIPS)) throw new Error('the scan fixtures need macOS /usr/bin/sips');
  const out: string[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    if (page === undefined) continue;
    const pdf = path.join(work, `page-${i + 1}.pdf`);
    const bmp = path.join(work, `page-${i + 1}.bmp`);
    const png = path.join(work, `page-${i + 1}.png`);
    await writePdf([page], {}, pdf);
    execFileSync(SIPS, ['-s', 'format', 'bmp', pdf, '--out', bmp], { stdio: 'ignore' });
    await writeFile(png, bmpToBilevelPng(await readFile(bmp)));
    out.push(png);
  }
  return out;
}

/**
 * Write an image-only PDF of `pages`. `footer` adds one line of real text to
 * every page, as a phone scanner app stamps its name at the foot — the only
 * text in the file.
 */
export async function writeScan(pages: PdfPage[], outPath: string, footer: ((page: number) => TextRun) | null = null): Promise<void> {
  const work = await mkdtemp(path.join(os.tmpdir(), 'synthetic-scan-'));
  try {
    const images = await rasterise(pages, work);
    const scanned: PdfPage[] = pages.map((p, i) => ({
      size: p.size,
      runs: footer === null ? [] : [footer(i + 1)],
      images: [{ path: images[i] ?? '', x: 0, y: 0, width: p.size[0], height: p.size[1] }],
    }));
    await writePdf(scanned, {}, outPath);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/**
 * Write a SEARCHABLE scan: the same page images with an invisible text layer
 * laid over them, as OCR software saves a scan — one run per recognised word,
 * placed on the word in the image, drawn at zero opacity so a reader sees the
 * picture and a text extractor reads the words.
 */
export async function writeSearchableScan(pages: PdfPage[], ocr: TextRun[][], outPath: string): Promise<void> {
  const work = await mkdtemp(path.join(os.tmpdir(), 'synthetic-scan-'));
  try {
    const images = await rasterise(pages, work);
    const scanned: PdfPage[] = pages.map((p, i) => ({
      size: p.size,
      runs: (ocr[i] ?? []).map((r) => ({ ...r, opacity: 0 })),
      images: [{ path: images[i] ?? '', x: 0, y: 0, width: p.size[0], height: p.size[1] }],
    }));
    await writePdf(scanned, {}, outPath);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
