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
   * THE COUNT, STATED — and it has already grown.
   *
   * Fourteen files built this config by hand when the helper was written. Two
   * more arrived in the same week from the other contributor, before the helper
   * had reached them: `characters.test.ts` and `measurement-specs.test.ts`, each
   * a fresh copy of the same five lines with `costume-test` typed again. That
   * is the fifteenth and sixteenth copies, in hours — which is the argument for
   * the helper, made by events rather than by this comment.
   *
   * A floor rather than an equality: files are added often and a test that
   * fails on growth would be deleted. What it catches is a silent DROP — a
   * rename, a deleted import, a merge that resolved the wrong way.
   */
  it('has every storage-using file on the helper', () => {
    const onHelper = SOURCES.filter((s) => /from '\.\/s3-url\.js'/.test(s.text));
    expect(
      onHelper.length,
      `only ${onHelper.length} files take storage from the helper; there were 16`,
    ).toBeGreaterThanOrEqual(16);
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
