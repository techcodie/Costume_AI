/**
 * `storage.head()` — SIGNED FOR THE METHOD IT ACTUALLY SENDS.
 *
 * Found while building moodboards, the first caller `head()` ever had: it
 * signed a presigned URL for GET and then issued an actual HEAD request.
 * SigV4 includes the HTTP method in what it signs, so MinIO answered 403
 * SignatureDoesNotMatch — and `head()`'s own `if (!response.ok) return null`
 * turned that into exactly the same answer as "the object does not exist".
 * Reproduced directly against a real MinIO before the fix: PUT succeeded,
 * HEAD on the same key came back 403, not 200.
 *
 * This is a REGRESSION TEST, not a demonstration — it is written to fail
 * against the code this repo had before this change, and it asserts the
 * SIZE, not merely that a response came back not-null, because a mock or a
 * lenient server could return 200 with no content-length and still hide the
 * method mismatch.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createS3Storage } from '../src/storage.js';
import { TEST_STORAGE } from './s3-url.js';
import { ensureBucket } from '../src/storage.js';

const storage = createS3Storage(TEST_STORAGE);

beforeAll(async () => {
  await ensureBucket(TEST_STORAGE);
}, 30_000);

describe('storage.head()', () => {
  it('reports the REAL size of an object that was actually PUT', async () => {
    const key = `storage-head-test/${crypto.randomUUID()}`;
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);
    await storage.put(key, bytes, 'application/octet-stream');

    const head = await storage.head(key);
    // Under the bug this was `null` — a 403 read as "missing" — not a wrong
    // number. Asserting the exact byte count rules out a test that would
    // also pass against a stub returning some other fixed size.
    expect(head).not.toBeNull();
    expect(head?.size).toBe(bytes.length);
  });

  it('returns null for a key nothing ever wrote', async () => {
    const head = await storage.head(`storage-head-test/never-written-${crypto.randomUUID()}`);
    expect(head).toBeNull();
  });

  it('distinguishes two different sizes, proving the number is read per-object', async () => {
    const small = `storage-head-test/${crypto.randomUUID()}`;
    const large = `storage-head-test/${crypto.randomUUID()}`;
    await storage.put(small, new Uint8Array(3), 'application/octet-stream');
    await storage.put(large, new Uint8Array(300), 'application/octet-stream');

    expect((await storage.head(small))?.size).toBe(3);
    expect((await storage.head(large))?.size).toBe(300);
  });
});
