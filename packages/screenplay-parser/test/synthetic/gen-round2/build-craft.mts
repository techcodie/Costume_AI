/**
 * Craft family: the scenes a costume department reads first.
 *
 *   zg-song-picturisation   a film song over three locations and three looks   fountain, fdx, pdf, txt
 *   zm-flashback-periods    one shop in 1947, 1975 and the present             fountain, fdx, pdf, txt
 *
 * Standard screenplay layout (Letter, 55 rows, page numbers top right), the
 * same renderer as the round-1 scripts, so a difference is about the craft
 * conventions and not about the page.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZG_SCENES, ZG_TITLE, ZM_SCENES, ZM_TITLE } from './script-craft.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zg-song-picturisation', 'zm-flashback-periods'];

interface Spec {
  id: string;
  scenes: AuthoredScene[];
  title: Record<string, string>;
  kind: string;
  notes: string;
}

const SPECS: Spec[] = [
  {
    id: 'zg-song-picturisation', scenes: ZG_SCENES, title: ZG_TITLE,
    kind: 'Hindi film song picturisation, screenplay format',
    notes: 'PEHLI BAARISH: a college annual-day song picturised across three locations, with the heroine in three ' +
      'costume LOOKS in four minutes and twelve dancers in two sets of costumes. Printed the way a Hindi film script ' +
      'prints a song: `SONG: "PEHLI BAARISH" BEGINS.` and `SONG ENDS.` as all-caps action lines; lyrics in Roman ' +
      'Hindi under `MEERA (SINGING)` and `VUKUP (SINGING)`; a `CHORUS` cue; a joint `MEERA AND VUKUP (SINGING)` cue ' +
      '(listed as printed, per the README); and each new location as a full slugline ending `- SONG CONTINUES`. ' +
      'CONVENTION ASSUMED, NOT CONFIRMED: that a writer gives each song location its own slugline (some scripts print ' +
      'the whole song as one scene with the locations in the action), and that CHORUS is a speaker. A cue with an ' +
      'apostrophe: PRINCIPAL D\'FIPEV. The auditorium heading repeats when the song returns to the stage.',
  },
  {
    id: 'zm-flashback-periods', scenes: ZM_SCENES, title: ZM_TITLE,
    kind: 'period drama with flashbacks, screenplay format',
    notes: 'TEEN PEEDHIYAN: one tailoring shop in 1947, 1975 and the present, the period printed in the heading four ' +
      'ways — `- PRESENT`, `(1947)`, `- 1975` and `- DREAM SEQUENCE` — because the period is what a costume ' +
      'breakdown needs most from a heading. Lines that look like headings and are not: `FLASHBACK:` alone above a ' +
      'heading (gap of one blank line), `END FLASHBACK.` as an all-caps action line, `BACK TO PRESENT.` where a ' +
      'transition goes, and `SUPER: AUGUST, 1947.` in the action. Each is followed by a full slugline, so no scene ' +
      'boundary depends on them. One cue, two looks: HARI is 48 in a safari suit in 1975 and 99 in khadi in the ' +
      'present; YOUNG HARI (20) is a separate cue in 1947. Cues are graded as printed; which look a scene needs is ' +
      'the period in its heading.',
  },
];

export async function build(only: Set<string> | null): Promise<void> {
  for (const s of SPECS) {
    if (only !== null && !only.has(s.id)) continue;
    const dir = path.join(ROOT, s.id);
    await mkdir(dir, { recursive: true });
    const blocks = s.scenes.flatMap((sc) => sc.blocks);
    const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    await writeFile(path.join(dir, 'script.fountain'), toFountain(s.title, blocks));
    await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
    const truth: TruthFile = {
      id: s.id, kind: s.kind, screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'], notes: s.notes,
      scenes: s.scenes.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    report(s.id, checkPrinted(truth, text), `${s.scenes.length} scenes, ${pages.length} pages`);
  }
}
