/**
 * A LONG-TAKE EXCERPT KEEPS ITS INT./EXT. HEADINGS — AND ONLY WHERE NOTHING
 * ELSE COULD HAVE READ THE DOCUMENT.
 *
 * Eight measured pages, two scenes: an excerpt of a feature whose scenes run
 * for pages. slug.intext.v1 finds both headings and the dialogue gate passes,
 * but the density gate's plausibility is symmetric and rejected intext for
 * being SPARSE (2 scenes where 8 pages suggest about 10). No other style
 * survived, so the document came back as one scene with no heading at all —
 * sparser than the reading the gate refused.
 *
 * The rule under test: a sparse intext reading stands when NO OTHER READING
 * COULD TAKE THE DOCUMENT, and says so. Its first version tested "every style
 * was rejected" instead, and review found the two come apart:
 *
 *   - unclaimed heading-shaped lines: two INT./EXT. headings among five bare
 *     ones that never recur became a confident, silent two-scene reading of a
 *     seven-scene script;
 *   - a style rejected by the relative gate against the sparse intext lines
 *     themselves: a custom-style script typing INT. on some headings lost its
 *     style to them.
 *
 * Every case below is asserted on counts, codes and gate records, never on
 * script text: headings recur in these scripts by design.
 *
 * Names are the corpus's own vocabulary or invented; nothing here comes from
 * any script. The x3/x4 sources are the committed synthetic scripts.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { withDisabled } from '../src/mutation.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYNTHETIC = path.join(HERE, 'synthetic');
const CORPUS = path.join(HERE, 'corpus', 'scripts');

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

/** One page of a running exchange: unique lines, so nothing recurs. */
function page(n: number, heading: string | null): string {
  const out: string[] = [];
  if (heading !== null) out.push(heading, '');
  for (let k = 0; k < 6; k += 1) {
    const at = n * 10 + k;
    out.push(`The ledger lies open at page ${at}, ink still wet on row ${at + 1}.`, '');
    out.push(`${CUE}${k % 2 === 0 ? 'VESNA' : 'ALEXEI'}`);
    out.push(`${DIALOGUE}Entry ${at}: four coats, one hat, a parcel for row ${at + 2}.`, '');
  }
  return out.join('\n');
}

const HEADINGS = ['INT. HARBOUR OFFICE - NIGHT', 'EXT. RIVER BRIDGE - DAWN'];

const SCRIPT = [0, 1, 2, 3, 4, 5, 6, 7]
  .map((n) => page(n, n === 0 ? (HEADINGS[0] ?? null) : n === 4 ? (HEADINGS[1] ?? null) : null))
  .join('\n\f');

const codes = (r: { warnings: { code: string }[] }): string[] => r.warnings.map((w) => w.code);

/**
 * A committed synthetic script with INT./EXT. typed onto some of its bare
 * headings. The headings are found by their text in truth.json and must each
 * be printed exactly once, or the prefix lands somewhere unknown.
 */
async function withIntExt(id: string, prefixes: Record<number, string>): Promise<string> {
  const dir = path.join(SYNTHETIC, id);
  const lines = (await readFile(path.join(dir, 'script.txt'), 'utf8')).split('\n');
  const truth = JSON.parse(await readFile(path.join(dir, 'truth.json'), 'utf8')) as { scenes: { heading: string }[] };
  for (const [scene, prefix] of Object.entries(prefixes)) {
    const heading = truth.scenes[Number(scene)]?.heading ?? '';
    const at = lines.flatMap((l, i) => (l.trim() === heading ? [i] : []));
    expect(at, `${id} scene ${scene}`).toHaveLength(1);
    const i = at[0] ?? -1;
    lines[i] = `${prefix} ${lines[i]?.trim() ?? ''}`;
  }
  return lines.join('\n');
}

