/**
 * THE NIGHTLY BACKUP'S PROCESS — Update 5, Prompt 19.3. The `backup` service
 * in docker-compose.prod.yml runs it; what one run does is
 * apps/api/src/backup/nightly.ts.
 *
 *   tsx scripts/backup.mts          nightly: one now if none has succeeded in the
 *                                   last 24 hours, then one every day at BACKUP_AT_UTC
 *   tsx scripts/backup.mts --once   one backup and the pruning, then exit — the
 *                                   restore drill (docs/operations.md), or a host's cron
 *
 * Configuration, by name (docs/launch-checklist.md):
 *   DATABASE_URL                   the OWNER connection; the application role cannot read every studio
 *   S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
 *                                  the storage, as the API has it
 *   BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_REGION,
 *   BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY
 *                                  optional: storage of the backups' own, each falling back to S3_*
 *   BACKUP_AT_UTC                  HH:MM, default 21:00 (02:30 in India)
 *   PG_DUMP_PATH                   default `pg_dump`: the server's major version or newer
 *
 * It prints what happened — run, size, key, what was pruned — and never a
 * value from the environment.
 */
import postgres from 'postgres';

import { createS3Storage, nextRunAt, pgDump, pruneBackups, runBackup, type BackupDeps } from '@costume/api';

const env = (name: string): string | null => {
  const value = (process.env[name] ?? '').trim();
  return value === '' ? null : value;
};
const required = (name: string): string => {
  const value = env(name);
  if (value === null) throw new Error(`${name} is not set.`);
  return value;
};

const say = (line: string): void => { process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), msg: line })}\n`); };

async function once(deps: BackupDeps): Promise<boolean> {
  const run = await runBackup(deps);
  say(run.ok ? `backup ${run.id}: ${run.byteSize ?? 0} bytes at ${run.storageKey ?? ''}` : `backup ${run.id} FAILED: ${run.detail ?? ''}`);
  // Prune even after a failure: the dumps older than 14 days are old whatever tonight did.
  const removed = await pruneBackups(deps);
  say(`pruned ${removed.length} dump(s) older than 14 days`);
  return run.ok;
}

async function main(): Promise<void> {
  const ownerUrl = required('DATABASE_URL');
  const storage = createS3Storage({
    endpoint: env('BACKUP_S3_ENDPOINT') ?? required('S3_ENDPOINT'),
    bucket: env('BACKUP_S3_BUCKET') ?? required('S3_BUCKET'),
    region: env('BACKUP_S3_REGION') ?? env('S3_REGION') ?? 'us-east-1',
    accessKeyId: env('BACKUP_S3_ACCESS_KEY_ID') ?? required('S3_ACCESS_KEY_ID'),
    secretAccessKey: env('BACKUP_S3_SECRET_ACCESS_KEY') ?? required('S3_SECRET_ACCESS_KEY'),
  });
  const atUtc = env('BACKUP_AT_UTC') ?? '21:00';
  nextRunAt(new Date(), atUtc); // refuses a malformed time before anything runs
  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  const deps: BackupDeps = { sql, storage, dump: pgDump(ownerUrl, env('PG_DUMP_PATH') ?? 'pg_dump'), now: () => new Date() };

  if (process.argv.includes('--once')) {
    try {
      process.exitCode = (await once(deps)) ? 0 : 1;
    } finally {
      await sql.end({ timeout: 5 });
    }
    return;
  }

  const [recent] = await sql<{ n: string }[]>`select count(*)::text as n from backup_runs where ok and started_at > now() - interval '24 hours'`;
  if (Number(recent?.n ?? '0') === 0) await once(deps);
  for (;;) {
    const due = nextRunAt(new Date(), atUtc);
    say(`next backup at ${due.toISOString()}`);
    /*
     * Sir's CMS "Back up now" (0173): an admin's request waits in platform_settings 'backup.requestedAt'.
     * The wait is taken a minute at a time, and a request newer than the last run starts one at once.
     */
    while (Date.now() < due.getTime()) {
      await new Promise((resolve) => { setTimeout(resolve, Math.min(60_000, Math.max(0, due.getTime() - Date.now()))); });
      const [asked] = await sql<{ v: boolean }[]>`select app.backup_requested() as v`.catch(() => [{ v: false }]);
      if (asked?.v === true) {
        say('a backup was asked for from the admin panel');
        break;
      }
    }
    try {
      await once(deps);
    } catch (error) {
      // A run that could not even write its row (the database is down): said, and tried again at the next turn.
      say(`backup could not run: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`The backup could not start: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
