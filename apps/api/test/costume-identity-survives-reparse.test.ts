/**
 * A COSTUME'S IDENTITY MUST SURVIVE A RE-PARSE, AND ITS ITEMS MUST COME WITH IT.
 *
 * ── THE BUG, MEASURED ──
 *
 * `costume_key` is `c:CHARACTER:<hash of the scenes covered>`, and the scenes
 * covered were scene ROW UUIDS. A re-parse replaces the rows, so every costume
 * key changed and every stored look stopped matching anything. On the dev
 * database after one re-parse: 110 current looks for one script, 56 derived
 * costumes, intersection ZERO. Across both scripts, 8,979 extracted garment
 * items and $0.4408 of provider spend became unreachable — and unrecoverable,
 * since the old rows are gone and no old-to-new mapping was ever persisted.
 *
 * This is migration 0021's bug in the table 0021 did not touch, and the API's
 * own re-parse response asserted the opposite: "costume looks — keyed on the
 * script, not on scene rows, so a re-parse does not touch them."
 *
 * ── WHAT THIS ASSERTS, AND WHY IT IS SHAPED THIS WAY ──
 *
 * The standing equality is between what the database holds and what the table
 * shows, asserted ACROSS a real re-parse — because that is the only operation
 * that breaks it, and a test that never re-parses would pass against the bug
 * for ever. Same standing as the header-vs-contact-sheet and cast-vs-summary
 * assertions.
 *
 * The counts are also asserted to be NON-ZERO before the re-parse. Without that
 * guard, "0 before and 0 after" satisfies equality perfectly while describing a
 * table that shows nothing.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c05c0c05-c05c-4c05-8c05-c05cc05cc05c';
const EMAIL = 'wardrobe@test';

const STORAGE: StorageConfig = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  region: 'us-east-1',
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

interface Snapshot {
  /** Derived costume keys, in order. */
  keys: string[];
  /** Total garment items the API attaches across every costume. */
  items: number;
  /** Per costume, so a partial loss is visible rather than averaged away. */
  byKey: Map<string, number>;
}

