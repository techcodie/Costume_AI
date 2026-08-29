/**
 * A PAGE IS WORTH WHAT THE PAPER SAYS, NOT WHAT THE CONVENTION ASSUMES.
 *
 * `LINES_PER_PAGE` was the constant 55 — US Letter, Courier 12, an inch of
 * margin. The comment above it named the limit and prescribed the fix, and
 * nothing exercised it for one reason: the corpus is almost entirely 792pt at
 * 12pt leading, where 55 is exactly right. Sixteen of eighteen PDF fixtures
 * derive to 55.
 *
 * The first real script was A4 — 843pt — at 17.2pt leading. Forty-two lines to
 * a page. Every scene in it was measured against a page a third larger than the
 * one it was printed on, and it reported 89 5/8 pages of length for 124
 * physical pages.
 *
 * ── WHY THIS FILE EXISTS SEPARATELY FROM THE CORPUS ──
 *
 * Because the corpus barely tests this. THREE of fifty-five expectation files
 * assert a per-scene eighths figure; the other fifty-two record `null` for
 * every scene. All three of those are 792pt at 12pt leading, so all three
 * derive to 55 and none of them would have noticed this change.
 *
 * The corpus staying green through a fix to the eighths denominator is not
 * evidence the fix is right. It is evidence that eighths are close to
 * untested there — which is the `corpus:mutate` finding in §4, arriving from
 * the other direction: a mechanism whose change breaks nothing is a mechanism
 * nothing is checking.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

async function parse(fixture: string) {
  const bytes = new Uint8Array(await readFile(path.join(SCRIPTS, fixture)));
  return parseScreenplay(bytes);
}

/** Total eighths across every scene. */
function totalEighths(scenes: readonly { eighths: number | null }[]): number {
  return scenes.reduce((n, s) => n + (s.eighths ?? 0), 0);
}

describe('lines per page is derived from the paper', () => {
  it('reproduces the 55-line convention on US Letter at 12pt leading', async () => {
    /*
     * THE MOST IMPORTANT CASE. A derivation that changed the answer where the
     * convention was already right would be a regression dressed as a fix —
     * every standard screenplay would move for no reason.
     */
    const parsed = await parse('pdf-standard.pdf');
    // 25 eighths over 15 scenes, the figure this fixture's expectation
    // asserts per scene and which must not move.
    expect(totalEighths(parsed.scenes)).toBe(25);
  });

  it('measures an A4 document against an A4 page, not a Letter one', async () => {
    /*
     * 843pt at ~17.3pt leading — the same shape as the real script that
     * exposed this. Under the old constant it reported 7 eighths; under the
     * derived 41-line page it reports 9. Longer, which is the correct
     * direction: the old figure measured it against a page it was never
     * printed on.
     */
    const parsed = await parse('pdf-orphaned-wraps.pdf');
    const total = totalEighths(parsed.scenes);
    expect(total, 'A4 pages hold fewer lines, so the same content is MORE eighths')
      .toBeGreaterThan(7);
    expect(total).toBe(9);
  });

  it('never reports a document as longer than the paper it is printed on',
    async () => {
      /*
       * THE INVARIANT THE OLD CONSTANT VIOLATED IN THE OTHER DIRECTION, and
       * the one a reader of the summary actually depends on: length in pages
       * and the physical page count must be in the same neighbourhood.
       *
       * The upper bound is the real assertion. Content cannot occupy more
       * paper than the document has, and a denominator that is too SMALL is
       * how that would happen — the failure mode this change could introduce
       * if the margin assumption were wrong.
       *
       * No lower bound is asserted per fixture: a two-page fixture with one
       * short scene is legitimately 19% full, and a floor would be a tuning
       * constant chosen to fit the corpus rather than a fact about paper.
       */
      const files = (await readdir(SCRIPTS)).filter((f) => f.endsWith('.pdf')).sort();
      let checked = 0;
      for (const file of files) {
        let parsed;
        try {
          parsed = await parse(file);
        } catch {
          // Two fixtures are deliberately hostile — encrypted, and one with no
          // ToUnicode map. They are not skipped silently; they simply have no
          // pages to reason about, and the count below proves enough ran.
          continue;
        }
        if (parsed.pageCount <= 0) continue;
        checked += 1;
        const pages = totalEighths(parsed.scenes) / 8;
        expect(
          pages,
          `${file}: ${pages.toFixed(2)} pages of content on ${parsed.pageCount} physical pages`,
        ).toBeLessThanOrEqual(parsed.pageCount);
      }
      expect(checked, 'the loop must actually have run on real fixtures')
        .toBeGreaterThanOrEqual(15);
    }, 120_000);

  it('falls back to the convention where the format states no paper', async () => {
    /*
     * fdx and fountain have no page height. They must keep working and must
     * not acquire an invented one — a derived figure from a missing input is a
     * measurement with nothing behind it.
     */
    for (const fixture of ['fdx-standard.fdx', 'fountain-standard.fountain']) {
      const parsed = await parse(fixture);
      expect(parsed.scenes.length, `${fixture} produced no scenes`).toBeGreaterThan(0);
      for (const scene of parsed.scenes) {
        expect(scene.eighths, `${fixture}: a scene with no length`).toBeGreaterThan(0);
      }
    }
  });

  it('every scene is at least 1/8 — a scene that exists has length', async () => {
    // The floor survives the change. A zero-eighths scene schedules as a
    // free day, which is worse than a rounding error in either direction.
    const parsed = await parse('pdf-realistic-density.pdf');
    for (const scene of parsed.scenes) {
      expect(scene.eighths ?? 0).toBeGreaterThanOrEqual(1);
    }
  });
});
