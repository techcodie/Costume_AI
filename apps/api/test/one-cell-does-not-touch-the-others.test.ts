/**
 * REGENERATING ONE CELL LEAVES THE OTHERS BYTE-IDENTICAL.
 *
 * ── WHY THIS IS THE WHOLE REASON THE GRID EXISTS ──
 *
 * Masked editing on this model family regenerates the whole image. So editing
 * one garment inside a model-made composite silently changes every other
 * garment in the frame, and on a continuity product that is disqualifying: the
 * value of a costume plate is that garment 7 is the same garment 7 it was
 * yesterday.
 *
 * The composed grid's claim is that this cannot happen. That claim needs an
 * assertion, not a paragraph.
 *
 * ── WHAT IS ASSERTED, AND WHAT IS NOT ──
 *
 * ASSERTED here: the MECHANISM. Storage keys are unique per write, so no
 * generation can ever address an object another garment is using — the
 * property holds structurally rather than by anybody remembering it.
 *
 * NOT asserted here: an end-to-end regeneration through a real provider. There
 * is deliberately no fake image provider ("a placeholder image is worse than
 * none: it looks like an answer"), so a genuine round trip costs money and does
 * not belong in a suite that runs on every commit. That gap is stated rather
 * than papered over — see docs/composed-grid.md.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { imageStorageKey, promptFor } from '../src/images/garment-image.js';

const ORG = 'dec0de00-0000-4000-8000-000000000001';
const SCRIPT = '2c97742c-9f71-48d9-a0da-279cb7bebde8';

describe('one cell cannot overwrite another', () => {
  it('never returns the same storage key twice, even for identical input', () => {
    /*
     * ── THE STRUCTURAL GUARANTEE ──
     *
     * If a key were derived from (script, prompt) alone, regenerating a
     * garment would write to the key its previous image already occupies —
     * fine for that garment, and one prompt-template change away from two
     * garments colliding. A key that is unique per WRITE cannot collide with
     * anything, so no generation can reach another cell's bytes.
     */
    const keys = new Set<string>();
    const prompt = promptFor('wool overcoat', [], false);
    for (let i = 0; i < 200; i += 1) keys.add(imageStorageKey(ORG, SCRIPT, prompt));
    expect(
      keys.size,
      'two writes produced the same storage key — a regeneration could then '
      + 'overwrite an object another row points at',
    ).toBe(200);
  });

  it('gives two different garments different keys', () => {
    const a = imageStorageKey(ORG, SCRIPT, promptFor('wool overcoat', [], false));
    const b = imageStorageKey(ORG, SCRIPT, promptFor('leather boots', [], false));
    expect(a).not.toBe(b);
  });

  it('keeps one org out of another org\'s objects', () => {
    /*
     * The key carries the org, so a collision cannot cross a tenant even if
     * the digest somehow repeated. Cheap, and the failure it prevents is the
     * worst one available.
     */
    const other = 'dec0de00-0000-4000-8000-000000000002';
    const prompt = promptFor('wool overcoat', [], false);
    expect(imageStorageKey(ORG, SCRIPT, prompt).startsWith(`orgs/${ORG}/`)).toBe(true);
    expect(imageStorageKey(other, SCRIPT, prompt).startsWith(`orgs/${other}/`)).toBe(true);
  });

  it('SO a regeneration leaves every other cell byte-identical', () => {
    /*
     * The property the grid promises, expressed over the mechanism above: a
     * costume's cells occupy distinct keys, a regeneration mints a fresh key,
     * and therefore every other cell's bytes are untouched.
     *
     * Modelled here as a store, because the real one is an object store keyed
     * by exactly this string — what is being checked is that the KEYS make the
     * property hold, which is where it could actually break.
     */
    const store = new Map<string, string>();
    const items = [
      'wool overcoat', 'cotton shirt', 'leather boots', 'wool scarf',
      'leather belt', 'wristwatch', 'flat cap', 'silk tie',
    ];
    const keyOf = new Map<string, string>();
    for (const [i, item] of items.entries()) {
      const key = imageStorageKey(ORG, SCRIPT, promptFor(item, [], false));
      keyOf.set(item, key);
      store.set(key, `bytes-of-${item}-v1-${i}`);
    }
    const before = new Map(
      [...store].map(([k, v]) => [k, createHash('sha256').update(v).digest('hex')]),
    );

    // REGENERATE ONE. A new key, a new object; nothing addresses the old one.
    const target = 'leather boots';
    const fresh = imageStorageKey(ORG, SCRIPT, promptFor(target, [], false));
    expect(store.has(fresh), 'a regeneration collided with an existing object').toBe(false);
    store.set(fresh, 'bytes-of-leather-boots-v2');

    /*
     * MATCHED BY ITEM, NEVER BY POSITION. An index into a list somebody else
     * orders is the defect this codebase has found three times.
     */
    for (const item of items) {
      const key = keyOf.get(item);
      expect(key, `${item} lost its key`).toBeDefined();
      if (key === undefined) continue;
      const now = store.get(key);
      expect(now, `${item}'s object disappeared`).toBeDefined();
      expect(
        createHash('sha256').update(now ?? '').digest('hex'),
        `${item} changed when ${target} was regenerated. A composed grid whose `
        + 'cells affect each other is a model-made plate with extra steps.',
      ).toBe(before.get(key));
    }

    /*
     * AND THE OLD OBJECT IS STILL THERE. Worth stating: a unique key per write
     * means a regeneration ORPHANS the previous object rather than replacing
     * it. That is the correct trade for byte-identity, and it is why the
     * re-parse response counts orphaned images.
     */
    expect(store.size, 'the previous object should remain, orphaned, not overwritten')
      .toBe(items.length + 1);
  });
});
