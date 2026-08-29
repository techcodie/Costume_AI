/**
 * NOBODY READS THE RAW ENTRY BY ACCIDENT.
 *
 * ── THE DEFECT THIS GUARDS ──
 *
 * `costume_looks.items[].item` is the designer's phrasing, and 12.7% of those
 * entries are not one garment. Eight call sites read it directly and treated
 * it as one — including the image prompt, which ordered:
 *
 *     "A single purse or clutch, photographed alone as a product shot…"
 *
 * One image, two bags, while the grid cell beside it counted one garment
 * called `purse`. The cell and the picture disagreed about what was ordered,
 * on the only path that spends money.
 *
 * ── WHY A SOURCE SCAN AND NOT ONLY TYPES ──
 *
 * `Garment` has no `item` field, so most misuse is already a compile error —
 * that is the real guard and it is stronger than this. What types cannot catch
 * is a NEW query that re-declares the raw shape inline and reads `.item` off
 * it, which is exactly how the eight sites came to exist: each one was locally
 * reasonable.
 *
 * So this reads the source and fails on a raw `select items from
 * costume_looks` that does not go through `garmentsOf`. It is a coarse check
 * on purpose — a false positive here costs a comment, and a false negative
 * costs a garment nobody notices.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { findGarment, garmentsOf, promptSubject } from '../src/images/garments.js';

const SRC = path.join(import.meta.dirname, '..', 'src');

/** The one module allowed to see the stored shape. */
const LOADER = path.join('images', 'garments.ts');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

describe('garments are read as units, never as the raw entry', () => {
  it('every read of costume_looks.items goes through the loader', () => {
    const offenders: string[] = [];
    let reads = 0;

    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(LOADER)) continue;
      const source = readFileSync(file, 'utf8');
      const lines = source.split('\n');
      for (const [i, line] of lines.entries()) {
        if (!/select\s+items\s+from\s+costume_looks/i.test(line)) continue;
        reads += 1;
        /*
         * The loader must appear within a few lines of the query. Deliberately
         * a window rather than a whole-file check: a file may legitimately
         * hold one raw query and one derived one, and a file-level check would
         * let the second hide behind the first.
         */
        /*
         * A 12-line window flagged the generate route, where the loader sits
         * 17 lines below the query with a guard clause between them. Widened
         * to 24 rather than moving the call: the check is a backstop and the
         * TYPE is the real guard, so a slightly loose window that stays quiet
         * on correct code is better than one that trains people to ignore it.
         */
        const window = lines.slice(Math.max(0, i - 24), i + 24).join('\n');
        if (!window.includes('garmentsOf')) {
          offenders.push(`${path.relative(SRC, file)}:${i + 1}`);
        }
      }
    }

    // NON-VACUITY. If the query text ever changes shape this scan finds
    // nothing and passes while guarding nothing at all.
    expect(reads, 'no reads of costume_looks.items found — this scan is asleep')
      .toBeGreaterThan(0);
    expect(
      offenders,
      'these read costume_looks.items without garmentsOf. The raw entry is the '
      + 'designer\'s phrasing, not a garment: 12.7% of entries are not one '
      + 'thing, and prompting with one ordered "a single purse or clutch".',
    ).toEqual([]);
  });

  it('the loader’s shape has no `item`, so misuse is a compile error', () => {
    const [g] = garmentsOf([{ item: 'purse or clutch' }]);
    expect(g).toBeDefined();
    if (g === undefined) return;
    // The raw string survives under a name that says what it is.
    expect(g.label).toBe('purse or clutch');
    expect(g.unit).toBe('purse');
    expect(Object.keys(g)).not.toContain('item');
  });

  it('a prompt is ordered by the UNIT, not the label', () => {
    const [g] = garmentsOf([{ item: 'purse or clutch' }]);
    expect(g).toBeDefined();
    if (g === undefined) return;
    expect(promptSubject(g), 'the provider must be asked for one thing').toBe('purse');
  });

  it('an entry with no drawable unit exposes that rather than a string', () => {
    /*
     * A hedge and a non-garment have no unit. `unit` is null so a caller must
     * decide what to do; returning the label would let a question reach a
     * provider as an order.
     */
    for (const label of ['furnace manual or tools?', 'bedroom blankets']) {
      const [g] = garmentsOf([{ item: label }]);
      expect(g?.unit, `"${label}" must not present a drawable unit`).toBeNull();
      expect(g?.units).toEqual([]);
    }
  });

  it('matches a garment by its label OR by a unit derived from it', () => {
    /*
     * The grid asks about `purse`, which is what its cell shows. An older
     * client asks about `purse or clutch`. Both must find the same garment, or
     * one of them 400s on a garment that is on screen.
     */
    const garments = garmentsOf([{ item: 'purse or clutch' }, { item: 'wool overcoat' }]);
    expect(findGarment(garments, 'purse')?.label).toBe('purse or clutch');
    expect(findGarment(garments, 'purse or clutch')?.label).toBe('purse or clutch');
    expect(findGarment(garments, 'clutch'), 'a second alternative is not a unit').toBeNull();
    expect(findGarment(garments, 'nothing here')).toBeNull();
  });
});
