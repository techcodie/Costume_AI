/**
 * Family s, Final Draft files whose paragraph TYPES are wrong — what a script
 * pasted into Final Draft, or typed there by someone who never changed the
 * element, looks like. The words and their order are s-paper-letter's FDX.
 *
 *   s13-fdx-headings-as-action  every Scene Heading paragraph typed as Action; the rest correct
 *   s14-fdx-all-general         every paragraph typed General, Final Draft's unformatted element
 *
 * Nothing here reads the parser. The truth is s-paper-letter's.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { toFdx } from '../gen-i-o/layout.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['s13-fdx-headings-as-action', 's14-fdx-all-general'];

const KIND = 'drama spec, costume-hire house (one script, more containers)';
const SHARED =
  'THE LAST FITTING, the script of s-paper-letter (gen-round2/script-s.ts) as a Final Draft file: the same paragraphs ' +
  'in the same order with the same words as s-paper-letter/script.fdx. Only the paragraph TYPES differ. ';

/** Replace every match and insist on how many there were, so a change upstream cannot make this a no-op. */
function retype(fdx: string, re: RegExp, to: string, expected: number | 'some'): string {
  const n = (fdx.match(re) ?? []).length;
  if (expected === 'some' ? n === 0 : n !== expected) throw new Error(`fdx retype: ${n} matches of ${String(re)}, expected ${expected}`);
  return fdx.replace(re, to);
}

export async function build(only: Set<string> | null): Promise<void> {
  const want = (id: string): boolean => only === null || only.has(id);
  const blocks = S_SCENES.flatMap((s) => s.blocks);
  const scenes = S_SCENES.map(sceneTruth);
  const fdx = toFdx(blocks);
  const base: TruthFile = { id: 's-paper-letter', kind: KIND, screenplay: true, formats: [], notes: '', scenes };
  const write = async (id: string, body: string, notes: string, summary: string): Promise<void> => {
    if (!want(id)) return;
    const d = path.join(ROOT, id);
    await mkdir(d, { recursive: true });
    await writeFile(path.join(d, 'script.fdx'), body);
    const t: TruthFile = { id, kind: KIND, screenplay: true, formats: ['fdx'], notes: SHARED + notes, scenes };
    await writeTruth(ROOT, t);
    report(id, [...checkPrinted(t, body), ...checkTwins(base, t)], summary);
  };

  await write('s13-fdx-headings-as-action',
    retype(fdx, /<Paragraph Type="Scene Heading"/g, '<Paragraph Type="Action"', S_SCENES.length),
    `Every one of the ${S_SCENES.length} sluglines is an ACTION paragraph instead of a Scene Heading, as happens when a ` +
    'writer types the heading in the action element (it looks the same in capitals) or pastes it in. Characters, ' +
    'dialogue, parentheticals and transitions keep their types. Each slugline still reads INT. or EXT., a place and a ' +
    'time, so the script still has its eight scenes; a reader that trusts the declared types finds none.',
    `${scenes.length} scenes, headings typed as Action`);

  await write('s14-fdx-all-general',
    retype(fdx, /<Paragraph Type="[^"]+"/g, '<Paragraph Type="General"', 'some'),
    'EVERY paragraph is GENERAL, Final Draft\'s unformatted element: what a script pasted into Final Draft without ' +
    'reformatting becomes. There are no declared headings, cues or dialogue at all — only the words, one paragraph ' +
    'each, in order: a heading paragraph reads INT. or EXT., a cue paragraph is a name in capitals and the paragraph ' +
    'after it is the speech.',
    `${scenes.length} scenes, every paragraph General`);
}
