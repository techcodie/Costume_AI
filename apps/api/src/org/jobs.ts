/**
 * A STUDIO'S EXPORTS AND ITS CLOSURE, DONE AFTER THE REQUEST — Update 5,
 * Prompt 16c and 16d.
 *
 * EXPORT EVERYTHING (16c). A queued export is claimed in a short
 * transaction; the zip is built outside any write transaction:
 *
 *   tables/<table>.json   every table with an `org_id`, the rows as stored —
 *                         every column and id — read in ONE repeatable-read
 *                         transaction under the studio's own policy, so the
 *                         counts agree with one another. Columns that hold a
 *                         credential (`*_hash`, `*token*`, `*secret*`,
 *                         `*password*`) and the outbox's bodies (they carry
 *                         one-time sign-in links) are left out, and the
 *                         manifest names them. `sessions` is sign-in data,
 *                         not the studio's, and is left out. A workshop's
 *                         own desk records (0115) are readable only at its
 *                         desk, never by the studio's members, so they are
 *                         left out too — each named in the manifest, never
 *                         dropped without a word.
 *   files/<path>          every stored object the studio's rows name; one
 *                         that cannot be read is listed in the manifest as
 *                         missing — counted, never silently dropped.
 *   manifest.json         tables and their row counts, files and bytes, the
 *                         app version and the time.
 *
 * The zip is stored privately under the studio's prefix. Its link is good for
 * 24 hours by the SERVER's clock (GET /v1/org/exports/:id/download), and is
 * mailed to whoever asked. Afterwards the object is deleted and the export
 * says "expired". A read-only studio can export (D14).
 *
 * CLOSING (16d). On the day — by the DATABASE's clock, so a server whose clock
 * runs ahead cannot close a studio early — every stored object the studio's
 * rows name is deleted, then `app.closure_complete` deletes every row and
 * queues the owner's mail saying what went; once that mail has gone,
 * `app.closure_purge` removes the organisation itself (0133).
 */
import { createRequire } from 'node:module';
import type postgres from 'postgres';

import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { ORG_SETTING, type OrgTx } from '../org-context.js';
import { StorageObjectMissingError, type Storage } from '../storage.js';
import { ZipTooLarge, ZipWriter } from './zip.js';

export const EXPORT_LINK_HOURS = 24;
/** The most this version builds in memory for one zip. Over it, the export fails and says so. */
export const EXPORT_MAX_BYTES = 1024 ** 3;
export const EXPORT_TOO_LARGE = 'This studio holds more than 1 GB, which this version cannot put into one export yet. Nothing was lost: write to Customer care and the team will export it for you.';

const SECRET_COLUMN = /(_hash$|token|secret|password)/i;
/** The outbox's bodies carry one-time sign-in and invitation links. */
const LEFT_OUT: Readonly<Record<string, readonly string[]>> = { mail_outbox: ['text_body', 'html_body'] };
/*
 * A student's registration (0191) holds their identity document and, under 18, their guardian's contact: private
 * to the student, their teacher and the studio's owners, and an export is also an admin's to download. So the table
 * is left out — named in the manifest — and so are the files only it names, all under `student-ids/` (its CHECK).
 * A class join link (0191) is a way into the studio, and its row is only a token's hash and dates: left out too.
 */
/*
 * The Fashion Law Library's tables (0229) are each person's own legal papers — a design not yet filed, the notice
 * to a copier, the questions asked — readable by that person alone, not by the studio's owners. So they are left out
 * as a student's registration is, named in the manifest, with the pictures only they name (under `fashion-law/`).
 */
const LAW_TABLES = ['law_drafts', 'law_matters', 'law_answers', 'law_images', 'law_reviews'] as const;
const LEFT_OUT_TABLES = new Set(['sessions', 'student_registrations', 'student_join_links', ...LAW_TABLES]);
const LEFT_OUT_KEY_PREFIXES = ['student-ids/', 'fashion-law/'] as const;

const APP_VERSION: string = (() => {
  try {
    return String((createRequire(import.meta.url)('../../package.json') as { version?: unknown }).version ?? 'unknown');
  } catch {
    return 'unknown';
  }
})();

