/**
 * HOW FAR THE RENDERED GARMENT IS FROM THE COLOUR THAT WAS ASKED FOR.
 *
 * ── WHY THIS EXISTS RATHER THAN A LOOK ──
 *
 * "The coat is the right colour" is exactly the kind of claim that survives
 * review by looking plausible. Two burgundies half a shade apart are
 * indistinguishable side by side and 20 dE apart in fact, and the whole
 * argument for feeding a swatch instead of a word rests on which one is
 * closer. So it is measured, in the same CIELAB the picker already uses, and
 * against the same RESOLUTION_IS_LOOSE = 10 the UI already treats as "a
 * different colour to a careful eye".
 *
 * The input swatch is measured too, and must come back 0.00. A fidelity
 * number from a pipeline that cannot reproduce a flat colour it drew itself
 * is not a measurement of anything.
 *
 * ── macOS ONLY, DELIBERATELY NOT IN CI ──
 *
 * `sips` does the crop-and-average because it is already on the machine and a
 * PNG decoder is a dependency this repo does not need. Nothing automated runs
 * this; it is a bench instrument for a probe, and a test that shells out to a
 * platform tool would fail on the CI box for a reason unrelated to the code.
 *
 * Usage:  npx tsx scripts/swatch-fidelity.mts
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';

/** Average colour of the centre of an image, via sips crop + 1x1 downsample. */
function centreColour(file: string, crop = 360): [number, number, number] {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cc-'));
  const one = path.join(dir, 'one.png');
  execFileSync('sips', ['-c', String(crop), String(crop), file, '--out', one], { stdio: 'pipe' });
  execFileSync('sips', ['-z', '1', '1', one, '--out', one], { stdio: 'pipe' });
  const png = readFileSync(one);
  let off = 8; const idat: Buffer[] = []; let ctype = 2;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const t = png.subarray(off + 4, off + 8).toString('ascii');
    if (t === 'IHDR') ctype = png[off + 8 + 9] ?? 2;
    if (t === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  // 1x1: [filter, ...channels]
  return [raw[1] ?? 0, raw[2] ?? 0, raw[3] ?? 0];
}

function toLab([r, g, b]: [number, number, number]): [number, number, number] {
  const lin = [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const x = (0.4124 * (lin[0] ?? 0) + 0.3576 * (lin[1] ?? 0) + 0.1805 * (lin[2] ?? 0)) / 0.95047;
  const y = 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0);
  const z = (0.0193 * (lin[0] ?? 0) + 0.1192 * (lin[1] ?? 0) + 0.9505 * (lin[2] ?? 0)) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const dE = (a: [number, number, number], b: [number, number, number]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const TARGET: [number, number, number] = [0x72, 0x2f, 0x37];
const hex = (c: [number, number, number]) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

for (const [name, file] of [
  ['swatch (input)   ', 'tmp/swatch-probe/swatch-input.png'],
  ['arm1 edit/swatch ', 'tmp/swatch-probe/arm1-edit-from-swatch.png'],
  ['arm2 generate/word', 'tmp/swatch-probe/arm2-generate-from-word.png'],
] as const) {
  const c = centreColour(file);
  console.log(`${name}  ${hex(c)}  rgb(${c.join(',')})  deltaE vs #722f37 = ${dE(toLab(c), toLab(TARGET)).toFixed(2)}`);
}