describe('a sparse intext reading when nothing else could read the document', () => {
  it('reads both INT./EXT. headings of an eight-page, two-scene excerpt', async () => {
    const r = await parseScreenplay(SCRIPT);
    expect(r.profile.style).toBe('intext');
    expect(r.scenes.map((s) => s.slug)).toEqual(HEADINGS);
    expect(r.scenes.map((s) => s.characters.map((c) => c.cue))).toEqual([
      ['VESNA', 'ALEXEI'],
      ['VESNA', 'ALEXEI'],
    ]);
  });

  it('says so: a warning naming the count, the density rejection kept, and a low confidence', async () => {
    const r = await parseScreenplay(SCRIPT);
    const sparse = r.warnings.filter((w) => w.code === 'sparse_intext_reading');
    expect(sparse).toHaveLength(1);
    expect(sparse[0]?.message).toMatch(/^Only 2 INT\.\/EXT\. headings over 8 measured pages/);
    expect(r.profile.gates.rejections).toContainEqual({ style: 'intext', by: 'density' });
    expect(r.profile.confidence).toBeLessThan(0.5);
    expect(codes(r)).not.toContain('no_header_style_detected');
  });

  it('is the mechanism that keeps them: disabled, the density gate leaves no style', async () => {
    const r = await withDisabled('gate:density-sparse-intext', () => parseScreenplay(SCRIPT));
    expect(r.profile.style).toBe('none');
    expect(codes(r)).toContain('no_header_style_detected');
    expect(codes(r)).not.toContain('sparse_intext_reading');
  });
});

