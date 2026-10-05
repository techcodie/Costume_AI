/**
 * ══ ONE PLACEMENT OR MANY, ALWAYS STORED AS MANY ══
 *
 * `normalizeEmbroidery` is the only thing that decides what shape a design is
 * stored in, and it is pure, so it is tested as a function rather than through
 * a route. Nothing here needs a database.
 *
 * ── WHY THIS FILE EXISTS AT ALL ──
 *
 * The placements change passed the whole api suite on its first run without a
 * single test touching it. That is not reassurance; it means the behaviour had
 * no coverage. The legacy-shape test in `characters.test.ts` sends
 * `placement` and asserts things about `embroidery` being non-null, so it
 * happened to exercise the conversion while asserting nothing about it.
 *
 * ── AND WHY IT LEANS ON THE IDS ──
 *
 * A placement's id is the one field with no visible consequence: a wrong
 * preset shows up as a motif in the wrong place, and a wrong id shows up as a
 * React row that unmounts mid-edit, or as a figure attributed to the wrong
 * position after a reorder. CLAUDE.md records both, and both were found late.
 */
import { describe, expect, it } from 'vitest';

import { normalizeEmbroidery } from '../src/routes/costumes.js';

const SCOPE = {
  orgId: '00000000-0000-4000-8000-000000000001',
  projectId: '00000000-0000-4000-8000-000000000002',
};

/** The minimum a design needs for the normaliser to return one. */
const BASE = { style: 'satin', density: 'medium' };

function norm(embroidery: Record<string, unknown>) {
  const out = normalizeEmbroidery({ ...BASE, ...embroidery }, SCOPE);
  if (out === null) throw new Error('the normaliser refused a design it should have kept');
  return out;
}

