/**
 * NO SIGNIFICANT PEAK MAY BE SILENTLY DISCARDED.
 *
 * This is the general form of two expensive bugs, both found by users on real
 * material and both visible in the histogram at parse time:
 *
 *   - pdf-orphaned-wraps: a column of 320 line-final fragments left of the body
 *     margin TOOK the action role, and 84 headings then failed candidacy.
 *   - pdf-left-margin-numbered: a column of 105 all-caps headings left of the
 *     action margin took NO role at all, so 104 headings were never counted as
 *     candidates and an 85-page feature returned one scene.
 *
 * Same shape, opposite direction. Both times the parser measured the document
 * correctly and threw the measurement away.
 *
 * The invariant converts the class from "found on real material" to "fails at
 * parse time": every peak above the significance threshold ends up with a role,
 * or with a written reason it has none.
 */
import { describe, expect, it } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseScreenplay } from '../src/index.js';
import { assertEveryPeakAccountedFor } from '../src/layout/margins.js';
import type { MarginProfile } from '../src/types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

describe('every significant peak is assigned or explained', () => {
  it('holds across the whole corpus', async () => {
    // Not a sample. A rule about role assignment has to hold on every document
    // that has margins at all, or it is a rule about the documents we chose.
    const files = (await readdir(SCRIPTS)).filter((f) => !f.startsWith('.')).sort();
    let checked = 0;
    for (const file of files) {
      let profile: MarginProfile | null = null;
      try {
        const result = await parseScreenplay(
          new Uint8Array(await readFile(path.join(SCRIPTS, file))),
          file === 'pdf-encrypted.pdf' ? { password: 'barents1962' } : {},
        );
        profile = result.profile.margins;
      } catch {
        // Fixtures that are SUPPOSED to fail (scanned, empty, encrypted without
        // a password) have no margins to check. Skipping them here is not a
        // dependency standing down — there is genuinely nothing to assert.
        continue;
      }
      if (profile === null) continue;
      checked += 1;
      for (const bucket of profile.buckets) {
        if (bucket.label !== 'mixed') continue;
        if (bucket.share < 0.02) continue;
        expect(
          bucket.reason,
          `${file}: ${bucket.count} lines at ${bucket.x.toFixed(1)}pt ` +
            `(${(bucket.share * 100).toFixed(0)}%) were discarded with no reason`,
        ).not.toBeNull();
      }
    }
    // A silently-empty loop would make this pass hardest at the moment it
    // stopped testing anything.
    expect(checked, 'no fixture produced a margin profile').toBeGreaterThan(15);
  }, 120_000);

  it('THROWS when a significant peak has no reason — the guard can fail', () => {
    // A guard nobody has seen go red is a guard whose shape nobody knows.
    const broken: MarginProfile = {
      pageWidth: 612,
      buckets: [
        { x: 108, count: 400, label: 'action', share: 0.6, reason: null },
        { x: 54, count: 105, label: 'mixed', share: 0.16, reason: null },
      ],
      heading: null, action: 108, character: null, dialogue: null,
      parenthetical: null, transition: null, transitionRight: null,
      confidence: 0.9, isDualDialoguePresent: false,
    };
    expect(() => assertEveryPeakAccountedFor(broken)).toThrow(/discarded a significant peak/);
    expect(() => assertEveryPeakAccountedFor(broken)).toThrow(/105 lines at 54.0pt/);
  });

  it('allows an INSIGNIFICANT peak to pass without a reason', () => {
    // The threshold is the point: page furniture and stray artefacts are below
    // it, and demanding prose for every one of them would make the invariant
    // noise that gets suppressed.
    const fine: MarginProfile = {
      pageWidth: 612,
      buckets: [
        { x: 108, count: 400, label: 'action', share: 0.98, reason: null },
        { x: 54, count: 4, label: 'mixed', share: 0.01, reason: null },
      ],
      heading: null, action: 108, character: null, dialogue: null,
      parenthetical: null, transition: null, transitionRight: null,
      confidence: 0.9, isDualDialoguePresent: false,
    };
    expect(() => assertEveryPeakAccountedFor(fine)).not.toThrow();
  });

  it('the heading column is assigned, not discarded', async () => {
    // The fixture built for this layout. Its heading column must have a ROLE —
    // "mixed with a reason" would satisfy the invariant and still be the bug.
    const result = await parseScreenplay(
      new Uint8Array(await readFile(path.join(SCRIPTS, 'pdf-left-margin-numbered.pdf'))),
    );
    const margins = result.profile.margins;
    expect(margins).not.toBeNull();
    expect(margins?.heading).toBeCloseTo(54, 0);
    const headingBucket = margins?.buckets.find((b) => Math.abs(b.x - 54) < 5);
    expect(headingBucket?.label).toBe('heading');
    expect(result.scenes).toHaveLength(7);
  }, 60_000);
});

describe('when style selection fails, the warning names the CAUSE', () => {
  /**
   * The message that cost a working day said "205 lines shaped like bare
   * location headers, none of which recurs" — the documented custom-style
   * limitation — on a document whose real problem was 104 headings sitting in
   * a column the margin analysis had detected and given no role.
   *
   * It described the LAST THING ATTEMPTED rather than the cause, and both
   * readers went to the custom-style code and found nothing wrong, because
   * nothing was.
   */
  it('names a large unassigned column ahead of the custom-style explanation', async () => {
    const { profileDocument } = await import('../src/profile.js');
    const warnings: { code: string; message: string }[] = [];

    // A margin profile with a significant column that took no role — the exact
    // state the histogram was in on the real document.
    const margins: MarginProfile = {
      pageWidth: 612,
      buckets: [
        { x: 108, count: 847, label: 'action', share: 0.27, reason: null },
        { x: 180, count: 1470, label: 'dialogue', share: 0.46, reason: null },
        {
          x: 54, count: 105, label: 'mixed', share: 0.03,
          reason: 'left of the action margin at 108.0pt and not heading-shaped',
        },
      ],
      heading: null, action: 108, character: 252, dialogue: 180,
      parenthetical: null, transition: null, transitionRight: null,
      confidence: 0.99, isDualDialoguePresent: false,
    };

    profileDocument([], margins, 85, (w) => warnings.push(w));

    const unassigned = warnings.find((w) => w.code === 'unassigned_margin_column');
    expect(unassigned, 'no warning named the unassigned column').toBeDefined();
    // The sentence that ends the investigation in one read.
    expect(unassigned?.message).toContain('105 lines at 54pt');
    expect(unassigned?.message).toContain('not assigned a role');
    // And it says whose fault it probably is, which the old message did not.
    expect(unassigned?.message).toMatch(/fault in our column analysis/i);

    // The custom-style explanation must NOT be the headline when a column is
    // unassigned — that is precisely the misdirection being fixed.
    expect(warnings.some((w) => w.code === 'custom_style_no_recurrence')).toBe(false);
  });

  it('says WHY selection failed, with candidate counts and the gates', async () => {
    const { profileDocument } = await import('../src/profile.js');
    const warnings: { code: string; message: string }[] = [];
    profileDocument([], null, 85, (w) => warnings.push(w));
    const failed = warnings.find((w) => w.code === 'no_header_style_detected');
    expect(failed?.message).toContain('Candidates found:');
    expect(failed?.message).toContain('Gates run:');
  });
});
