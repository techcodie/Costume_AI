/**
 * Generate the PDF fixture added on 2026-12-21: pdf-devanagari-drawn-order.
 *
 * A generator of its own rather than a section of make-pdf-fixtures.ts, so
 * adding a fixture touches no PDF the corpus already pins. Output is
 * deterministic (pinned metadata, no clock, no randomness), so a rerun writes
 * byte-identical files. The Devanagari face is the macOS system one the
 * synthetic Indic scripts use; the committed PDF is the source of record and a
 * rebuild needs that file.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/tools/make-pdf-fixtures-dec21.ts
 *
 * WHAT IT GUARDS: pdf:indic-drawn-order. pdfkit writes an Indic line's text
 * layer in the order its glyphs are drawn, so the pre-base vowel sign comes
 * before its consonant (किसने is drawn िकसने) and the reph after its syllable
 * (सर्गेई is drawn सगेर्ई). Unreordered, the cues are different people from the
 * same names typed. English headings and action, Devanagari cues and speech.
 * Every name and line is invented, in the corpus vocabulary.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FONT_DEVANAGARI, hasDevanagari, LETTER_SCREENPLAY, textPages, writePdf } from '../synthetic/gen-round2/lib/pdf.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, '..', 'corpus', 'scripts');

/** Cue column 22 (3.7in) and dialogue column 10 (2.5in), from the action margin. */
const cue = (name: string): string => `${' '.repeat(22)}${name}`;
const says = (line: string): string => `${' '.repeat(10)}${line}`;

const ROWS: string[] = [
  'INT. WAR ROOM - NIGHT',
  '',
  'Maps on the wall. A kettle on a stove.',
  '',
  cue('सर्गेई'),
  says('यह चिट्ठी किसने लिखी?'),
  '',
  cue('रुक्मिणी'),
  says('हवलदार सिंह ने। मैंने पढ़ी नहीं।'),
  '',
  cue('सर्गेई'),
  says('फिर से पढ़ो, धीरे धीरे।'),
  '',
  'EXT. TRAM DEPOT - DAY',
  '',
  'A tram waits with its doors open.',
  '',
  cue('हवलदार सिंह'),
  says('किराया किसके पास है?'),
  '',
  cue('द्रागुतिन'),
  says('मेरे पास। तीन सिक्के।'),
  '',
  cue('रुक्मिणी'),
  says('दर्जी ने कुर्ता सिला, किराया उसका है।'),
  '',
  'INT. HARBOUR OFFICE - EVENING',
  '',
  'The ledger lies open on the desk.',
  '',
  cue('द्रागुतिन'),
  says('हिसाब किसने मिलाया?'),
  '',
  cue('सर्गेई'),
  says('किसी ने नहीं। पन्ना फटा है।'),
];

await writePdf(
  textPages([ROWS], LETTER_SCREENPLAY, (line) => (hasDevanagari(line) ? 'deva' : 'Courier')),
  { fonts: { deva: FONT_DEVANAGARI } },
  path.join(SCRIPTS, 'pdf-devanagari-drawn-order.pdf'),
);
process.stdout.write('wrote pdf-devanagari-drawn-order.pdf\n');
