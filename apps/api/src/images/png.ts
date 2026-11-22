/**
 * READ, HALVE AND WRITE A PNG — Update 5, Prompt 10c, for the 512 px size.
 *
 * The image service draws nothing smaller than 655,360 pixels (read
 * 2026-11-22), so a 512 picture is drawn at 1024 and halved here, which makes
 * it truly 512 rather than a 1024 picture called 512. Zero dependencies: Node's
 * zlib, and the PNG format's own five row filters.
 *
 * Reads 8-bit greyscale, greyscale with alpha, truecolour, truecolour with
 * alpha and palette pictures, not interlaced — what an image service returns.
 * Anything else is REFUSED (`UnsupportedPng`), never guessed at: the caller
 * keeps the picture at the size it came in and says so.
 */
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class UnsupportedPng extends Error {
  constructor(why: string) {
    super(`this PNG cannot be resized here: ${why}`);
    this.name = 'UnsupportedPng';
  }
}

/** Width and height from the IHDR, or null when the bytes are not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length < 24 || !b.subarray(0, 8).equals(SIGNATURE) || b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

export interface Rgba { width: number; height: number; /** 4 bytes a pixel, row by row. */ data: Uint8Array }

/** Decode a PNG to RGBA. */
export function readPng(bytes: Uint8Array): Rgba {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!b.subarray(0, 8).equals(SIGNATURE)) throw new UnsupportedPng('not a PNG');
  let at = 8;
  let width = 0; let height = 0; let depth = 0; let type = -1; let interlace = 0;
  let palette: Buffer | null = null;
  let transparency: Buffer | null = null;
  const idat: Buffer[] = [];
  while (at + 8 <= b.length) {
    const length = b.readUInt32BE(at);
    const name = b.toString('ascii', at + 4, at + 8);
    const body = b.subarray(at + 8, at + 8 + length);
    if (name === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      depth = body[8] ?? 0; type = body[9] ?? -1; interlace = body[12] ?? 0;
    } else if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') transparency = body;
    else if (name === 'IDAT') idat.push(body);
    else if (name === 'IEND') break;
    at += 12 + length;
  }
  if (width <= 0 || height <= 0) throw new UnsupportedPng('no picture header');
  if (depth !== 8) throw new UnsupportedPng(`bit depth ${depth}`);
  if (interlace !== 0) throw new UnsupportedPng('interlaced');
  const channels = type === 0 ? 1 : type === 2 ? 3 : type === 3 ? 1 : type === 4 ? 2 : type === 6 ? 4 : 0;
  if (channels === 0) throw new UnsupportedPng(`colour type ${type}`);
  if (type === 3 && palette === null) throw new UnsupportedPng('a palette picture with no palette');

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new UnsupportedPng('the picture data is short');
  const rows = Buffer.alloc(stride * height);
  const prior = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = rows.subarray(y * stride, (y + 1) * stride);
    const up = y === 0 ? prior : rows.subarray((y - 1) * stride, y * stride);
    for (let i = 0; i < stride; i += 1) {
      const x = line[i] ?? 0;
      const a = i >= channels ? out[i - channels] ?? 0 : 0;
      const u = up[i] ?? 0;
      const c = i >= channels ? up[i - channels] ?? 0 : 0;
      // The five filters of the PNG specification (ISO/IEC 15948, 9.2).
      switch (filter) {
        case 0: out[i] = x; break;
        case 1: out[i] = (x + a) & 0xff; break;
        case 2: out[i] = (x + u) & 0xff; break;
        case 3: out[i] = (x + ((a + u) >> 1)) & 0xff; break;
        case 4: {
          const p = a + u - c;
          const pa = Math.abs(p - a); const pb = Math.abs(p - u); const pc = Math.abs(p - c);
          out[i] = (x + (pa <= pb && pa <= pc ? a : pb <= pc ? u : c)) & 0xff;
          break;
        }
        default: throw new UnsupportedPng(`row filter ${filter}`);
      }
    }
  }

  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    const s = p * channels;
    let r = 0; let g = 0; let bl = 0; let al = 255;
    if (type === 0) { r = g = bl = rows[s] ?? 0; }
    else if (type === 4) { r = g = bl = rows[s] ?? 0; al = rows[s + 1] ?? 255; }
    else if (type === 2) { r = rows[s] ?? 0; g = rows[s + 1] ?? 0; bl = rows[s + 2] ?? 0; }
    else if (type === 6) { r = rows[s] ?? 0; g = rows[s + 1] ?? 0; bl = rows[s + 2] ?? 0; al = rows[s + 3] ?? 255; }
    else {
      const index = rows[s] ?? 0;
      r = palette?.[index * 3] ?? 0; g = palette?.[index * 3 + 1] ?? 0; bl = palette?.[index * 3 + 2] ?? 0;
      al = transparency !== null && index < transparency.length ? transparency[index] ?? 255 : 255;
    }
    data.set([r, g, bl, al], p * 4);
  }
  return { width, height, data };
}

/** Halve both sides, each new pixel the average of the four it covers. */
export function halve(img: Rgba): Rgba {
  if (img.width % 2 !== 0 || img.height % 2 !== 0) throw new UnsupportedPng(`${img.width} × ${img.height} does not halve evenly`);
  const width = img.width / 2;
  const height = img.height / 2;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let ch = 0; ch < 4; ch += 1) {
        const at = (yy: number, xx: number): number => img.data[(yy * img.width + xx) * 4 + ch] ?? 0;
        const sum = at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1);
        data[(y * width + x) * 4 + ch] = Math.round(sum / 4);
      }
    }
  }
  return { width, height, data };
}

function chunk(name: string, body: Buffer): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, 'ascii');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(name, 'ascii'), body])), 8 + body.length);
  return out;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const byte of b) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Encode RGBA as a PNG: truecolour, with alpha only when a pixel is not opaque. */
export function writePng(img: Rgba): Uint8Array {
  let opaque = true;
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] !== 255) { opaque = false; break; }
  const channels = opaque ? 3 : 4;
  const stride = img.width * channels;
  const raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y += 1) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < img.width; x += 1) {
      const s = (y * img.width + x) * 4;
      const d = y * (stride + 1) + 1 + x * channels;
      raw[d] = img.data[s] ?? 0; raw[d + 1] = img.data[s + 1] ?? 0; raw[d + 2] = img.data[s + 2] ?? 0;
      if (!opaque) raw[d + 3] = img.data[s + 3] ?? 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return new Uint8Array(Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