export interface Manifest {
  format: 'costumeai-studio-export';
  version: 1;
  org: { id: string; name: string };
  createdAt: string;
  appVersion: string;
  tables: { name: string; rows: number; file: string }[];
  rowCount: number;
  fileCount: number;
  fileBytes: number;
  missingFiles: string[];
  leftOut: { tables: string[]; columns: string[] };
}

export interface OrgJobs {
  /** Expire, then build every queued export; the promise in flight is shared. */
  runExports(): Promise<void>;
  /** Complete every closure that is due, then purge what has finished. */
  runClosures(): Promise<void>;
  /** Run the exports soon, after a request queued one. */
  kick(): void;
  stop(): Promise<void>;
}

export function createOrgJobs(options: {
  sql: postgres.Sql;
  storage: Storage;
  publicUrl: string;
  /** The server's clock, for links and expiry (tests move it). */
  now?: () => Date;
  log?: (line: string) => void;
  /** Background cadence; absent in tests, which call the runs themselves. */
  intervals?: { exportsMs: number; closuresMs: number } | undefined;
}): OrgJobs {
  const { sql, storage } = options;
  const now = options.now ?? (() => new Date());
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`));

  const inOrg = <T>(orgId: string, body: (tx: OrgTx) => Promise<T>, mode?: 'repeatable read'): Promise<T> =>
    sql.begin(async (tx) => {
      if (mode === 'repeatable read') await tx`set transaction isolation level repeatable read`;
      await tx`select set_config(${ORG_SETTING}, ${orgId}, true)`;
      return body(tx as unknown as OrgTx);
    }) as Promise<T>;

  async function expire(at: Date): Promise<void> {
    const orgs = await sql<{ org: string }[]>`select app.orgs_with_expired_exports(${at}::timestamptz) as org`;
    for (const { org } of orgs) {
      const due = await inOrg(org, (tx) => tx<{ id: string; storage_key: string }[]>`
        select id, storage_key from org_exports where status = 'ready' and expires_at <= ${at}::timestamptz`);
      for (const e of due) {
        try {
          // The object first: a storage failure leaves the export ready, to try again next run.
          await storage.delete(e.storage_key);
          await inOrg(org, (tx) => tx`update org_exports set status = 'expired', storage_key = null, updated_at = now() where id = ${e.id}::uuid and status = 'ready'`);
        } catch (error) {
          log(`export ${e.id} could not be expired yet: ${(error as Error).message}`);
        }
      }
    }
  }

  async function build(org: string, exportId: string, requestedBy: string): Promise<void> {
    const at = now();
    const zip = new ZipWriter(at);
    const leftOutColumns: string[] = [];
    const leftOutTables: string[] = [...LEFT_OUT_TABLES];
    const { name, tables } = await inOrg(org, async (tx) => {
      const [o] = await tx<{ name: string }[]>`select name from orgs`;
      const cols = await tx<{ table_name: string; column_name: string }[]>`
        select c.table_name, c.column_name from information_schema.columns c
        join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
        where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
          and c.table_name in (select table_name from information_schema.columns where table_schema = 'public' and column_name = 'org_id')
        order by c.table_name, c.ordinal_position`;
      const byTable = new Map<string, string[]>();
      for (const c of cols) byTable.set(c.table_name, [...(byTable.get(c.table_name) ?? []), c.column_name]);
      const out: { name: string; rows: unknown[] }[] = [];
      for (const [table, columns] of byTable) {
        if (LEFT_OUT_TABLES.has(table)) continue;
        const drop = columns.filter((c) => SECRET_COLUMN.test(c) || (LEFT_OUT[table] ?? []).includes(c));
        let row: { rows: unknown[] } | undefined;
        try {
          [row] = await tx.savepoint((sp) => sp.unsafe<{ rows: unknown[] }[]>(
            `select coalesce(jsonb_agg(to_jsonb(x) - $1::text[]), '[]'::jsonb) as rows from public."${table.replace(/"/g, '""')}" x`, [drop]));
        } catch (error) {
          // A workshop's desk records: its policy needs the workshop's own context.
          if (!(error instanceof Error) || !error.message.includes('no workshop context is set')) throw error;
          leftOutTables.push(table);
          continue;
        }
        for (const d of drop) leftOutColumns.push(`${table}.${d}`);
        out.push({ name: table, rows: row?.rows ?? [] });
      }
      return { name: o?.name ?? '', tables: out };
    }, 'repeatable read');

    for (const t of tables) zip.add(`tables/${t.name}.json`, Buffer.from(JSON.stringify(t.rows, null, 1), 'utf8'), true);

    const keys = await sql<{ key: string }[]>`select app.org_storage_keys(${org}::uuid) as key`;
    const unique = [...new Set(keys.map((k) => k.key))].filter((k) => !LEFT_OUT_KEY_PREFIXES.some((p) => k.startsWith(p))).sort();
    const missing: string[] = [];
    let fileBytes = 0;
    let fileCount = 0;
    const prefix = `orgs/${org}/`;
    for (const key of unique) {
      let bytes: Uint8Array;
      try {
        bytes = await storage.get(key);
      } catch (error) {
        if (!(error instanceof StorageObjectMissingError)) throw error;
        missing.push(key);
        continue;
      }
      if (zip.size + bytes.byteLength > EXPORT_MAX_BYTES) throw new ExportTooLarge();
      zip.add(`files/${key.startsWith(prefix) ? key.slice(prefix.length) : key}`, bytes, false);
      fileBytes += bytes.byteLength;
      fileCount += 1;
    }
    const manifest: Manifest = {
      format: 'costumeai-studio-export',
      version: 1,
      org: { id: org, name },
      createdAt: at.toISOString(),
      appVersion: APP_VERSION,
      tables: tables.map((t) => ({ name: t.name, rows: t.rows.length, file: `tables/${t.name}.json` })),
      rowCount: tables.reduce((n, t) => n + t.rows.length, 0),
      fileCount,
      fileBytes,
      missingFiles: missing,
      leftOut: { tables: leftOutTables, columns: leftOutColumns },
    };
    zip.add('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'), true);
    const archive = zip.finish();
    const storageKey = `orgs/${org}/exports/${exportId}.zip`;
    await storage.put(storageKey, archive, 'application/zip');
    const expires = new Date(at.getTime() + EXPORT_LINK_HOURS * 3_600_000);
    const kept = await inOrg(org, async (tx) => {
      const summary = { tables: manifest.tables.length, rows: manifest.rowCount, files: fileCount, fileBytes, missingFiles: missing.length };
      const updated = await tx`update org_exports set status = 'ready', storage_key = ${storageKey}, byte_size = ${archive.length}, expires_at = ${expires},
                 manifest = ${tx.json(summary)}, finished_at = now(), updated_at = now() where id = ${exportId}::uuid`;
      // The export's row is gone: the studio closed while this was being built. Nothing may name the zip now, so it is not kept (below).
      if (updated.count === 0) return false;
      const [who] = await tx<{ email: string }[]>`select email from users where id = ${requestedBy}::uuid`;
      if (who === undefined) return true;
      const mailId = await enqueueMail(tx, { orgId: org, userId: requestedBy }, {
        to: who.email, kind: 'notify',
        ...layout({
          subject: `Your export of ${name} is ready`,
          heading: 'Your export is ready',
          paragraphs: [
            `Everything ${name} holds — ${manifest.tables.length} kinds of record, ${manifest.rowCount} rows and ${fileCount} files — is in one zip file.`,
            `The link works for ${EXPORT_LINK_HOURS} hours, for the studio's owners and admins when they are signed in.`,
            ...(missing.length > 0 ? [`${missing.length} stored ${missing.length === 1 ? 'file' : 'files'} could not be read; the manifest names them.`] : []),
          ],
          button: { label: 'Download the export', href: `${options.publicUrl}/settings?tab=data&export=${encodeURIComponent(exportId)}` },
        }),
      });
      await tx`update org_exports set mail_id = ${mailId}::uuid where id = ${exportId}::uuid`;
      return true;
    });
    // Closed while it was being built: the closure has already deleted what it could name, and the zip would outlive the studio.
    if (kept === false) await storage.delete(storageKey);
  }

  async function buildQueued(): Promise<void> {
    const orgs = await sql<{ org: string }[]>`select app.orgs_with_queued_exports() as org`;
    for (const { org } of orgs) {
      for (;;) {
        const claimed = await inOrg(org, async (tx) => {
          const [e] = await tx<{ id: string; requested_by: string }[]>`
            select id, requested_by from org_exports where status = 'queued' order by created_at, id limit 1 for update skip locked`;
          if (e === undefined) return null;
          await tx`update org_exports set status = 'building', started_at = now(), updated_at = now() where id = ${e.id}::uuid`;
          return e;
        });
        if (claimed === null) break;
        try {
          await build(org, claimed.id, claimed.requested_by);
        } catch (error) {
          const message = error instanceof ExportTooLarge || error instanceof ZipTooLarge ? EXPORT_TOO_LARGE : `The export could not be built: ${(error as Error).message}`.slice(0, 2000);
          log(`export ${claimed.id}: ${(error as Error).message}`);
          await inOrg(org, (tx) => tx`update org_exports set status = 'failed', error = ${message}, finished_at = now(), updated_at = now()
                                       where id = ${claimed.id}::uuid and status = 'building'`);
        }
      }
    }
  }

  let exportsInFlight: Promise<void> | null = null;
  function runExports(): Promise<void> {
    if (exportsInFlight !== null) return exportsInFlight;
    exportsInFlight = (async () => {
      try {
        await expire(now());
        await buildQueued();
      } catch (error) {
        log(`export worker: ${(error as Error).message}`);
      } finally {
        exportsInFlight = null;
      }
    })();
    return exportsInFlight;
  }

  let closuresInFlight: Promise<void> | null = null;
  function runClosures(): Promise<void> {
    if (closuresInFlight !== null) return closuresInFlight;
    closuresInFlight = (async () => {
      try {
        /* An export being built names its zip only when it finishes: wait for it, so the zip is one of the studio's
           files below and goes with the rest (an export that finishes after its row is gone deletes its own zip). */
        if (exportsInFlight !== null) await exportsInFlight;
        // The database's clock decides what is due (see the header).
        const due = await sql<{ org: string }[]>`select app.closures_due(now()) as org`;
        for (const { org } of due) {
          try {
            const keys = [...new Set((await sql<{ key: string }[]>`select app.org_storage_keys(${org}::uuid) as key`).map((k) => k.key))];
            let files = 0;
            let bytes = 0;
            for (const key of keys) {
              const head = await storage.head(key);
              if (head !== null) { files += 1; bytes += head.size; }
              await storage.delete(key);
            }
            await sql`select app.closure_complete(${org}::uuid, ${files}, ${bytes})`;
          } catch (error) {
            // The rows stay until every file is gone; the next run tries again.
            log(`closure of ${org} could not finish: ${(error as Error).message}`);
          }
        }
        const purgeable = await sql<{ org: string }[]>`select app.closures_purgeable(now()) as org`;
        for (const { org } of purgeable) {
          try { await sql`select app.closure_purge(${org}::uuid)`; } catch (error) { log(`purge of ${org}: ${(error as Error).message}`); }
        }
      } catch (error) {
        log(`closure worker: ${(error as Error).message}`);
      } finally {
        closuresInFlight = null;
      }
    })();
    return closuresInFlight;
  }

  const timers: NodeJS.Timeout[] = [];
  if (options.intervals !== undefined) {
    timers.push(setInterval(() => { void runExports(); }, options.intervals.exportsMs));
    timers.push(setInterval(() => { void runClosures(); }, options.intervals.closuresMs));
    for (const t of timers) t.unref();
  }

  return {
    runExports,
    runClosures,
    kick() { setImmediate(() => { void runExports(); }); },
    async stop() {
      for (const t of timers) clearInterval(t);
      await Promise.allSettled([exportsInFlight, closuresInFlight]);
    },
  };
}

class ExportTooLarge extends Error {
  constructor() { super('the export passed the size this version builds in memory'); this.name = 'ExportTooLarge'; }
}
