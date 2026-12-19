/**
 * Fountain family: the syntax a plain-text screenplay never has.
 *
 *   zl-fountain-syntax   boneyard, notes, sections, synopses, scene numbers, forced elements   fountain
 *
 * The file is written by hand (script-zl.ts) because the point is syntax that
 * the round-1 layout cannot produce; the truth is written by hand beside it.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkPrinted, report, writeTruth, type TruthFile } from './lib/truth.js';
import { ZL_FOUNTAIN, ZL_SCENES } from './script-zl.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zl-fountain-syntax'];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zl-fountain-syntax')) return;
  const id = 'zl-fountain-syntax';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'script.fountain'), ZL_FOUNTAIN);
  const truth: TruthFile = {
    id, kind: 'drama spec written in Fountain, full syntax', screenplay: true, formats: ['fountain'],
    notes: 'THE BUTTON BOX: six scenes about a grandmother\'s button box, written in Fountain using the syntax a ' +
      'plain-text screenplay never has, each element per the Fountain spec (fountain.io/syntax): a title page with ' +
      'a multi-line indented Contact; `#` sections and `=` synopses; scene numbers `#1#` `#2#` `#3#` `#4#` `#4A#` ' +
      '`#5#`; a forced heading `.BUTTON GALI - DAY`; `[[notes]]`, one over three lines whose middle line is a ' +
      'complete slugline (never printed, so not a scene); a `/* boneyard */` holding a whole cut scene `#1A#` with a ' +
      'VOBIM cue (removed, so not a scene and not a speech); `@Mrs. Irani`, a forced mixed-case cue; dual dialogue ' +
      'with `^`; a speech continued over a two-space line; `~` lyrics with no cue; `!` forced all-caps action; ' +
      '`===` page break; `> FADE OUT.` forced transition; `>THE END<` centred; *emphasis* inside speeches. Fountain ' +
      'only: the syntax is the test.',
    scenes: ZL_SCENES,
  };
  await writeTruth(ROOT, truth);
  // Self-check against the source with the boneyard and notes removed: every heading and cue must be in what prints.
  const printed = ZL_FOUNTAIN.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[\[[\s\S]*?\]\]/g, '');
  report(id, checkPrinted(truth, printed), `${ZL_SCENES.length} scenes`);
}
