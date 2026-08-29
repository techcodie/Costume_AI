/**
 * MEASURING A RENDERED COLOUR, IN THE SAME SPACE THE PICKER USES.
 *
 * ── ONE IMPLEMENTATION, SEVERAL CALLERS ──
 *
 * The fidelity bench and the range probe both need "how far is this image from
 * the colour we asked for". Two copies of CIELAB would drift, and they would
 * drift in the direction that matters — two probes reporting different deltas
 * for the same pair, with no way to tell which is right.
 *
 * The arithmetic matches `apps/web/lib/colour-names.ts` deliberately, so a
 * delta quoted in a report means the same thing as a delta the picker acts on
 * (`RESOLUTION_IS_LOOSE = 10`). It is duplicated rather than imported because
 * that module resolves CSS keywords through `document`, which does not exist
 * here; the shared part is the maths, and it is the part that must agree.
 *
 * ── macOS ONLY, AND NOT IN CI ──
 *
 * `sips` does the crop-and-average because it is already on the machine. A
 * PNG decoder would be a dependency carried forever so a bench script can read
 * three numbers. Nothing automated runs this.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

export type Rgb = [number, number, number];

/**
 * The average colour of an image's centre.
 *
 * Centre, because that is the garment. An average over the whole frame would
 * be an average of the garment and the backdrop, which is a number about the
 * photograph rather than about the cloth.
 */
export function centreColour(file: string, crop = 360): Rgb {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cc-'));
  const one = path.join(dir, 'one.png');
  execFileSync('sips', ['-c', String(crop), String(crop), file, '--out', one], { stdio: 'pipe' });
  execFileSync('sips', ['-z', '1', '1', one, '--out', one], { stdio: 'pipe' });
  const png = readFileSync(one);
  let off = 8;
  const idat: Buffer[] = [];
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  // A 1x1 scanline is [filter, ...channels].
  return [raw[1] ?? 0, raw[2] ?? 0, raw[3] ?? 0];
}

export function rgbFromHex(hex: string): Rgb | null {
  const t = hex.trim().replace(/^#/, '');
  const full = t.length === 3 ? t.split('').map((c) => c + c).join('') : t;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const toHex = (c: Rgb): string =>
  `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** sRGB D65 to CIELAB. Matches apps/web/lib/colour-names.ts. */
export function toLab(rgb: Rgb): Rgb {
  const lin = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = [lin[0] ?? 0, lin[1] ?? 0, lin[2] ?? 0];
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Straight dE*ab, the same measure RESOLUTION_IS_LOOSE = 10 is stated in. */
export const deltaE = (a: Rgb, b: Rgb): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** How far a rendered image's centre is from the hex that was asked for. */
export function fidelity(file: string, targetHex: string): number | null {
  const target = rgbFromHex(targetHex);
  if (target === null) return null;
  return deltaE(toLab(centreColour(file)), toLab(target));
}
