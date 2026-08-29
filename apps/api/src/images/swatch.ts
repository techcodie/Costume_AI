/**
 * A FLAT COLOUR SWATCH, RENDERED HERE FROM THE STORED HEX.
 *
 * ── WHY THE SERVER DRAWS IT ──
 *
 * The swatch exists to tell an image model what colour a garment is. If the
 * browser drew it and uploaded it, the bytes the model sees would be whatever
 * that canvas produced — a colour profile, a scaling artefact, a stale value
 * from before somebody edited the palette — and NOTHING would compare it back
 * to the word we stored. The image would drift from the record silently, which
 * is the failure the whole specified-vs-chosen split exists to prevent.
 *
 * Drawing it from the stored hex at call time means the swatch cannot disagree
 * with the palette: there is one value and it is the one in the database.
 *
 * ── AND WHY IT IS STILL THE WORD THAT IS AUTHORITATIVE ──
 *
 * `lib/colour-names.ts` already settled this: the WORD is stored and sent, the
 * hex is display. That does not change here. The swatch is an ADDITIONAL
 * channel for the same fact, not a replacement — the prompt still names the
 * colour. If the two ever disagree the word wins, and the swatch is the thing
 * that is stale.
 *
 * ── ZERO DEPENDENCY, BECAUSE A PNG OF ONE COLOUR IS NOT HARD ──
 *
 * Signature, IHDR, one IDAT, IEND. `node:zlib` does the only real work. Adding
 * an image library to emit a rectangle would be a dependency carried forever
 * for eleven lines of arithmetic.
 */
import { deflateSync } from 'node:zlib';

/** #rrggbb (or #rgb) to bytes. Null when it is not a colour we can draw. */
export function rgbFromHex(hex: string): [number, number, number] | null {
  const t = hex.trim().replace(/^#/, '');
  const full = t.length === 3 ? t.split('').map((c) => c + c).join('') : t;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** PNG's CRC-32, table built once. */
const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/**
 * A square PNG of one flat colour.
 *
 * Returns null for a hex we cannot parse rather than defaulting to black: a
 * black swatch sent for an unparseable colour would be a confident wrong
 * answer, and the caller can say "no swatch" honestly instead.
 */
export function swatchPng(hex: string, size = 1024): Buffer | null {
  const rgb = rgbFromHex(hex);
  if (rgb === null || size < 1) return null;

  // Truecolour, 8 bits per channel. Each scanline carries a leading filter byte.
  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * stride;
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const at = row + 1 + x * 3;
      raw[at] = rgb[0];
      raw[at + 1] = rgb[1];
      raw[at + 2] = rgb[2];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // colour type: truecolour
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
