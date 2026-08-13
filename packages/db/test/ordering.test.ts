/**
 * Fractional ordering, including the case that breaks it.
 *
 * Inserting 60 times between the SAME pair is not a stress test for its own
 * sake — it is past the point where numeric(30,15) runs out. Halving a gap is
 * exponential, so the space between 12 and 13 is spent after about fifty
 * insertions, and a midpoint then rounds onto an endpoint. Two scenes share a
 * key, and their order becomes whatever the planner returns.
 *
 * The test asserts three things, and the third is the one that matters: that
 * the ordering is still correct AFTERWARDS.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';

import { connect, withOrg, type Database } from '../src/client.js';
import { migrate, resetSchema } from '../src/migrate.js';
import { allocateOrderKey } from '../src/ordering.js';
import { fromScaled, initialOrderKeys, orderKeyBetween, toScaled } from '../src/order-key.js';

const PORT = process.env['POSTGRES_PORT'] ?? '5432';
const OWNER_URL =
  process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;
const APP_URL =
  process.env['DATABASE_URL_APP'] ?? `postgres://costume_app:costume_app@localhost:${PORT}/costume`;

const ORG = '33333333-3333-4333-8333-333333333333';

let app: { db: Database; close: () => Promise<void> };
let scriptId = '';
let sceneIds: string[] = [];

async function seed(): Promise<void> {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Gamma')`;
    const [project] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'Ordering') returning id`;
    const [script] = await owner<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${ORG}, ${project?.id ?? ''}, 'sha-ordering', 'text', '1.0.0') returning id`;
    scriptId = script?.id ?? '';
    const keys = initialOrderKeys(20);
    sceneIds = [];
    for (let i = 0; i < 20; i += 1) {
      const [scene] = await owner<{ id: string }[]>`
        insert into scenes (
          org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
        ) values (
          ${ORG}, ${project?.id ?? ''}, ${scriptId}, ${i}, ${keys[i] ?? '1'},
          ${`fp-${i}`}, ${'sfp'}, ${i}, ${`INT. ROOM ${i} - DAY`},
          ${owner.array([`ROOM ${i}`])}, ${`body ${i}`}, 'slug.intext.v1'
        ) returning id`;
      sceneIds.push(scene?.id ?? '');
    }
  } finally {
    await owner.end({ timeout: 5 });
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await seed();
  app = connect({ url: APP_URL, max: 1 });
}, 60_000);

afterAll(async () => {
  await app?.close();
});

describe('the arithmetic, before any database is involved', () => {
  it('is exact at fifteen fractional digits', () => {
    // A float midpoint compares correctly in JS and incorrectly in Postgres.
    expect(orderKeyBetween('12', '13')).toBe('12.5');
    expect(orderKeyBetween('12', '12.000000000000002')).toBe('12.000000000000001');
  });

  it('returns NULL rather than a colliding key when the gap is spent', () => {
    // One unit in the last place. There is no value strictly between these.
    expect(orderKeyBetween('12', '12.000000000000001')).toBeNull();
    expect(orderKeyBetween(fromScaled(toScaled('12')), fromScaled(toScaled('12') + 1n))).toBeNull();
  });

  it('refuses a pair given in the wrong order instead of inventing a key', () => {
    expect(() => orderKeyBetween('13', '12')).toThrow(/out of order/);
  });
});

describe('60 inserts between the same pair', () => {
  it('still orders correctly, and rebalances rather than colliding', async () => {
    const after = sceneIds[11] as string;   // order_key 12
    const before = sceneIds[12] as string;  // order_key 13
    const inserted: string[] = [];
    let rebalances = 0;

    for (let i = 0; i < 60; i += 1) {
      await withOrg(app.db, ORG, async (tx) => {
        // Each insert goes between the ORIGINAL pair and the newest arrival, so
        // every one halves the same shrinking gap. This is the pathological
        // case, not a spread-out one.
        const rightNeighbour = inserted.length === 0 ? before : (inserted[inserted.length - 1] as string);
        const allocation = await allocateOrderKey(tx, scriptId, after, rightNeighbour);
        if (allocation.rebalanced) rebalances += 1;
        const rows = await tx.execute<{ id: string }>(sql`
          insert into scenes (
            org_id, project_id, script_id, scene_index, order_key, fingerprint,
            slug_fingerprint, slug_occurrence, slug, location_parts, body,
            boundary_rule_id, origin
          )
          select ${ORG}::uuid, project_id, script_id, ${1000 + i}, ${allocation.key}::numeric,
                 ${`ins-${i}`}, 'sfp-ins', ${i}, ${`INT. INSERTED ${i} - DAY`},
                 array[${`INSERTED ${i}`}]::text[], ${`inserted body ${i}`},
                 'slug.intext.v1', 'manual'
          from scenes where id = ${after}::uuid
          returning id`);
        inserted.push(rows[0]?.id as string);
      });
    }

    // 1. The gap DID run out — otherwise this test proves nothing about the
    //    rebalance, and would keep passing if the detection were deleted.
    expect(rebalances, 'no rebalance happened; the pathological case was not reached')
      .toBeGreaterThan(0);

    // 2. No two scenes share a key.
    const dupes = await withOrg(app.db, ORG, async (tx) =>
      tx.execute<{ n: string }>(sql`
        select count(*)::text as n from (
          select order_key from scenes where script_id = ${scriptId}::uuid
          group by order_key having count(*) > 1
        ) d`));
    expect(dupes[0]?.n).toBe('0');

    // 3. THE ONE THAT MATTERS. Every inserted scene must still sit between the
    //    original pair, in reverse insertion order — each went to the left of
    //    its predecessor.
    const rows = await withOrg(app.db, ORG, async (tx) =>
      tx.execute<{ id: string; slug: string }>(sql`
        select id, slug from scenes where script_id = ${scriptId}::uuid order by order_key`));

    expect(rows.length).toBe(80);
    const order = rows.map((r) => r.id);
    const posAfter = order.indexOf(after);
    const posBefore = order.indexOf(before);
    expect(posBefore - posAfter).toBe(61);

    const between = order.slice(posAfter + 1, posBefore);
    expect(between).toEqual([...inserted].reverse());

    // And the untouched neighbours are still where they were.
    expect(rows[posAfter]?.slug).toBe('INT. ROOM 11 - DAY');
    expect(rows[posBefore]?.slug).toBe('INT. ROOM 12 - DAY');
  });

  it('left the surrounding scenes in their original relative order', async () => {
    const rows = await withOrg(app.db, ORG, async (tx) =>
      tx.execute<{ slug: string }>(sql`
        select slug from scenes
        where script_id = ${scriptId}::uuid and origin = 'parsed'
        order by order_key`));
    expect(rows.map((r) => r.slug)).toEqual(
      Array.from({ length: 20 }, (_, i) => `INT. ROOM ${i} - DAY`),
    );
  });

  it('a plain duplicate key is still rejected at the statement', async () => {
    // The rebalance defers the constraint for one transaction. Every other path
    // must still fail loudly, or the backstop is gone.
    const key = await withOrg(app.db, ORG, async (tx) => {
      const rows = await tx.execute<{ order_key: string }>(
        sql`select order_key from scenes where id = ${sceneIds[0] as string}::uuid`);
      return rows[0]?.order_key as string;
    });
    let caught: unknown;
    try {
      await withOrg(app.db, ORG, async (tx) => {
        await tx.execute(sql`
          insert into scenes (
            org_id, project_id, script_id, scene_index, order_key, fingerprint,
            slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
          )
          select ${ORG}::uuid, project_id, script_id, 9999, ${key}::numeric, 'dup', 'dup', 0,
                 'INT. DUPLICATE - DAY', array['DUPLICATE']::text[], 'x', 'slug.intext.v1'
          from scenes where id = ${sceneIds[0] as string}::uuid`);
      });
    } catch (error) {
      caught = error;
    }
    const chain: string[] = [];
    for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) {
      chain.push(e.message);
    }
    expect(chain.some((m) => /duplicate key|scenes_script_order_key/i.test(m)), chain.join(' <- '))
      .toBe(true);
  });
});
