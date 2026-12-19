/**
 * A TEXT-DENSE 200-PAGE REFERENCE PDF OF ABOUT 5 MB, for the assistant's library (docs/big-files.md).
 *
 * The other half of "what happens with a 200-page, 5 MB PDF?": not a screenplay but the kind of file an admin adds to
 * the assistant's library, a costume and fabric handbook. Every page carries a running header, a "Page N of M" footer,
 * one picture (a magnified swatch, generated here as an RGB PNG with grain, so it does not compress away) and body
 * text set close, the way a reference book is. Every fifth page repeats one care note word for word, as such books
 * do. All of it is invented, from the seed: no real book, brand or person.
 *
 * The pictures are what bring the file to about 5 MB; `--swatch` sets their size in pixels (larger, a bigger file).
 *
 * Usage:
 *   npx tsx scripts/qa/big-handbook.mts <out-dir> [--pages 200] [--swatch 92] [--seed 1991]
 * Writes <out-dir>/big-handbook.pdf.
 */
import { createWriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

import { grainPng } from './grain-png.mjs';

// pdfkit is a dependency of apps/api; resolved from there, so this script needs nothing installed of its own.
const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
const PDFDocument = require('pdfkit') as typeof import('pdfkit');

const at = (flag: string): string | null => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
};
const OUT = process.argv[2];
if (OUT === undefined || OUT.startsWith('--')) {
  process.stderr.write('usage: npx tsx scripts/qa/big-handbook.mts <out-dir> [--pages 200] [--swatch 92] [--seed 1991]\n');
  process.exit(1);
}
const PAGES = Number(at('--pages') ?? '200');
const SWATCH = Number(at('--swatch') ?? '92');
const SEED = Number(at('--seed') ?? '1991');
if (!Number.isInteger(PAGES) || PAGES < 1 || !Number.isInteger(SWATCH) || SWATCH < 8) throw new Error('--pages and --swatch must be whole numbers');