async function budgetSnapshot(): Promise<Snapshot> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/budget`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  const body = response.json() as {
    costumes: { id: string; garments: unknown[] }[];
  };
  const byKey = new Map(body.costumes.map((c) => [c.id, (c.garments ?? []).length]));
  return {
    keys: body.costumes.map((c) => c.id),
    items: [...byKey.values()].reduce((n, v) => n + v, 0),
    byKey,
  };
}

/** What the DATABASE holds, independent of any derivation. */
async function storedItems(): Promise<{ looks: number; items: number }> {
  const [row] = await owner<{ looks: string; items: string }[]>`
    select count(*)::text as looks,
           coalesce(sum(jsonb_array_length(coalesce(items, '[]'::jsonb))), 0)::text as items
    from costume_looks
    where script_id = ${scriptId}::uuid and is_current`;
  return { looks: Number(row?.looks ?? 0), items: Number(row?.items ?? 0) };
}

/**
 * Row uuids from the API, as the DERIVED keys the column now stores.
 *
 * `/budget` reports `sceneRowIds` as row uuids because that is what the UI looks
 * a scene up by inside the request that derived them. The COLUMN refuses them:
 * a re-parse replaces every scene row, and this fixture used to write the very
 * identifier whose staleness the rest of the file is about.
 *
 * Converted here rather than loosened there. A fixture that models the bug is
 * a fixture that stops the constraint from ever failing a real write.
 */
async function derivedKeysFor(sceneRowIds: readonly string[]): Promise<string[]> {
  const rows = await owner<{ id: string; fingerprint: string }[]>`
    select id::text, fingerprint from scenes where script_id = ${scriptId}::uuid`;
  const byId = new Map(rows.map((r) => [r.id, r.fingerprint]));
  return sceneRowIds.map((k) => {
    const fingerprint = byId.get(k);
    // Loud, not lenient: a key that does not resolve means the fixture is
    // seeding work against scenes that are not there.
    if (fingerprint === undefined) throw new Error(`scene ${k} not found for the fixture`);
    return `p:${fingerprint}`;
  });
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Wardrobe Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Wardrobe') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
  });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'wardrobe-1' },
    payload: { storageKey, sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  /*
   * LOOKS ARE SEEDED DIRECTLY, and the fake provider is the reason: it is
   * refused for look extraction on purpose — it writes empty outfits, which
   * would replace real ones and drop those costumes from the total silently.
   * That refusal is correct and stays.
   *
   * So the rows are written against the keys THE API ITSELF REPORTS, read out
   * of /budget a line above. Nothing here recomputes a key, which is what
   * keeps the assertions non-circular: the API names its costumes, the
   * database stores work against those names, and the question is whether the
   * two still agree after a re-parse.
   */
  const first = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/budget`, headers: auth(),
  });
  expect(first.statusCode, first.body).toBe(200);
  const initial = (first.json() as {
    costumes: { id: string; character: string; sceneRowIds: string[] }[];
  }).costumes;
  expect(initial.length, 'no costumes derived — nothing to attach looks to')
    .toBeGreaterThan(0);

  for (const [i, costume] of initial.entries()) {
    // Two items each, so a partial loss is arithmetically distinguishable
    // from a total one.
    const items = [
      { item: `garment ${i}a`, layer: 'outer', worn: true },
      { item: `garment ${i}b`, layer: 'base', worn: true },
    ];
    await owner`
      insert into costume_looks (
        org_id, script_id, costume_key, "character", scene_keys, items,
        provider, model, prompt_version, status, is_current
      ) values (
        ${ORG}, ${scriptId}::uuid, ${costume.id}, ${costume.character},
        ${owner.array(await derivedKeysFor(costume.sceneRowIds))}, ${owner.json(items)},
        'seeded', 'seeded-1', 'look-v5', 'ok', true
      )`;
  }
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('costume identity survives a re-parse', () => {
  it('the table shows what the database holds — before any re-parse', async () => {
    const shown = await budgetSnapshot();
    const held = await storedItems();

    /*
     * THE NON-VACUITY GUARD, and it is the assertion that gives the rest
     * meaning. Zero attached and zero stored is a passing equality over an
     * empty table, which is exactly the state this test exists to reject.
     */
    expect(held.looks, 'no looks were stored — the run below proves nothing').toBeGreaterThan(0);
    expect(held.items, 'looks were stored but hold no items').toBeGreaterThan(0);

    expect(
      shown.items,
      `the table shows ${shown.items} items; the database holds ${held.items} `
      + `across ${held.looks} current looks`,
    ).toBe(held.items);
  });

  it('KEEPS them across a re-parse — the whole bug', async () => {
    const before = await budgetSnapshot();
    const heldBefore = await storedItems();
    expect(before.items, 'nothing attached before, so nothing can be lost').toBeGreaterThan(0);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);
    const matched = reparse.json().matched as { byFingerprint: number; unmatched: number };
    expect(matched.unmatched, 'the scenes themselves must have survived').toBe(0);

    const after = await budgetSnapshot();
    const heldAfter = await storedItems();

    // The looks are untouched in the database. If this fails the problem is a
    // deletion, not a keying problem, and the diagnosis below would mislead.
    expect(heldAfter.items, 'a re-parse must not DELETE looks').toBe(heldBefore.items);

    expect(
      after.keys,
      'costume identity moved: the span is the same scenes, so the key must be the same',
    ).toEqual(before.keys);

    expect(
      after.items,
      `${before.items} items attached before the re-parse and ${after.items} after; `
      + `the database still holds ${heldAfter.items}`,
    ).toBe(before.items);
  }, 180_000);

  it('every current look attaches to a derived costume', async () => {
    /*
     * The invariant behind both assertions above, stated once directly. An
     * orphaned look is not a smaller number — it is paid-for work that no
     * screen can reach, and it is invisible in any total that only sums what
     * IS attached.
     */
    const shown = await budgetSnapshot();
    const stored = await owner<{ costume_key: string }[]>`
      select costume_key from costume_looks
      where script_id = ${scriptId}::uuid and is_current`;
    expect(stored.length).toBeGreaterThan(0);

    const derived = new Set(shown.keys);
    const orphaned = stored.map((r) => r.costume_key).filter((k) => !derived.has(k));
    expect(
      orphaned,
      `${orphaned.length} of ${stored.length} looks match no derived costume`,
    ).toEqual([]);
  });

  /*
   * THE RE-PARSE RESPONSE'S OWN CLAIMS, HELD END TO END.
   *
   * One entry in its `notChecked` list asserted a safety property that was
   * never true — "costume looks are keyed on the script, not on scene rows" —
   * and it was stated in the exact place a user goes to find out what an
   * operation might damage.
   *
   * The two claims that remained were not false. They were covered at UNIT
   * level and unheld at the level the claim is made, which is how the false
   * one got there: a file in the habit of asserting properties tested
   * somewhere else, or nowhere, and the difference invisible in the sentence.
   */
  it('holds `every entry in the log was replayed` — the response says so', async () => {
    const scenes = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=5`, headers: auth(),
    });
    expect(scenes.statusCode, scenes.body).toBe(200);
    const list = (scenes.json() as { scenes: { id: string }[] }).scenes;
    expect(list.length, 'need two adjacent scenes to merge').toBeGreaterThanOrEqual(2);

    const merge = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations`, headers: auth(),
      payload: { kind: 'merge', sceneIds: [list[0]?.id, list[1]?.id] },
    });
    expect(merge.statusCode, merge.body).toBeLessThan(300);

    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/operations`, headers: auth(),
    });
    const logged = (before.json() as { operations: unknown[] }).operations.length;
    expect(logged, 'the log must hold the merge, or the claim is vacuous here')
      .toBeGreaterThan(0);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);
    const body = reparse.json() as {
      conflicts?: unknown[]; checked: { operations: string };
    };

    // The response makes the claim in words; this is the claim in assertions.
    expect(body.checked.operations).toContain('every entry in the log was replayed');
    expect(
      body.conflicts ?? [],
      'the same script re-parsed to the same scenes, so nothing can fail to reapply',
    ).toEqual([]);

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/operations`, headers: auth(),
    });
    expect(
      (after.json() as { operations: unknown[] }).operations.length,
      'a replayed log keeps every entry — a shorter one is work that vanished',
    ).toBe(logged);
  }, 180_000);

  it('holds `m: keys are derived and survive a re-parse`', async () => {
    /*
     * `breakdownKeyOf` claims all three key forms survive. 0021 made that true
     * for `p:` and proved it. `m:` had no end-to-end assertion — and `m:` is
     * the form a director's own merge depends on.
     */
    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500`, headers: auth(),
    });
    const merged = (before.json() as { scenes: { id: string; isMerged: boolean }[] })
      .scenes.filter((s) => s.isMerged).map((s) => s.id);
    expect(merged.length, 'the merge above must have produced a merged scene').toBeGreaterThan(0);
    expect(merged.every((id) => id.startsWith('m:')), `not m: keys: ${merged.join(',')}`)
      .toBe(true);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500`, headers: auth(),
    });
    expect(
      (after.json() as { scenes: { id: string; isMerged: boolean }[] })
        .scenes.filter((s) => s.isMerged).map((s) => s.id),
      'a merged scene keeps its identity, or every client reference to it breaks',
    ).toEqual(merged);
  }, 180_000);

});
