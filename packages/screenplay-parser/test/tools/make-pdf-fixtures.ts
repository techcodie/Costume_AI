/**
 * Generate the committed PDF fixtures.
 *
 * The PDFs live in test/corpus/scripts/ and are committed, so CI only ever
 * parses them — generation is a one-time authoring step, not a test-time
 * dependency. Output is deterministic: an LCG rather than Math.random, and
 * pinned document metadata, so regenerating produces byte-identical files and
 * a rerun does not create a meaningless binary diff.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/tools/make-pdf-fixtures.ts
 */
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  renderAdversarialPdf,
  renderDualDialoguePdf,
  renderOrphanedWrapPdf,
  renderLeftMarginNumberedPdf,
  renderShootingScriptPdf,
  renderEncryptedPdf,
  renderWatermarkedPdf,
} from './render-pdf-adversarial.js';
import { renderTextToPdf } from './render-pdf.js';

/**
 * Devanagari font for pdf-no-tounicode.
 *
 * A one-time GENERATION dependency, not a test-time one: the PDF is committed
 * and CI only parses it. Skipped with a message when absent so the generator
 * still works on a machine without it.
 *
 * FOLLOW-UP: vendor Noto Sans Devanagari (OFL, redistributable) into
 * test/corpus/fonts/ and regenerate, so provenance is unambiguous and the
 * fixture reproduces anywhere.
 */
const DEVANAGARI_FONT = '/System/Library/Fonts/Supplemental/DevanagariMT.ttc';
// NOTE: this face produces a PDF with NO usable ToUnicode map, which is why the
// fixture it generates is pdf-no-tounicode and asserts a refusal. A fixture
// proving Devanagari ROUND-TRIPS needs a different, redistributable font.
const DEVANAGARI_FACE = 'DevanagariMT';

/** Rendered straight through, asserted against their text twin by identicalTo. */
const TWINS = [
  'text-standard',
  'text-continued',
  'text-numbered',
  'text-parentheticals',
  'text-long-locations',
  'text-dialogue-mentions',
];

/**
 * Per-source render options.
 *
 * Both entries here declare their own pagination in their furniture and neither
 * paginates at 55 lines. text-continued prints pages 22-24 with (CONTINUED) at
 * each foot, breaking at 42 and 41 lines; text-realistic-density prints eight
 * page numbers at intervals of 38 to 46. Rendered at the default, both produced
 * artifacts that contradicted themselves — printed numbers stacking two to a
 * physical page, and physical pages carrying none at all. The parser reads the
 * FIRST printed number on each page, correctly, so every page attribution after
 * the first collision slid by one.
 *
 * Neither was an expectation problem. The expectations already described the
 * coherent document; it was the artifact that had never matched them.
 */
const RENDER_OPTIONS: Record<string, { alignPagesToPrintedNumbers?: boolean }> = {
  'text-continued': { alignPagesToPrintedNumbers: true },
  'text-realistic-density': { alignPagesToPrintedNumbers: true },
};

/** Rendered, but with expectations of their own — see each fixture's notes. */
const BESPOKE = ['text-titlepage', 'text-realistic-density'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, '..', 'corpus', 'scripts');

/** The password for pdf-encrypted. Committed on purpose: it is a fixture. */
export const FIXTURE_PASSWORD = 'barents1962';