describe('what the sparse reading must not reach', () => {
  it('an intext reading rejected for OVER-matching stays rejected', async () => {
    // Twenty headings, each with a speaker, over five measured pages: far
    // above the 2.5 a page the density gate allows. Rejected as too many, not
    // too few, so the sparse reading does not apply. Each page opens on a line
    // of action, so no heading sits where a running header would.
    const OPENING = ['Rain on the glass.', 'The stove is out.', 'A door bangs below.', 'Nobody answers.', 'The lamp flickers.'];
    const dense = [0, 1, 2, 3, 4].map((n) => [OPENING[n] ?? '', '', ...[0, 1, 2, 3].map((k) => [
      `INT. ROOM ${n * 4 + k} - NIGHT`,
      '',
      `${CUE}VESNA`,
      `${DIALOGUE}Line ${n * 4 + k} of the ledger.`,
      '',
    ].join('\n'))].join('\n')).join('\n\f');
    const r = await parseScreenplay(dense);
    expect(r.profile.candidateCounts.intext).toBe(20);
    expect(r.profile.gates.rejections).toContainEqual({ style: 'intext', by: 'density' });
    expect(r.profile.style).toBe('none');
    expect(codes(r)).not.toContain('sparse_intext_reading');
  });

  it('bare headings no reading claims keep the honest failure: two INT./EXT. among five that never recur', async () => {
    // x4 (7 scenes, every heading bare and printed once) with INT. and EXT.
    // typed onto two of them. The custom style finds nothing recurring to
    // vote with; the five unclaimed headings are why the sparse reading must
    // not take the document with two scenes of seven.
    const r = await parseScreenplay(await withIntExt('x4-bare-sluglines-unique', { 0: 'INT.', 4: 'EXT.' }));
    expect(r.profile.candidateCounts.intext).toBe(2);
    expect(r.profile.style).toBe('none');
    expect(r.profile.gates.rejections).toContainEqual({ style: 'intext', by: 'density' });
    expect(codes(r)).toContain('custom_style_no_recurrence');
    expect(codes(r)).toContain('no_header_style_detected');
    expect(codes(r)).not.toContain('sparse_intext_reading');
    expect(r.scenes).toHaveLength(1);
    expect(codes(r)).toContain('whole_document_one_scene');
  });

  it('a lower style that can read the document keeps it: the corpus mixed fixture is custom, all eight scenes', async () => {
    const r = await parseScreenplay(await readFile(path.join(CORPUS, 'text-custom-sparse-intext.txt'), 'utf8'));
    expect(r.profile.candidateCounts.intext).toBe(2);
    expect(r.profile.style).toBe('custom');
    expect(r.scenes).toHaveLength(8);
    expect(r.scenes.filter((s) => s.intExt === 'INT')).toHaveLength(2);
    expect(codes(r)).not.toContain('sparse_intext_reading');
    // Both INT. lines recur, so the custom style read them: nothing unread.
    expect(codes(r)).not.toContain('mixed_header_styles');
  });

  it('and the bare headings still block it when the relative gate rejects their reading', async () => {
    // With the timed-form carve-out disabled the relative gate compares custom
    // against the two sparse INT. lines again and rejects it (8 >= 2 x 3).
    // The six bare headings stand alone and no reading claims them, so the
    // sparse reading must NOT take the document with two scenes of eight.
    const r = await withDisabled('gate:relative-timed-custom', async () =>
      parseScreenplay(await readFile(path.join(CORPUS, 'text-custom-sparse-intext.txt'), 'utf8')));
    expect(r.profile.gates.rejections).toContainEqual({ style: 'custom', by: 'relative' });
    expect(r.profile.style).toBe('none');
    expect(codes(r)).not.toContain('sparse_intext_reading');
  });

  it('a custom reading of recurring action lines does not block it: the long-take excerpt is read', async () => {
    // The committed synthetic t4 (one scene over eight pages): the custom
    // style reads first lines of action that recur verbatim, the relative
    // gate rejects it for that, and no line of it stands alone shaped like a
    // heading. Nothing else could take the document, so the one INT. heading
    // stands, and says so.
    const r = await parseScreenplay(await readFile(path.join(SYNTHETIC, 't4-feature-excerpt-one-scene', 'script.txt'), 'utf8'));
    expect(r.profile.gates.rejections).toContainEqual({ style: 'custom', by: 'relative' });
    expect(r.profile.style).toBe('intext');
    expect(r.scenes).toHaveLength(1);
    expect(r.scenes[0]?.boundaryRuleId).toBe('slug.intext.v1');
    expect(codes(r)).toContain('sparse_intext_reading');
  });

  it('a custom-style script with EXT. typed on two once-visited places keeps its custom reading', async () => {
    // x3 (8 scenes, one bare heading recurring) with EXT. typed onto two
    // headings printed once. The first version of the sparse reading handed
    // this to intext with 2 scenes; main reads 3 in silence. The custom style
    // now reads the six bare headings; the two EXT. headings are printed once
    // and the custom style does not read them.
    const r = await parseScreenplay(await withIntExt('x3-bare-sluglines-recurring', { 1: 'EXT.', 4: 'EXT.' }));
    expect(r.profile.candidateCounts.intext).toBe(2);
    expect(r.profile.style).toBe('custom');
    expect(r.scenes).toHaveLength(6);
    expect(codes(r)).not.toContain('sparse_intext_reading');
    // Not read, but not in silence: both EXT. lines are counted and named by
    // line, and the warning points at the first of them.
    const mixed = r.warnings.filter((w) => w.code === 'mixed_header_styles');
    expect(mixed).toHaveLength(1);
    expect(mixed[0]?.message).toMatch(/^2 lines read like an INT\.\/EXT\. or SCENE n heading \(lines \d+, \d+\)/);
    const unread = r.lines.filter((l) => /^EXT\. /.test(l.text));
    expect(unread).toHaveLength(2);
    expect(mixed[0]?.lineIndex).toBe(unread[0]?.index ?? -1);
  });

  it('an INT./EXT. line before the first heading read is front matter, not a missed heading', async () => {
    // Content before the first heading belongs to no scene, so nothing there
    // is folded into a scene before it. The same line typed onto a heading
    // printed once (above) is counted.
    const x3 = await readFile(path.join(SYNTHETIC, 'x3-bare-sluglines-recurring', 'script.txt'), 'utf8');
    const r = await parseScreenplay(`LOCATIONS\n\nINT. HARBOUR OFFICE - NIGHT\n\n${x3}`);
    expect(r.profile.candidateCounts.intext).toBe(1);
    expect(r.profile.style).toBe('custom');
    expect(r.scenes).toHaveLength(8);
    expect(codes(r)).not.toContain('mixed_header_styles');
  });
});
