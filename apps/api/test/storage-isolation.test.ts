/**
 * THIS SUITE MUST NEVER WRITE TO THE DEVELOPER'S BUCKET.
 *
 * ── WHY A GUARD AND NOT A CONVENTION ──
 *
 * Fourteen files each built the storage config from raw environment variables,
 * and every one typed `costume-test` by hand. Nothing was wrong — and that is
 * the point. `db-url.ts` had exactly this shape until one file out of eight
 * read `DATABASE_URL` directly instead: green on every developer's machine,
 * deleting rows from their dev database on every run, and red only in CI where
 * the same URL is an unmigrated container.
 *
 * The lesson from that one was not "be careful". It was that a guard on the
 * HELPER is not a guard on its CALLERS — the three tests asserting `db-url.ts`
 * computed the right name all passed while a sibling ignored it, because none
 * of them could see a file that never imports it. So this reads the source of
 * every sibling.
 *
 * The dev stack's bucket is `costume-dev` and `pnpm dev` exports `S3_BUCKET`
 * pointing at it. A fifteenth copy taking that variable from the environment
 * would look like the careful thing to do and would put this suite's writes in
 * a developer's bucket.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { API_TEST_BUCKET, S3_ENDPOINT, TEST_STORAGE } from './s3-url.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCES = readdirSync(HERE)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => ({ file: f, text: readFileSync(`${HERE}/${f}`, 'utf8') }));

/** `s3-url.ts` reads the environment because that is its job. This file quotes it. */
const MAY_READ_ENV = new Set(['s3-url.ts', 'storage-isolation.test.ts']);

describe('object-storage isolation', () => {
  it('writes to this suite\'s own bucket, never the dev one', () => {
    expect(TEST_STORAGE.bucket).toBe(API_TEST_BUCKET);
    expect(TEST_STORAGE.bucket).not.toBe('costume-dev');
    expect(TEST_STORAGE.bucket).not.toBe('costume');
  });

  it('takes the bucket name from the suite, never from the environment', () => {
    /*
     * The real failure path: `pnpm dev` exports S3_BUCKET=costume-dev, and a
     * config that honoured it would inherit a live bucket to write to. Host,
     * port and credentials come from the environment; the NAME never does.
     */
    expect(TEST_STORAGE.bucket).toBe(API_TEST_BUCKET);
    expect(S3_ENDPOINT).toContain('http');
  });

  it('has sources to scan — a guard over an empty list passes vacuously', () => {
    expect(SOURCES.length).toBeGreaterThan(10);
    expect(SOURCES.map((s) => s.file)).toContain('global-setup.ts');
  });

  /**
   * EVERY FILE THAT USES STORAGE TAKES IT FROM THE HELPER.
   *
   * ── DERIVED, BECAUSE A TALLY IS A TRAP BETWEEN CONTRIBUTORS ──
   *
   * This was `>= 16`, a floor over the number of files on the helper. A floor
   * cannot be broken by ADDING a file, so it looked safe. It could be broken by
   * legitimately DELETING one — and then the other contributor cannot fix their
   * own deletion without editing this test, which is the coordination trap the
   * suite-count guard just cost a day to.
   *
   * So there is no number. The set of files that use storage is computed from
   * the tree, and every member of it must import the helper. Adding a file adds
   * it to both sides; deleting one removes it from both. Two people cannot
   * compute different correct values because there is no value.
   *
   * ── AND THE FALSE POSITIVE IS THE SAFE DIRECTION ──
   *
   * A file merely NAMING `StorageConfig` in a comment is flagged. That is a
   * loud failure someone resolves in a minute. The opposite mistake is a
   * seventeenth copy typing `costume-dev` that nobody sees, and it writes to a
   * developer's bucket. Taking the noisy error is the trade, deliberately.
   */
  it('has every storage-using file on the helper', () => {
    const USES_STORAGE = /StorageConfig|createS3Storage/;
    const usesStorage = SOURCES
      .filter((s) => !MAY_READ_ENV.has(s.file))
      .filter((s) => USES_STORAGE.test(s.text));

    // NON-VACUITY: if nothing matched, the assertion below is about an empty
    // set and would pass hardest at the moment it stopped testing anything.
    expect(
      usesStorage.length,
      'no file appears to use storage at all — the pattern has drifted',
    ).toBeGreaterThan(0);

    const offenders = usesStorage
      .filter((s) => !/from '\.\/s3-url\.js'/.test(s.text))
      .map((s) => s.file);
    expect(
      offenders,
      'these name storage but do not take it from s3-url.ts — one bucket name, one place',
    ).toEqual([]);
  });

  it('lets no test file read an S3 variable for itself', () => {
    const offenders = SOURCES
      .filter((s) => !MAY_READ_ENV.has(s.file))
      .filter((s) => /process\.env\[.(?:S3_|MINIO_)/.test(s.text))
      .map((s) => s.file);
    expect(
      offenders,
      'take the storage config from s3-url.ts — the BUCKET is never the environment\'s',
    ).toEqual([]);
  });

  it('lets no test file write its own bucket name', () => {
    // Including the right one: a literal that happens to match today is a
    // literal somebody edits tomorrow, which is how fourteen copies of a
    // correct value become thirteen correct ones and a leak.
    const offenders = SOURCES
      .filter((s) => !MAY_READ_ENV.has(s.file))
      .filter((s) => /bucket:\s*'/.test(s.text))
      .map((s) => s.file);
    expect(offenders, 'the bucket name lives in s3-url.ts and nowhere else').toEqual([]);
  });
});