/** mulberry32: the same seed writes the same bytes. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const pick = <T,>(xs: readonly T[]): T => {
  const x = xs[Math.floor(rand() * xs.length)];
  if (x === undefined) throw new Error('impossible: picked from an empty list');
  return x;
};

const CHAPTERS = [
  'Fibres and where they come from', 'Wool and worsted', 'Cotton, linen and the bast fibres', 'Silk and its imitations',
  'Weaves: plain, twill and satin', 'Knits and stretch', 'Dyeing and fading', 'Ageing a garment for the camera',
  'Period silhouettes', 'Tailoring and the jacket', 'Uniforms and insignia', 'Linings, interfacings and padding',
  'Trims, buttons and closures', 'Embroidery and surface work', 'Leather, fur and their substitutes',
  'Care, cleaning and storage', 'Fittings and alterations', 'Continuity on set', 'Hire, stock and returns', 'Glossary',
];
const FABRIC = ['wool crepe', 'cotton drill', 'linen canvas', 'silk taffeta', 'viscose satin', 'worsted serge', 'cotton lawn',
  'wool melton', 'linen union', 'silk organza', 'cotton velvet', 'wool tweed', 'polyester georgette', 'cotton poplin', 'wool gabardine'];
const PROPERTY = ['drapes softly', 'holds a crease', 'frays at a cut edge', 'shrinks when washed hot', 'catches the light',
  'reads darker on camera', 'creases at the elbow', 'takes dye evenly', 'pills where it rubs', 'keeps its shape under a lining'];
const USE = ['a period overcoat', 'a station porter\'s jacket', 'a ball gown\'s underskirt', 'a soldier\'s greatcoat',
  'a nurse\'s apron', 'a stage curtain', 'a summer dress', 'a waistcoat back', 'a dancer\'s practice skirt', 'a judge\'s robe'];
const ADVICE = ['press it under a damp cloth', 'cut it on the straight grain', 'stay-stitch the neckline first',
  'test the dye on an offcut', 'sew it with a fine needle', 'line it to stop it seating', 'steam it rather than iron it',
  'keep a sample in the continuity file', 'label every piece before it goes to the cutter', 'brush it along the nap'];
const MEASURE = ['in the first fitting', 'before the hem is turned', 'after the second wash', 'under the studio lights',
  'once the padding is in', 'when the actor is seated', 'on the day of the shoot'];

function sentence(): string {
  const f = pick(FABRIC);
  switch (Math.floor(rand() * 6)) {
    case 0: return `${f[0]?.toUpperCase() ?? ''}${f.slice(1)} ${pick(PROPERTY)}, which makes it a fair choice for ${pick(USE)}.`;
    case 1: return `When working with ${f}, ${pick(ADVICE)} and check the result ${pick(MEASURE)}.`;
    case 2: return `A ${f} of ${120 + Math.floor(rand() * 380)} grams to the metre ${pick(PROPERTY)} and suits ${pick(USE)}.`;
    case 3: return `For ${pick(USE)}, the cutter will usually ${pick(ADVICE)}, because the cloth ${pick(PROPERTY)}.`;
    case 4: return `Allow ${2 + Math.floor(rand() * 9)} per cent for movement ${pick(MEASURE)}, as ${f} ${pick(PROPERTY)}.`;
    default: return `The designer should ${pick(ADVICE)} ${pick(MEASURE)}; ${f} ${pick(PROPERTY)} and ${pick(PROPERTY)}.`;
  }
}
const paragraph = (n: number): string => Array.from({ length: n }, sentence).join(' ');
const CARE_NOTE = 'Care note. Every garment that goes on set is labelled with its character, its scene and its size, and comes back to the store the same day. A garment that is damaged is reported before it is repaired, so the continuity file shows what the camera saw.';

const W = 595.28;
const H = 841.89;
const M = { left: 54, right: 54, top: 64, bottom: 64 };
const BODY_W = W - M.left - M.right;
const BODY = { size: 9.5, gap: 1.2 };

await mkdir(OUT, { recursive: true });
const file = path.join(OUT, 'big-handbook.pdf');
const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, info: { Title: 'Costume and Fabric Handbook', Producer: 'costume-ai qa', Creator: 'costume-ai qa', CreationDate: new Date(Date.UTC(2026, 11, 19)), ModDate: new Date(Date.UTC(2026, 11, 19)) } });
const stream = createWriteStream(file);
doc.pipe(stream);

for (let p = 1; p <= PAGES; p += 1) {
  doc.addPage({ size: 'A4', margin: 0 });
  // Running header and footer: furniture the library should leave out.
  doc.font('Helvetica').fontSize(8).fillColor('#555555');
  doc.text('Costume and Fabric Handbook - Reference edition', M.left, 34, { width: BODY_W, align: 'center', lineBreak: false });
  doc.text(`Page ${p} of ${PAGES}`, M.left, H - 40, { width: BODY_W, align: 'center', lineBreak: false });
  doc.fillColor('#000000');
  let y = M.top;
  const chapter = Math.floor((p - 1) / Math.max(1, Math.ceil(PAGES / CHAPTERS.length)));
  if ((p - 1) % Math.max(1, Math.ceil(PAGES / CHAPTERS.length)) === 0) {
    doc.font('Helvetica-Bold').fontSize(14).text(`Chapter ${chapter + 1}. ${CHAPTERS[chapter % CHAPTERS.length] ?? ''}`, M.left, y, { width: BODY_W });
    y = doc.y + 6;
  }
  // One plate a page, with its caption beside it.
  doc.image(grainPng(SWATCH, rand), M.left, y, { width: 72, height: 72 });
  doc.font('Helvetica-Oblique').fontSize(8.5).text(`Plate ${p}. ${pick(FABRIC)}, magnified about ten times, showing the ${pick(['twill line', 'grain', 'nap', 'selvedge', 'weft'])}.`, M.left + 82, y + 4, { width: BODY_W - 82 });
  y += 80;
  doc.font('Helvetica').fontSize(BODY.size);
  const paras = p % 5 === 0 ? [CARE_NOTE] : [];
  const bottom = H - M.bottom;
  // Fill the page: whole paragraphs while they fit, then the longest shorter one that does.
  for (;;) {
    let para = paras.shift() ?? paragraph(4 + Math.floor(rand() * 5));
    const fits = (t: string): boolean => y + doc.heightOfString(t, { width: BODY_W, lineGap: BODY.gap }) <= bottom;
    while (!fits(para)) {
      const cut = para.lastIndexOf('. ', para.length - 3);
      if (cut < 0) { para = ''; break; }
      para = para.slice(0, cut + 1);
    }
    if (para === '') break;
    doc.text(para, M.left, y, { width: BODY_W, lineGap: BODY.gap, align: 'justify' });
    y = doc.y + 5;
  }
}
doc.end();
await new Promise<void>((resolve, reject) => { stream.on('finish', () => resolve()); stream.on('error', reject); });
const { size } = await stat(file);
process.stdout.write(`${PAGES} pages, ${size} bytes (${(size / (1024 * 1024)).toFixed(2)} MiB) -> ${file}\n`);
