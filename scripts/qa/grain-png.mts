/**
 * A PICTURE THAT DOES NOT COMPRESS AWAY, for the big-file generators: an 8-bit RGB PNG of a twill's diagonal with the
 * grain of the yarn as noise. pdfkit embeds a PNG's image data as it stands, so `px` sets what each picture adds to a
 * PDF (about px * px * 3 bytes), and so how close a generated file comes to 5 MB.
 */
import { crc32, deflateSync } from 'node:zlib';

function png(w: number, h: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  // Each row starts with filter byte 0 (none).
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = pixel(x, y);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** A `px` by `px` swatch in one colour from `rand`, with a twill line and grain. */
export function grainPng(px: number, rand: () => number): Buffer {
  const base = [60 + rand() * 150, 40 + rand() * 150, 30 + rand() * 150];
  const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  return png(px, px, (x, y) => {
    const twill = (x + y) % 6 < 3 ? 18 : -18;
    const grain = (rand() - 0.5) * 70;
    return [clamp((base[0] ?? 0) + twill + grain), clamp((base[1] ?? 0) + twill + grain), clamp((base[2] ?? 0) + twill + grain)];
  });
}
