/**
 * THE NIGHTLY BACKUP — Update 5, Prompt 19.3 (apps/api/src/backup/nightly.ts).
 *
 * Pinned here, against the real database and the real storage:
 *   - a run writes its backup_runs row as running, then finishes it with the
 *     dump's size and key, and the dump is in storage byte for byte — and
 *     Prompt 16's health function (`app.health_latest_backup`) reads it;
 *   - a failed dump finishes its row as failed, with why, and stores nothing;
 *     the health function then reads the failure;
 *   - dumps from runs older than 14 days are removed, newer ones kept, each
 *     removal said once in its row, and a second pruning removes nothing;
 *   - pg_dump never gets the password on its command line, and its words reach
 *     a detail with the password taken out;
 *   - the nightly time is the next HH:MM UTC.
 *
 * The dump itself is a stand-in here (the bytes are the test's own); the real
 * pg_dump is the PostgreSQL client's, run in the drill (docs/operations.md).
 */
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { backupKey, KEEP_DAYS, nextRunAt, pgDump, pruneBackups, runBackup, type BackupDeps } from '../src/backup/nightly.js';
import { createS3Storage } from '../src/storage.js';
import { OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const DAY = 86_400_000;
let owner: postgres.Sql;
let clock = new Date('2026-11-23T21:00:00Z').getTime();
const storage = createS3Storage(TEST_STORAGE);
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

const deps = (dump: BackupDeps['dump']): BackupDeps => ({ sql: owner, storage, dump, now: () => new Date(clock) });

interface Latest { started_at: Date | null; ok: boolean | null; detail: string | null; running: string }
const latest = async (): Promise<Latest | undefined> => (await owner<Latest[]>`select * from app.health_latest_backup()`)[0];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
}, 120_000);

afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

describe('a run', () => {
  it('writes its row as running, finishes it with the dump\'s size and key, and stores the dump byte for byte', async () => {
    expect((await latest())?.started_at ?? null, 'no backup has run: the health check says not set up').toBeNull();
    const dumped = bytesOf(`PGDMP stand-in dump ${clock}`);
    let runningDuringDump = -1;
    const run = await runBackup(deps(async () => {
      runningDuringDump = Number((await owner<{ n: string }[]>`select count(*)::text as n from backup_runs where finished_at is null and ok is null`)[0]?.n ?? '-1');
      return dumped;
    }));
    expect(runningDuringDump, 'the row says the run has started before the dump is taken').toBe(1);
    expect(run).toMatchObject({ ok: true, byteSize: dumped.byteLength, storageKey: backupKey(new Date(clock)), detail: null });
    const [row] = await owner<{ ok: boolean; byte_size: string; storage_key: string; started_at: Date; finished_at: Date }[]>`
      select ok, byte_size::text, storage_key, started_at, finished_at from backup_runs where id = ${run.id}`;
    expect(row).toMatchObject({ ok: true, byte_size: String(dumped.byteLength), storage_key: 'backups/postgres/2026/11/23/costume-20261123T210000Z.dump' });
    expect(Buffer.from(await storage.get(row?.storage_key ?? '')).equals(Buffer.from(dumped)), 'the stored dump is the dump').toBe(true);
    // Prompt 16's check reads this row: a success, started now.
    const seen = await latest();
    expect(seen?.ok).toBe(true);
    expect(seen?.started_at?.toISOString()).toBe(new Date(clock).toISOString());
  });

  it('a failed dump finishes its row as failed, says why, and stores nothing', async () => {
    clock += DAY;
    const run = await runBackup(deps(async () => {
      throw new Error('pg_dump exited with 1: connection to server failed: FATAL: password authentication failed for user "owner"');
    }));
    expect(run.ok).toBe(false);
    expect(run.detail).toContain('password authentication failed');
    expect(await storage.head(backupKey(new Date(clock))), 'nothing was stored for the failed run').toBeNull();
    const seen = await latest();
    expect(seen?.ok, 'the health check now reads the newest run: a failure').toBe(false);
    expect(seen?.detail).toContain('password authentication failed');
  });

  it('a storage refusal is said as the backup\'s, not as storage.ts\'s paid-for image', async () => {
    clock += 60_000;
    const refusing: BackupDeps = { ...deps(async () => bytesOf('PGDMP')), storage: { put: async () => { throw new Error('could not store x: HTTP 403. The image was generated and paid for; it has not been saved.'); }, delete: async () => {} } };
    const run = await runBackup(refusing);
    expect(run.detail).toBe('The dump could not be written to storage: could not store x: HTTP 403');
  });
});

