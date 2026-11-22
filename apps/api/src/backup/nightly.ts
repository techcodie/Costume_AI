/**
 * THE NIGHTLY BACKUP — Update 5, Prompt 19.3.
 *
 * One run: a `backup_runs` row saying it has started, `pg_dump` of the whole
 * database in its custom format, the dump written to object storage, and the
 * row finished with the dump's size and key — or with `ok = false` and why.
 * Prompt 16's health check reads the newest finished row
 * (`app.health_latest_backup`, health/checks.ts): failing when it failed or
 * started more than 26 hours ago, "not set up" until the first one.
 *
 * ── AS THE OWNER, ON PURPOSE ──
 *
 * `backup_runs` is a platform table (0133): the application role may not write
 * it and its policy matches no studio. And `pg_dump` must read every studio's
 * rows, which row-level security forbids the application role by design. So a
 * run holds the OWNER connection, the one migrations use, and the API never
 * does.
 *
 * ── KEPT FOURTEEN DAYS, BY THE LEDGER ──
 *
 * Storage here can put, read and delete an object but not list a prefix, so
 * the rows are the inventory: a successful run's row names its object. A dump
 * whose run started more than 14 days ago is deleted, and its row says so in
 * `detail` ("Removed from storage after 14 days, on …"), which is also what
 * stops it being deleted twice. A failed run wrote no object to remove.
 *
 * A detail never carries a secret: pg_dump's own words, with the connection's
 * password taken out if it ever appears, cut to the column's 500 characters.
 */
import { spawn } from 'node:child_process';

import type postgres from 'postgres';

import type { Storage } from '../storage.js';

export const KEEP_DAYS = 14;
export const BACKUP_PREFIX = 'backups/postgres/';
const DAY_MS = 86_400_000;

export interface BackupDeps {
  /** The OWNER connection (see above). */
  sql: postgres.Sql;
  storage: Pick<Storage, 'put' | 'delete'>;
  /** The whole database, as `pg_dump --format=custom` writes it. */
  dump: () => Promise<Uint8Array>;
  now: () => Date;
}

export interface BackupResult { id: string; ok: boolean; storageKey: string | null; byteSize: number | null; detail: string | null }

const two = (n: number): string => String(n).padStart(2, '0');

/** `backups/postgres/2026/11/23/costume-20261123T210000Z.dump` — by the run's start, in UTC, so keys sort by time. */
export function backupKey(at: Date): string {
  const y = at.getUTCFullYear();
  const m = two(at.getUTCMonth() + 1);
  const d = two(at.getUTCDate());
  const stamp = `${y}${m}${d}T${two(at.getUTCHours())}${two(at.getUTCMinutes())}${two(at.getUTCSeconds())}Z`;
  return `${BACKUP_PREFIX}${y}/${m}/${d}/costume-${stamp}.dump`;
}

/** Why a run failed, in at most 500 characters (backup_runs_detail_usable), never empty. */
export function failureDetail(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim();
  return (text === '' ? 'The backup failed and said nothing more.' : text).slice(0, 500);
}

export async function runBackup(deps: BackupDeps): Promise<BackupResult> {
  const started = deps.now();
  const [row] = await deps.sql<{ id: string }[]>`insert into backup_runs (started_at) values (${started}) returning id`;
  if (row === undefined) throw new Error('backup_runs did not return the new row');
  try {
    const bytes = await deps.dump();
    if (bytes.byteLength === 0) throw new Error('pg_dump wrote nothing.');
    const storageKey = backupKey(started);
    try {
      await deps.storage.put(storageKey, bytes, 'application/octet-stream');
    } catch (error) {
      // storage.ts's own message goes on about a paid-for image; only its first sentence is about this.
      const said = (error instanceof Error ? error.message : String(error)).split('. ')[0] ?? '';
      throw new Error(`The dump could not be written to storage: ${said}`);
    }
    await deps.sql`
      update backup_runs set finished_at = ${deps.now()}, ok = true, byte_size = ${bytes.byteLength}, storage_key = ${storageKey}
      where id = ${row.id}`;
    return { id: row.id, ok: true, storageKey, byteSize: bytes.byteLength, detail: null };
  } catch (error) {
    const detail = failureDetail(error);
    await deps.sql`update backup_runs set finished_at = ${deps.now()}, ok = false, detail = ${detail} where id = ${row.id}`;
    return { id: row.id, ok: false, storageKey: null, byteSize: null, detail };
  }
}

/** Delete the dumps of runs that started more than KEEP_DAYS ago; returns the keys removed. */
export async function pruneBackups(deps: Pick<BackupDeps, 'sql' | 'storage' | 'now'>): Promise<string[]> {
  const at = deps.now();
  const cutoff = new Date(at.getTime() - KEEP_DAYS * DAY_MS);
  const old = await deps.sql<{ id: string; storage_key: string }[]>`
    select id, storage_key from backup_runs
    where ok and storage_key is not null and detail is null and started_at < ${cutoff}
    order by started_at, id`;
  const removed: string[] = [];
  for (const run of old) {
    // Storage first: if it refuses, the row still names the object and the next night tries again.
    await deps.storage.delete(run.storage_key);
    const day = `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`;
    await deps.sql`update backup_runs set detail = ${`Removed from storage after ${KEEP_DAYS} days, on ${day}.`} where id = ${run.id}`;
    removed.push(run.storage_key);
  }
  return removed;
}

/**
 * `pg_dump` of the database a connection string names, its bytes collected.
 * The password goes to the child in PGPASSWORD, never on its command line,
 * and is taken out of anything pg_dump says before that becomes a detail.
 */
export function pgDump(databaseUrl: string, pgDumpPath = 'pg_dump'): () => Promise<Uint8Array> {
  return () => new Promise((resolve, reject) => {
    const url = new URL(databaseUrl);
    const password = decodeURIComponent(url.password);
    url.password = '';
    const child = spawn(pgDumpPath, ['--format=custom', '--no-password', `--dbname=${url.toString()}`], {
      env: { ...process.env, PGPASSWORD: password },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const out: Buffer[] = [];
    let said = '';
    child.stdout.on('data', (chunk: Buffer) => { out.push(chunk); });
    child.stderr.on('data', (chunk: Buffer) => { said = (said + chunk.toString('utf8')).slice(-2000); });
    child.on('error', (error) => { reject(new Error(`pg_dump could not be started (${error.message}). Set PG_DUMP_PATH, or install the PostgreSQL client that matches the server.`)); });
    child.on('close', (code) => {
      if (code === 0) { resolve(new Uint8Array(Buffer.concat(out))); return; }
      const clean = password === '' ? said : said.split(password).join('[password]');
      reject(new Error(`pg_dump exited with ${String(code)}: ${clean.trim() || 'no message'}`));
    });
  });
}

/** The next time a nightly run is due: today's `HH:MM` UTC if it is still ahead, otherwise tomorrow's. */
export function nextRunAt(now: Date, atUtc: string): Date {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(atUtc);
  if (match === null) throw new Error(`BACKUP_AT_UTC must be HH:MM in UTC, such as 21:00; got "${atUtc}".`);
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), Number(match[1]), Number(match[2])));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}
