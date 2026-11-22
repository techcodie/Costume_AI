/**
 * `storage.put()` — SENDS THE BYTES IT WAS GIVEN, AND NOTHING AROUND THEM.
 *
 * Found by Update 5, Prompt 11's invoice test, which failed one run in three
 * with a stored PDF that began `<<\n/S` instead of `%PDF-`. `put` sent
 * `bytes.slice().buffer`, meaning to copy — and for a Uint8Array `slice`
 * copies. A Node Buffer is a Uint8Array whose `slice` is a VIEW, and a Buffer
 * under 4 KB is carved out of Node's shared 8 KB pool, so `.buffer` was the
 * whole pool: the upload carried whatever else sat in it, and the object's
 * first bytes were somebody else's. Whether it showed depended on where in
 * the pool the Buffer landed, which is why it was intermittent.
 *
 * Callers had worked around it one by one (`new Uint8Array(result.bytes)`);
 * the fix is in `put`, so no caller has to know.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { createS3Storage, ensureBucket } from '../src/storage.js';
import { TEST_STORAGE } from './s3-url.js';

const storage = createS3Storage(TEST_STORAGE);

beforeAll(async () => {
  await ensureBucket(TEST_STORAGE);
}, 30_000);

describe('storage.put()', () => {
  it('stores a small pooled Buffer exactly, not the pool around it', async () => {
    // Fill the pool first, so the Buffer under test does not start at offset 0.
    const before = Buffer.from('a neighbour in the same pool');
    const bytes = Buffer.from('%PDF-1.3 a small document');
    expect(bytes.byteOffset, 'the test needs a Buffer from inside the shared pool').toBeGreaterThan(0);
    expect(bytes.buffer.byteLength).toBeGreaterThan(bytes.length);
    const key = `storage-put-test/${crypto.randomUUID()}`;
    await storage.put(key, bytes, 'application/pdf');
    const back = Buffer.from(await storage.get(key));
    expect(back.toString('latin1')).toBe(bytes.toString('latin1'));
    expect(back.length).toBe(bytes.length);
    void before;
  });

  it('stores a view into a larger Uint8Array as the view, too', async () => {
    const whole = new Uint8Array([9, 9, 9, 1, 2, 3, 9, 9]);
    const view = whole.subarray(3, 6);
    const key = `storage-put-test/${crypto.randomUUID()}`;
    await storage.put(key, view, 'application/octet-stream');
    expect([...(await storage.get(key))]).toEqual([1, 2, 3]);
  });
});
