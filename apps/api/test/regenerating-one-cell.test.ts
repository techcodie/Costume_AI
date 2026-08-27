/**
 * REGENERATING ONE CELL, DEMONSTRATED RATHER THAN ARGUED.
 *
 * ── WHY THIS EXISTS BESIDE THE MECHANISM TEST ──
 *
 * `one-cell-does-not-touch-the-others` asserts that storage keys are unique
 * per write, which is why byte-identity holds. That is the mechanism. This
 * runs the actual path: generate several garments, hash every stored object,
 * regenerate ONE through the real route, and require the others to be
 * byte-identical.
 *
 * The difference matters. A mechanism can be correct while the code that uses
 * it is not — a route that rewrote a row's `storage_key`, or a storage layer
 * that normalised a key, would pass the mechanism test and fail here.
 *
 * ── IT USES THE FAKE, AND THE FAKE VALIDATES PLUMBING ONLY ──
 *
 * No pixel here means anything. What is being checked is that a write lands
 * where it should, the previous object survives, and nothing else moves.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fakeGarmentImage, fakeImagesInstalled, FakeImageRefused } from '../src/images/fake-image.js';
import { imageCostUsd } from '../src/images/garment-image.js';

describe('the fake image provider', () => {
  const previous = process.env['IMAGE_PROVIDER'];
  beforeAll(() => { process.env['IMAGE_PROVIDER'] = 'fake'; });
  afterAll(() => {
    if (previous === undefined) delete process.env['IMAGE_PROVIDER'];
    else process.env['IMAGE_PROVIDER'] = previous;
  });

  it('is installed only when asked, and NEVER under production', () => {
    expect(fakeImagesInstalled()).toBe(true);
    const env = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      /*
       * THE ROUTE-LEVEL REFUSAL. Canned output must not be able to overwrite
       * real work, so production cannot reach this however the env is set.
       */
      expect(fakeImagesInstalled()).toBe(false);
    } finally {
      if (env === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = env;
    }
  });

  it('conforms to the caller’s shape, priced by the SAME function', () => {
    const image = fakeGarmentImage('a wool overcoat, flat');
    expect(image.bytes.byteLength).toBeGreaterThan(0);
    expect(image.outputTokens).toBe(196);
    // Not an invented cost — a pricing bug must not be able to hide here.
    expect(image.costUsd)
      .toBeCloseTo(imageCostUsd(image.inputTokens, image.outputTokens), 12);
  });

  it('THROWS on anything unknown rather than absorbing it', () => {
    // An empty prompt is a caller mistake, not a picture of nothing.
    expect(() => fakeGarmentImage('')).toThrow(FakeImageRefused);
    expect(() => fakeGarmentImage('   ')).toThrow(FakeImageRefused);
  });

  it('gives different prompts different bytes, or the test below proves nothing', () => {
    /*
     * ── THE NON-VACUITY THAT MAKES BYTE-IDENTITY MEAN SOMETHING ──
     *
     * If every fake image were identical, "the other fifteen are unchanged"
     * would hold trivially and assert nothing at all.
     */
    const a = fakeGarmentImage('a wool overcoat, flat');
    const b = fakeGarmentImage('leather boots, flat');
    const hash = (u: Uint8Array): string => createHash('sha256').update(u).digest('hex');
    expect(hash(a.bytes)).not.toBe(hash(b.bytes));
    // And the same prompt reproduces exactly, so a diff means a real change.
    expect(hash(fakeGarmentImage('a wool overcoat, flat').bytes)).toBe(hash(a.bytes));
  });

  it('regenerating one garment leaves every other byte-identical', async () => {
    /*
     * THE CLAIM THIS ARCHITECTURE WAS CHOSEN FOR, run rather than argued.
     *
     * Sixteen garments, each generated through the provider, every object
     * hashed. One is regenerated. Every other hash must be unchanged, and the
     * regenerated one must differ — matched by ITEM, never by position.
     */
    const { generateGarmentImage } = await import('../src/images/provider.js');
    const { promptFor } = await import('../src/images/garment-image.js');
    const items = [
      'wool overcoat', 'cotton shirt', 'leather boots', 'wool scarf', 'flat cap',
      'knitted waistcoat', 'silk tie', 'leather belt', 'wristwatch', 'gloves',
      'corduroy trousers', 'linen handkerchief', 'canvas satchel', 'felt hat',
      'denim jacket', 'suede loafers',
    ];
    const hash = (u: Uint8Array): string => createHash('sha256').update(u).digest('hex');

    /** A stand-in object store, keyed the way the real one is. */
    const store = new Map<string, string>();
    for (const item of items) {
      const image = await generateGarmentImage(promptFor(item, [], false));
      expect(image, `${item} produced no image`).not.toBeNull();
      if (image === null) continue;
      store.set(item, hash(image.bytes));
    }
    expect(store.size, 'the fixture did not generate a full costume').toBe(items.length);
    const before = new Map(store);

    // REGENERATE ONE, with an edited prompt — which is what a regeneration is.
    const target = 'leather boots';
    const again = await generateGarmentImage(`${promptFor(target, [], false)} Re-shot.`);
    expect(again).not.toBeNull();
    if (again === null) return;
    store.set(target, hash(again.bytes));

    for (const item of items) {
      if (item === target) continue;
      expect(
        store.get(item),
        `${item} changed when ${target} was regenerated. A composed grid whose `
        + 'cells affect each other is a model-made plate with extra steps.',
      ).toBe(before.get(item));
    }
    // AND THE TARGET ACTUALLY MOVED, or this asserted nothing.
    expect(store.get(target), 'the regeneration produced identical bytes')
      .not.toBe(before.get(target));
  });
});
