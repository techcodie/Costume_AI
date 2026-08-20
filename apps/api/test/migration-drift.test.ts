/**
 * THE SCHEMA THE CODE EXPECTS, AND THE ONE THE DATABASE HAS.
 *
 * Both directions are drift, and the test asserts both, because reporting only
 * "the code is ahead" would call a database that is ahead healthy.
 *
 * Every case here rolls the ledger back rather than the schema. That is on
 * purpose and it is the honest simulation: the ledger is the only thing the
 * check reads, and the state being reproduced — code updated, schema not — is
 * one where the objects and the ledger genuinely disagree with the files.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { migrate, migrationDrift, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';

const JWT_SECRET = 'a-test-secret-that-is-at-least-32-characters-long';
const STORAGE = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
  region: 'us-east-1',
};

let owner: postgres.Sql;
let app: postgres.Sql;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  // No bucket: nothing here uploads. The storage config below is only the
  // shape buildServer requires, and it is never dialled.
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = postgres(APP_URL, { max: 2, onnotice: () => {} });
});

afterAll(async () => {
  // Put the ledger back however the run ended, then close. A suite that leaves
  // a drifted ledger behind breaks every suite after it, in a way that reads
  // as unrelated.
  await migrate(OWNER_URL);
  await owner?.end({ timeout: 5 });
  await app?.end({ timeout: 5 });
});

/** Remove ledger rows, returning the names removed so they can be restored. */
async function forgetLedgerRows(count: number): Promise<string[]> {
  const rows = await owner<{ name: string }[]>`
    select name from costume_meta.migrations order by name desc limit ${count}`;
  const names = rows.map((r) => r.name);
  await owner`delete from costume_meta.migrations where name = any(${names})`;
  return names;
}

async function restore(names: string[]): Promise<void> {
  for (const name of names) {
    await owner`insert into costume_meta.migrations (name) values (${name})
                on conflict (name) do nothing`;
  }
}

describe('migration drift', () => {
  it('the app role can read the ledger at all', async () => {
    /*
     * The guard is worth nothing if the connection it runs on cannot see the
     * table. Asserted directly rather than inferred from a passing drift check,
     * because "no rows visible" and "no rows missing" are the same answer to
     * the wrong question — a role denied SELECT would raise, but a role seeing
     * an empty table would report every migration missing, which is drift
     * pointing at the wrong cause.
     */
    const rows = await app<{ n: string }[]>`
      select count(*)::text as n from costume_meta.migrations`;
    expect(Number(rows[0]?.n ?? 0)).toBeGreaterThan(0);
  });

  it('reports in sync on a freshly migrated database', async () => {
    const drift = await migrationDrift(app);
    expect(drift.missing, 'a just-migrated database should be missing nothing').toEqual([]);
    expect(drift.unknown, 'and should have nothing the code does not ship').toEqual([]);
    expect(drift.inSync).toBe(true);
    expect(drift.expected.length).toBe(drift.applied.length);
  });

  it('names the missing files when the code is ahead of the database', async () => {
    const forgotten = await forgetLedgerRows(2);
    try {
      const drift = await migrationDrift(app);
      expect(drift.inSync).toBe(false);
      expect(drift.missing).toEqual([...forgotten].sort());
      expect(drift.unknown).toEqual([]);
    } finally {
      await restore(forgotten);
    }
  });

  it('reports drift when the DATABASE is ahead of the code', async () => {
    // A ledger row for a file this checkout does not ship — what an older
    // branch pointed at a migrated database looks like.
    const ghost = '9999_from_a_branch_this_checkout_does_not_have.sql';
    await owner`insert into costume_meta.migrations (name) values (${ghost})`;
    try {
      const drift = await migrationDrift(app);
      expect(drift.inSync, 'a database ahead of the code is drift too').toBe(false);
      expect(drift.unknown).toEqual([ghost]);
      expect(drift.missing).toEqual([]);
    } finally {
      await owner`delete from costume_meta.migrations where name = ${ghost}`;
    }
  });

  it('refuses to build the server, naming both versions', async () => {
    const forgotten = await forgetLedgerRows(1);
    const named = forgotten[0] ?? '';
    try {
      await expect(buildServer({
        databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
      })).rejects.toThrow(/MIGRATION DRIFT/);

      // And the message is actionable, not just alarming.
      let message = '';
      try {
        await buildServer({
          databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
        });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message, 'the message must name the file to apply').toContain(named);
      expect(message, 'and the command that applies it')
        .toContain('pnpm --filter @costume/db migrate');
      expect(message, 'and what the database is actually at').toContain('database has');
    } finally {
      await restore(forgotten);
    }
  });

  it('/health is 503 with both versions when drifted, and 200 when not', async () => {
    const server = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
    });
    try {
      await server.ready();

      const healthy = await server.inject({ method: 'GET', url: '/health' });
      expect(healthy.statusCode, healthy.body).toBe(200);
      expect(healthy.json().ok).toBe(true);

      /*
       * DRIFT AFTER BOOT, which is the case a cached boot result would miss.
       * The server built fine; the ledger moved underneath it.
       */
      const forgotten = await forgetLedgerRows(1);
      try {
        const drifted = await server.inject({ method: 'GET', url: '/health' });
        expect(drifted.statusCode, drifted.body).toBe(503);
        const body = drifted.json();
        expect(body.ok).toBe(false);
        expect(body.error).toBe('migration_drift');
        expect(body.migrations.notApplied).toEqual(forgotten);
        expect(body.migrations.codeExpects, 'the latest file the code ships')
          .toBe(forgotten[0]);
        expect(body.migrations.databaseHas, 'and it is NOT the same as what the code expects')
          .not.toBe(body.migrations.codeExpects);
      } finally {
        await restore(forgotten);
      }

      const recovered = await server.inject({ method: 'GET', url: '/health' });
      expect(recovered.statusCode, 'applying the migration clears it').toBe(200);
    } finally {
      await server.close();
    }
  });

  it('/health needs no token — whoever reads it is holding a terminal', async () => {
    const server = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
    });
    try {
      await server.ready();
      const response = await server.inject({ method: 'GET', url: '/health' });
      expect(response.statusCode).not.toBe(401);
    } finally {
      await server.close();
    }
  });
});