async function main(): Promise<void> {
  const source = await readFile(path.join(SCRIPTS, 'text-standard.txt'), 'utf8');

  await renderAdversarialPdf(source, path.join(SCRIPTS, 'pdf-fragmented.pdf'), {
    shuffle: true,
  });
  await renderAdversarialPdf(source, path.join(SCRIPTS, 'pdf-irregular-leading.pdf'), {
    shuffle: true,
    irregularLeading: true,
  });
  await renderWatermarkedPdf(source, path.join(SCRIPTS, 'pdf-watermarked.pdf'));
  // The encrypted fixture cannot be generated deterministically — see
  // renderEncryptedPdf — so it is written once and left alone. Rewriting it on
  // every run would produce a whole-file binary diff that says nothing.
  const encrypted = path.join(SCRIPTS, 'pdf-encrypted.pdf');
  const force = process.argv.includes('--force');
  const exists = await access(encrypted).then(
    () => true,
    () => false,
  );
  if (exists && !force) {
    process.stdout.write('Skipped pdf-encrypted.pdf (exists; not reproducible, pass --force)\n');
  } else {
    await renderEncryptedPdf(source, encrypted, FIXTURE_PASSWORD);
    process.stdout.write('Wrote pdf-encrypted.pdf\n');
  }

  // --- straight renders -----------------------------------------------------
  for (const name of [...TWINS, ...BESPOKE]) {
    const body = await readFile(path.join(SCRIPTS, `${name}.txt`), 'utf8');
    const out = name.replace(/^text-/, 'pdf-');
    await renderTextToPdf(body, path.join(SCRIPTS, `${out}.pdf`), RENDER_OPTIONS[name] ?? {});
  }

  // --- gap closers ----------------------------------------------------------
  // slug.numbered.v1 reads blankBefore and slug.intext.v1 does not, so only a
  // NUMBERED document rendered with irregular leading can guard the modal
  // leading derivation.
  await renderAdversarialPdf(
    await readFile(path.join(SCRIPTS, 'text-numbered.txt'), 'utf8'),
    path.join(SCRIPTS, 'pdf-numbered-irregular-leading.pdf'),
    { shuffle: true, irregularLeading: true },
  );

  // pdf:modal-leading needs a document whose scenes depend on blankBefore
  // UNCONDITIONALLY. slug.numbered.v1 stopped being that document when it
  // moved to geometry-first — it consults blankBefore only when geometry is
  // unusable, which on a PDF it never is — so pdf-numbered-irregular-leading
  // silently stopped guarding the switch. slug.custom.v1 has no geometry
  // escape hatch: hasSeparationAbove gates every match.
  await renderAdversarialPdf(
    await readFile(path.join(SCRIPTS, 'text-custom-headers.txt'), 'utf8'),
    path.join(SCRIPTS, 'pdf-custom-irregular-leading.pdf'),
    // 12pt type on 10pt leading: a condensed export. Jitter alone was not
    // enough — at 12-on-12 the fontSize * 1.2 fallback still rounds a blank
    // gap to one blank line, so the fixture passed with the mechanism
    // disabled and guarded nothing.
    { shuffle: true, irregularLeading: true, baseLeading: 10, collapseBlankRuns: true },
  );

  // Tuned so one heading lands at DIFFERENT top-edge slots on two pages —
  // see the fixture notes. Rendered straight, no adversarial options.
  await renderTextToPdf(
    await readFile(path.join(HERE, 'sources', 'edge-slot-collision.txt'), 'utf8'),
    path.join(SCRIPTS, 'pdf-edge-slot-collision.pdf'),
  );

  // --- bespoke layouts ------------------------------------------------------
  await renderDualDialoguePdf(path.join(SCRIPTS, 'pdf-dual-dialogue.pdf'));
  await renderShootingScriptPdf(path.join(SCRIPTS, 'pdf-shooting-script.pdf'));
  await renderOrphanedWrapPdf(path.join(SCRIPTS, 'pdf-orphaned-wraps.pdf'));
  await renderLeftMarginNumberedPdf(path.join(SCRIPTS, 'pdf-left-margin-numbered.pdf'));

  const fontExists = await access(DEVANAGARI_FONT).then(
    () => true,
    () => false,
  );
  if (fontExists) {
    await renderTextToPdf(
      await readFile(path.join(SCRIPTS, 'text-scene-keyword.txt'), 'utf8'),
      path.join(SCRIPTS, 'pdf-no-tounicode.pdf'),
      { font: DEVANAGARI_FONT, fontFace: DEVANAGARI_FACE },
    );
  } else {
    process.stdout.write(
      `SKIPPED pdf-no-tounicode.pdf: ${DEVANAGARI_FONT} not found. The committed PDF is ` +
        'unaffected; this only matters if you are regenerating it.\n',
    );
  }

  process.stdout.write('Generated PDF fixtures\n');
}

await main();
