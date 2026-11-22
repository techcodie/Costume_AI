/**
 * THE PNG READER, HALVER AND WRITER (Update 5, Prompt 10c) — what makes a 512
 * picture truly 512.
 *
 * An image service compresses with ADAPTIVE filtering: any row may use any of
 * the five PNG filters. So the reader is checked against a picture written
 * here with every filter, rows chosen to make each filter's arithmetic matter
 * (Paeth's ties, Average's carry), and must give back the pixels exactly.
 */
import { deflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { halve, pngSize, readPng, UnsupportedPng, writePng, type Rgba } from '../src/images/png.js';
import { swatchPng } from '../src/images/swatch.js';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const byte of b) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name: string, body: Buffer): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, 'ascii');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(name, 'ascii'), body])), 8 + body.length);
  return out;
}

/** An RGB picture written with the given filter on each row — the encoder side of the five filters. */
function filteredPng(width: number, rows: number[][], filters: number[], opts: { depth?: number; interlace?: number } = {}): Buffer {
  const bpp = 3;
  const stride = width * bpp;
  const out: number[] = [];
  rows.forEach((row, y) => {
    const filter = filters[y] ?? 0;
    const up = y === 0 ? new Array<number>(stride).fill(0) : rows[y - 1] ?? [];
    out.push(filter);
    for (let i = 0; i < stride; i += 1) {
      const x = row[i] ?? 0;
      const a = i >= bpp ? row[i - bpp] ?? 0 : 0;
      const b = up[i] ?? 0;
      const c = i >= bpp ? up[i - bpp] ?? 0 : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out.push((x - pred + 256) & 0xff);
    }
  });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(rows.length, 4);
  ihdr[8] = opts.depth ?? 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = opts.interlace ?? 0;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(out))), chunk('IEND', Buffer.alloc(0))]);
}

describe('readPng', () => {
  it('reads every one of the five row filters back to the exact pixels', () => {
    // Five rows of four pixels; values chosen so Average carries and Paeth meets ties.
    const rows = [
      [10, 20, 30, 200, 210, 220, 255, 0, 128, 7, 7, 7],
      [12, 22, 32, 199, 211, 219, 254, 1, 129, 8, 6, 9],
      [250, 5, 60, 3, 250, 61, 2, 249, 62, 1, 248, 63],
      [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
      [0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255],
    ];
    const img = readPng(filteredPng(4, rows, [0, 1, 2, 3, 4]));
    expect([img.width, img.height]).toEqual([4, 5]);
    const rgb = rows.flat();
    for (let p = 0; p < 20; p += 1) {
      expect([...img.data.subarray(p * 4, p * 4 + 4)]).toEqual([rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2], 255]);
    }
  });

  it('REFUSES what it cannot read rather than guessing: 16-bit and interlaced pictures', () => {
    expect(() => readPng(filteredPng(1, [[1, 2, 3, 4, 5, 6]], [0], { depth: 16 }))).toThrow(UnsupportedPng);
    expect(() => readPng(filteredPng(1, [[1, 2, 3]], [0], { interlace: 1 }))).toThrow(UnsupportedPng);
    expect(() => readPng(Buffer.from('not a png'))).toThrow(UnsupportedPng);
  });
});

describe('halve and writePng', () => {
  it('averages each two-by-two block, and writes what it read', () => {
    const img: Rgba = { width: 2, height: 2, data: new Uint8Array([0, 0, 0, 255, 100, 0, 0, 255, 0, 200, 0, 255, 0, 0, 40, 255]) };
    const half = halve(img);
    expect([half.width, half.height]).toEqual([1, 1]);
    expect([...half.data]).toEqual([25, 50, 10, 255]);
    const back = readPng(writePng(img));
    expect([...back.data]).toEqual([...img.data]);
  });

  it('keeps transparency when a pixel is not opaque', () => {
    const img: Rgba = { width: 1, height: 1, data: new Uint8Array([9, 8, 7, 128]) };
    expect([...readPng(writePng(img)).data]).toEqual([9, 8, 7, 128]);
  });

  it('a 1024 picture halves to a true 512, the same colour', () => {
    const source = swatchPng('#336699', 1024);
    if (source === null) throw new Error('no swatch');
    const out = writePng(halve(readPng(source)));
    expect(pngSize(out)).toEqual({ width: 512, height: 512 });
    expect([...readPng(out).data.subarray(0, 4)]).toEqual([0x33, 0x66, 0x99, 255]);
  });

  it('an odd side does not halve, and says so', () => {
    expect(() => halve({ width: 3, height: 2, data: new Uint8Array(24) })).toThrow(UnsupportedPng);
  });
});
