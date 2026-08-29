/**
 * HOW MUCH OF THE FRAME IS ACTUALLY THE GARMENT?
 *
 * A cell's legibility is not its own width. It is the width of the SUBJECT
 * inside it, and the model does not fill the frame for a small object however
 * firmly the prompt asks: a coat spans the frame, an earring sits in the middle
 * of a field of background.
 *
 * So "a 200px cell is fine" is a claim about a coat. This measures the subject
 * extent as a fraction of the frame, per item, and multiplies it by the cell
 * width the layout would actually give — which is the number that decides
 * whether somebody can tell a watch from a ring.
 *
 * ── THE BACKGROUND IS FOUND, NOT ASSUMED ──
 *
 * Taken from the corners rather than hardcoded, because the template asks for
 * "a seamless background of one continuous tone" and the tone it picks varies.
 * A hardcoded white would measure a shadow as subject on a grey ground.
 *
 * macOS only (`sips`), and not in CI — a bench instrument, like the fidelity
 * probe next to it.
 *
 * Usage:  npx tsx scripts/cell-legibility.mts <file...>
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { inflateSync } from 'node:zlib';

/** Decode to a small RGB grid via sips, so no PNG variant has to be handled. */
function pixels(file: string, side = 128): { w: number; h: number; px: Uint8Array } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cell-'));
  const small = path.join(dir, 'small.png');
  execFileSync('sips', ['-z', String(side), String(side), file, '--out', small], { stdio: 'pipe' });
  const png = readFileSync(small);
  let off = 8;
  const idat: Buffer[] = [];
  let w = side;
  let h = side;
  let colourType = 2;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IHDR') {
      w = png.readUInt32BE(off + 8);
      h = png.readUInt32BE(off + 12);
      colourType = png[off + 8 + 9] ?? 2;
    }
    if (type === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const channels = colourType === 6 ? 4 : colourType === 2 ? 3 : 1;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels + 1;
  const out = new Uint8Array(w * h * 3);
  /*
   * UNFILTER. PNG rows carry a filter byte and `sips` uses more than `none`,
   * so skipping this would read filtered deltas as colours and every
   * measurement would be noise.
   */
  const prev = new Uint8Array(w * channels);
  const cur = new Uint8Array(w * channels);
  for (let y = 0; y < h; y += 1) {
    const rowStart = y * stride;
    const filter = raw[rowStart] ?? 0;
    for (let x = 0; x < w * channels; x += 1) {
      const rawByte = raw[rowStart + 1 + x] ?? 0;
      const a = x >= channels ? (cur[x - channels] ?? 0) : 0;
      const b = prev[x] ?? 0;
      const c = x >= channels ? (prev[x - channels] ?? 0) : 0;
      let value = rawByte;
      if (filter === 1) value = rawByte + a;
      else if (filter === 2) value = rawByte + b;
      else if (filter === 3) value = rawByte + Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value = rawByte + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      cur[x] = value & 255;
    }
    for (let x = 0; x < w; x += 1) {
      const at = (y * w + x) * 3;
      out[at] = cur[x * channels] ?? 0;
      out[at + 1] = cur[x * channels + 1] ?? out[at] ?? 0;
      out[at + 2] = cur[x * channels + 2] ?? out[at] ?? 0;
    }
    prev.set(cur);
  }
  return { w, h, px: out };
}

/** The fraction of the frame the subject spans, on its wider axis. */
function subjectExtent(file: string): { widthPct: number; heightPct: number } {
  const { w, h, px } = pixels(file);
  const at = (x: number, y: number): [number, number, number] => {
    const i = (y * w + x) * 3;
    return [px[i] ?? 0, px[i + 1] ?? 0, px[i + 2] ?? 0];
  };
  // Background from the corners — the template's tone varies, so it is found.
  const corners = [at(1, 1), at(w - 2, 1), at(1, h - 2), at(w - 2, h - 2)];
  const bg: [number, number, number] = [
    corners.reduce((s, c) => s + c[0], 0) / 4,
    corners.reduce((s, c) => s + c[1], 0) / 4,
    corners.reduce((s, c) => s + c[2], 0) / 4,
  ];
  /*
   * A generous threshold. Soft shadow is not subject, and counting it would
   * overstate how large the garment reads — which is the error that would let
   * a too-small cell pass.
   */
  const THRESHOLD = 26;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = at(x, y);
      const d = Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2]));
      if (d < THRESHOLD) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return { widthPct: 0, heightPct: 0 };
  return {
    widthPct: ((maxX - minX + 1) / w) * 100,
    heightPct: ((maxY - minY + 1) / h) * 100,
  };
}

/*
 * The cell width the layout gives at each viewport, computed from the same
 * arithmetic the CSS uses: the panel width less padding, divided into columns
 * of at least 200px.
 */
const GAP = 12;
/**
 * THE SHIPPED LAYOUT, WHICH IS FIXED COLUMNS — NOT `auto-fill`.
 *
 * This modelled `auto-fill` with a 240px floor, which is what the CSS used to
 * do. It does not any more: `auto-fill` cannot be monotonic, so the grid now
 * uses fixed columns with breakpoints. A model of the OLD layout produces
 * confident numbers about a page that no longer exists.
 *
 * These are still DERIVED figures. The browser's own measurements come from
 * composed-grid.spec.ts, which prints 1280->271px, 1366->299px, 1440->324px —
 * a little under this model because the panel padding differs. Where both
 * exist, the browser wins.
 */
function columnsAt(viewport: number): number {
  if (viewport >= 1700) return 4;
  if (viewport <= 700) return 1;
  if (viewport <= 1180) return 2;
  return 3;
}
function cellWidth(viewport: number): { columns: number; px: number } {
  const content = viewport - 270 - 56 - 48; // sidebar, main padding, panel padding
  const columns = columnsAt(viewport);
  return { columns, px: Math.floor((content - GAP * (columns - 1)) / columns) };
}

const files = process.argv.slice(2);
if (files.length === 0) throw new Error('usage: cell-legibility.mts <file...>');

console.log('viewport  columns  cell px   (DERIVED — the browser measures 271/299/324)');
for (const v of [1280, 1366, 1440]) {
  const c = cellWidth(v);
  console.log(`${String(v).padEnd(9)} ${String(c.columns).padEnd(8)} ${c.px}`);
}

console.log('\nitem                     subject % of frame   subject px in cell @1280/1366/1440');
for (const file of files) {
  const e = subjectExtent(file);
  const span = Math.max(e.widthPct, e.heightPct);
  const at = [1280, 1366, 1440]
    .map((v) => Math.round((cellWidth(v).px * span) / 100))
    .join(' / ');
  console.log(
    `${path.basename(file, '.png').padEnd(24)} ${span.toFixed(1).padStart(5)}%`
    + `              ${at}`,
  );
}
