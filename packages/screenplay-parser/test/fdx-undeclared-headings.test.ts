/**
 * A Final Draft file whose headings are not Scene Heading paragraphs.
 *
 * Found by the synthetic script s13-fdx-headings-as-action (8 scenes): every
 * slugline was an ACTION paragraph, as happens when a writer types the heading
 * in the action element or pastes it in, and the parser returned NO SCENES.
 * A Final Draft file was read on its declared types alone, and a file that
 * declares no heading at all declared no boundary. That mechanism did not
 * describe the file; it answered "no scenes" anyway.
 *
 * The source is the corpus fixture fdx-headings-as-action, invented in the
 * corpus's anonymised vocabulary.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'corpus', 'scripts', 'fdx-headings-as-action.fdx');

describe('an fdx with no Scene Heading paragraph', () => {
  it('reads its headings from the rules, with the declared cues kept', async () => {
    const r = await parseScreenplay(await readFile(FIXTURE, 'utf8'), { format: 'fdx' });
    expect(r.scenes.map((s) => ({ slug: s.slug, who: s.characters.map((c) => c.cue) }))).toEqual([
      { slug: "INT. VESNA'S FLAT - NIGHT", who: ['VESNA', 'ALEXEI'] },
      { slug: 'EXT. TRUCK DEPOT - DAY', who: ['DRAGUTIN', 'ALEXEI'] },
      { slug: 'INT. TRAM DEPOT OFFICE - NIGHT', who: ['VESNA', 'ALEXEI'] },
    ]);
  });

  it('a file that declares its headings is still read on its declared types', async () => {
    const source = (await readFile(FIXTURE, 'utf8')).replace(
      '<Paragraph Type="Action">\n      <Text>INT. VESNA',
      '<Paragraph Type="Scene Heading">\n      <Text>INT. VESNA',
    );
    const r = await parseScreenplay(source, { format: 'fdx' });
    // Pins WHERE THE PREMISE ENDS, not a claim that this outcome is right for
    // such a file: one declared heading keeps the file on its declared types,
    // so the two headings typed as Action are lost here, exactly as they were
    // before the fall-through existed. A file that mixes the two is not solved.
    expect(r.scenes.map((s) => s.slug)).toEqual(["INT. VESNA'S FLAT - NIGHT"]);
  });
});