describe('a design is stored with a list of placements', () => {
  it('converts the legacy single placement into a one-element list', () => {
    const design = norm({
      placement: { preset: 'back', x: 0.5, y: 0.36, scale: 0.44, rotation: 12 },
    });

    expect(design.placements).toHaveLength(1);
    expect(design.placements[0]?.preset).toBe('back');
    expect(design.placements[0]?.rotation).toBe(12);
    expect(design.placements[0]?.scale).toBeCloseTo(0.44);
  });

  it('never writes the legacy key back, whatever came in', () => {
    /*
     * TWO SPELLINGS OF ONE FACT AGREE UNTIL SOMEBODY EDITS ONE. If `placement`
     * survived alongside `placements`, a client reading the old key would keep
     * working and start being wrong the first time a second placement was
     * added — the exact shape of every positional defect in CLAUDE.md.
     */
    const fromLegacy = norm({ placement: { preset: 'sleeve' } });
    const fromList = norm({ placements: [{ id: 'a', preset: 'sleeve' }] });

    expect(Object.keys(fromLegacy)).not.toContain('placement');
    expect(Object.keys(fromList)).not.toContain('placement');
  });

  it('keeps the list when both shapes are sent, rather than the legacy key', () => {
    /* A client mid-upgrade can send both. The list is the newer statement of
       intent and the legacy key is what its own compatibility layer emitted. */
    const design = norm({
      placements: [{ id: 'keep-me', preset: 'back' }, { id: 'and-me', preset: 'sleeve' }],
      placement: { preset: 'left-chest' },
    });

    expect(design.placements.map((p) => p.preset)).toEqual(['back', 'sleeve']);
  });

  it('keeps an id that was sent, so a placement survives a save unchanged', () => {
    const design = norm({ placements: [{ id: 'chest-motif', preset: 'centre-chest' }] });
    expect(design.placements[0]?.id).toBe('chest-motif');
  });

  it('mints an id when none was sent, and never two the same', () => {
    const design = norm({
      placements: [{ preset: 'left-chest' }, { preset: 'back' }, { preset: 'sleeve' }],
    });

    expect(design.placements).toHaveLength(3);
    const ids = design.placements.map((p) => p.id);
    expect(new Set(ids).size, 'two placements were given the same identity').toBe(3);
    for (const id of ids) expect(id).not.toBe('');
  });

  it('does not derive a minted id from the array position', () => {
    /*
     * THE IMPOSSIBLE ROW FOR THIS RULE. A position-derived id is the mistake
     * that looks correct — it is unique within one request, so the test above
     * passes against it. What it cannot be is STABLE: reorder the list and
     * every placement's identity moves to a different placement, silently.
     *
     * So the assertion is that the same input, sent twice, does not produce
     * the same ids. An index-derived scheme produces identical ids for both,
     * and a minted one cannot.
     */
    const input = { placements: [{ preset: 'left-chest' }, { preset: 'back' }] };
    const first = norm(input).placements.map((p) => p.id);
    const second = norm(input).placements.map((p) => p.id);

    expect(first).toHaveLength(2);
    expect(first, 'the ids are a function of the position, not an identity').not.toEqual(second);
    for (const id of first) {
      expect(id, 'the id is a bare index').not.toMatch(/^[0-9]+$/);
    }
  });

  it('rejects an id that is not id-shaped and mints one instead', () => {
    /* A stored id reaches a React key and a data attribute. Accepting
       arbitrary text would put whatever arrived into both. */
    const design = norm({ placements: [{ id: 'has spaces and <brackets>', preset: 'back' }] });
    expect(design.placements[0]?.id).not.toBe('has spaces and <brackets>');
    expect(design.placements[0]?.id).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('stores one default placement rather than an empty list', () => {
    /*
     * "WORKED NOWHERE" IS NOT A STATE THE STUDIO CAN PRODUCE, and an empty
     * list would render as a design that silently appears on no part of the
     * garment — true of nothing, and indistinguishable from a design whose
     * placement was dropped. CLAUDE.md: a value that cannot be kept is a
     * recorded state, never a skip.
     */
    expect(norm({ placements: [] }).placements).toHaveLength(1);
    expect(norm({}).placements).toHaveLength(1);
    expect(norm({ placements: 'not an array' }).placements).toHaveLength(1);
    expect(norm({ placement: 'not an object' }).placements).toHaveLength(1);
  });

  it('caps the list, and keeps the ones nearest the front', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `p${String(i)}`, preset: 'back' }));
    const design = norm({ placements: many });

    expect(design.placements.length).toBeLessThanOrEqual(12);
    expect(design.placements.length).toBeGreaterThan(1);
    expect(design.placements[0]?.id, 'the cap dropped from the wrong end').toBe('p0');
  });

  it('clamps every coordinate on every placement, not just the first', () => {
    /*
     * THE FIRST-ELEMENT TRAP. A conversion written as "normalise the head,
     * copy the tail" passes any test that only reads `placements[0]`, and this
     * is the assertion that cannot be satisfied by one.
     */
    const design = norm({
      placements: [
        { id: 'a', preset: 'custom', x: 0.4, y: 0.4, scale: 0.3, rotation: 0 },
        { id: 'b', preset: 'custom', x: 99, y: -99, scale: 50, rotation: 9999 },
        { id: 'c', preset: 'custom', x: Number.NaN, y: Number.POSITIVE_INFINITY, scale: 0, rotation: -9999 },
      ],
    });

    expect(design.placements).toHaveLength(3);
    for (const place of design.placements) {
      expect(place.x, `${place.id} x`).toBeGreaterThanOrEqual(0);
      expect(place.x, `${place.id} x`).toBeLessThanOrEqual(1);
      expect(place.y, `${place.id} y`).toBeGreaterThanOrEqual(0);
      expect(place.y, `${place.id} y`).toBeLessThanOrEqual(1);
      expect(place.scale, `${place.id} scale`).toBeGreaterThan(0);
      expect(place.scale, `${place.id} scale`).toBeLessThanOrEqual(1);
      expect(place.rotation, `${place.id} rotation`).toBeGreaterThanOrEqual(-180);
      expect(place.rotation, `${place.id} rotation`).toBeLessThanOrEqual(180);
    }
    /* And the one that was already valid was not quietly rewritten. */
    expect(design.placements[0]?.x).toBeCloseTo(0.4);
    expect(design.placements[0]?.scale).toBeCloseTo(0.3);
  });

  it('falls back to a known preset rather than storing an unknown one', () => {
    const design = norm({ placements: [{ id: 'a', preset: 'nape-of-the-neck' }] });
    expect(design.placements[0]?.preset).toBe('left-chest');
  });
});