describe('fourteen days', () => {
  it('removes the dumps of runs older than 14 days, keeps the rest, and says each removal once', async () => {
    const today = clock + 30 * DAY;
    const keys = new Map<number, string>();
    for (const age of [20, 15, 13, 0]) {
      clock = today - age * DAY;
      const run = await runBackup(deps(async () => bytesOf(`PGDMP aged ${age} days`)));
      expect(run.ok).toBe(true);
      keys.set(age, run.storageKey ?? '');
    }
    clock = today;
    const removed = await pruneBackups({ sql: owner, storage, now: () => new Date(clock) });
    // The two older than KEEP_DAYS, and the first describe's success (31 days old) — none newer.
    expect(KEEP_DAYS).toBe(14);
    expect(removed).toEqual(expect.arrayContaining([keys.get(20), keys.get(15)]));
    expect(removed).not.toContain(keys.get(13));
    expect(removed).not.toContain(keys.get(0));
    expect(await storage.head(keys.get(20) ?? '')).toBeNull();
    expect(await storage.head(keys.get(15) ?? '')).toBeNull();
    expect(await storage.head(keys.get(13) ?? '')).not.toBeNull();
    expect(await storage.head(keys.get(0) ?? '')).not.toBeNull();
    const [said] = await owner<{ detail: string | null }[]>`select detail from backup_runs where storage_key = ${keys.get(20) ?? ''}`;
    expect(said?.detail).toBe(`Removed from storage after 14 days, on ${new Date(today).toISOString().slice(0, 10)}.`);
    expect(await pruneBackups({ sql: owner, storage, now: () => new Date(clock) }), 'a second pruning finds nothing left to remove').toEqual([]);
  });
});

describe('pg_dump', () => {
  it('gets the password in its environment, never on its command line, and never repeats it in a detail', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'pg-dump-stand-in-'));
    const fake = path.join(dir, 'pg_dump');
    // A stand-in that says what it was given, and fails.
    await writeFile(fake, '#!/bin/sh\necho "args: $*" >&2\necho "it saw the password $PGPASSWORD" >&2\nexit 2\n');
    await chmod(fake, 0o755);
    const secret = 'stand-in-password-1234567890';
    const failure = await pgDump(`postgres://owner:${secret}@localhost:5432/costume`, fake)().catch((error: unknown) => error as Error);
    expect(failure).toBeInstanceOf(Error);
    const message = (failure as Error).message;
    expect(message).toContain('pg_dump exited with 2');
    expect(message).toContain('--dbname=postgres://owner@localhost:5432/costume');
    expect(message).toContain('it saw the password [password]');
    expect(message.includes(secret), 'the password reached the message').toBe(false);
  });

  it('a pg_dump that is not there says what to do', async () => {
    const failure = await pgDump('postgres://owner:x@localhost:5432/costume', '/nonexistent/pg_dump')().catch((error: unknown) => error as Error);
    expect((failure as Error).message).toContain('PG_DUMP_PATH');
  });
});

describe('the nightly time', () => {
  it('is today\'s HH:MM UTC while it is ahead, else tomorrow\'s, and refuses anything else', () => {
    expect(nextRunAt(new Date('2026-11-23T20:59:00Z'), '21:00').toISOString()).toBe('2026-11-23T21:00:00.000Z');
    expect(nextRunAt(new Date('2026-11-23T21:00:00Z'), '21:00').toISOString()).toBe('2026-11-24T21:00:00.000Z');
    expect(nextRunAt(new Date('2026-12-31T23:30:00Z'), '02:15').toISOString()).toBe('2027-01-01T02:15:00.000Z');
    expect(() => nextRunAt(new Date(), '9pm')).toThrow('BACKUP_AT_UTC');
  });
});
