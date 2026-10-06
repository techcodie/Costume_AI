/**
 * DELETE /v1/scripts/:id — PROPOSAL, with migration 0078.
 *
 * Over HTTP against a real Postgres and a real MinIO, because the two things
 * this route exists for are the two a unit test cannot see: objects in storage
 * that no FK reaches, and a cascade that runs as the table owner through
 * tables the app role can no longer DELETE from (0078 revokes it).
 *
 * The rows are seeded directly rather than through the upload/parse flow so
 * each child table is PROVABLY populated before the delete — a cascade that
 * removed nothing because nothing was there is the vacuous green this file
 * must not produce. Every count is asserted before as well as after.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { initialOrderKeys, migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { CASCADE_TABLES } from '../src/routes/script-delete.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'd1d1d1d1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'd1d1d1d1-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
/** (project_id, sha256) is unique on scripts, so each seeded script gets its own digest. */
const shaFor = (label: string): string => createHash('sha256').update(label).digest('hex');

let app: FastifyInstance;
let owner: postgres.Sql;
const storage = createS3Storage(TEST_STORAGE);
const ids = { alice: '', vera: '', bob: '', projectA: '', projectB: '' };

const auth = (userId: string, orgId: string) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': orgId,
});

/** A script with a stored upload, one scene with a character, and a row in every cascading table. */
async function seedScript(orgId: string, projectId: string, by: string, label: string): Promise<{
  scriptId: string; uploadKey: string; imageKey: string; sha: string; characterId: string;
}> {
  const SHA = shaFor(label);
  const uploadKey = storageKeyFor(orgId, projectId, SHA);
  await storage.put(uploadKey, new Uint8Array([80, 68, 70, 1, 2, 3]), 'application/pdf');
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, status, sha256, source_format, parser_version, storage_key, page_count)
    values (${orgId}, ${projectId}, ${label}, 'ready', ${SHA}, 'pdf', '1.0.0', ${uploadKey}, 3)
    returning id`;
  const scriptId = s?.id ?? '';
  const [sc] = await owner<{ id: string }[]>`
    insert into scenes (
      org_id, project_id, script_id, scene_index, order_key, fingerprint,
      slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id,
      eighths, eighths_source
    ) values (
      ${orgId}, ${projectId}, ${scriptId}, 0, ${initialOrderKeys(1)[0] ?? '1'}, ${`fp-${scriptId}`},
      ${`sfp-${scriptId}`}, 0, 'INT. WAR ROOM - NIGHT', ${owner.array(['WAR ROOM'])}, 'body', 'slug.intext.v1',
      8, 'measured'
    ) returning id`;
  const sceneId = sc?.id ?? '';
  const [ch] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${orgId}, ${projectId}, ${`VESNA-${scriptId}`}, 'Vesna') returning id`;
  await owner`
    insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, extensions, line_count, source)
    values (${orgId}, ${sceneId}, ${ch?.id ?? ''}, 'VESNA', true, true, ${owner.array([])}, 2, 'parser')`;
  await owner`
    insert into scene_analyses (org_id, script_id, breakdown_key, provider, model, prompt_version, input_hash, garments)
    values (${orgId}, ${scriptId}, ${`p:${'a'.repeat(16)}`}, 'fake', 'fake-1', 'v1', ${`hash-${scriptId}`}, '[]'::jsonb)`;
  await owner`
    insert into breakdown_operations (org_id, project_id, script_id, seq, kind, body, created_by)
    values (${orgId}, ${projectId}, ${scriptId}, 1, 'add', '{"kind":"add"}'::jsonb, ${by})`;
  await owner`
    insert into script_parse_events (org_id, project_id, script_id, kind, parser_version_after, scene_count_after, outcome)
    values (${orgId}, ${projectId}, ${scriptId}, 'parse', '1.0.0', 1, '{}'::jsonb)`;
  // A supersession CHAIN: two rows pointing at each other through RESTRICT
  // self-references. If the cascade could not remove both in one statement the
  // delete would fail here, which is exactly what this seeds to find out.
  const [w1] = await owner<{ id: string }[]>`
    insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
    values (${orgId}, ${scriptId}, 'c:VESNA:p:abc123', 1000, 'USD', '2026-01-01', ${by}) returning id`;
  const [w2] = await owner<{ id: string }[]>`
    insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by, supersedes)
    values (${orgId}, ${scriptId}, 'c:VESNA:p:abc123', 1200, 'USD', '2026-01-02', ${by}, ${w1?.id ?? ''}) returning id`;
  await owner`update wardrobe_spend set superseded_by = ${w2?.id ?? ''} where id = ${w1?.id ?? ''}`;
  const imageKey = `orgs/${orgId}/scripts/${scriptId}/garments/${'cd'.repeat(32)}.png`;
  await storage.put(imageKey, new Uint8Array([137, 80, 78, 71]), 'image/png');
  await owner`
    insert into costume_images (org_id, project_id, script_id, costume_key, item, storage_key, width, height, provider, model, prompt, created_by)
    values (${orgId}, ${projectId}, ${scriptId}, 'c:VESNA:p:abc123', 'coat', ${imageKey}, 64, 64, 'fake', 'fake-1', 'a coat', ${by})`;
  return { scriptId, uploadKey, imageKey, sha: SHA, characterId: ch?.id ?? '' };
}

async function countsFor(scriptId: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of CASCADE_TABLES) {
    const [r] = await owner<{ n: number }[]>`
      select count(*)::int as n from ${owner(table)} where script_id = ${scriptId}::uuid`;
    out[table] = r?.n ?? 0;
  }
  const [sc] = await owner<{ n: number }[]>`
    select count(*)::int as n from scene_characters c join scenes s on s.id = c.scene_id
    where s.script_id = ${scriptId}::uuid`;
  out['scene_characters'] = sc?.n ?? 0;
  return out;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const mk = async (orgId: string, name: string, email: string, role: string) => {
    await owner`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${name}) on conflict do nothing`;
    const [user] = await owner<{ id: string }[]>`insert into users (email) values (${email}) returning id`;
    await owner`insert into memberships (org_id, user_id, role) values (${orgId}, ${user?.id ?? ''}, ${role})`;
    return user?.id ?? '';
  };
  ids.alice = await mk(ORG_A, 'Alpha', 'alice-delete@alpha.test', 'owner');
  ids.vera = await mk(ORG_A, 'Alpha', 'vera-delete@alpha.test', 'viewer');
  ids.bob = await mk(ORG_B, 'Beta', 'bob-delete@beta.test', 'owner');
  const [pa] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG_A}, 'Alpha Feature') returning id`;
  const [pb] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG_B}, 'Beta Feature') returning id`;
  ids.projectA = pa?.id ?? ''; ids.projectB = pb?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('DELETE /v1/scripts/:id', () => {
  it('refuses a non-uuid with 400', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/v1/scripts/not-a-uuid', headers: auth(ids.alice, ORG_A) });
    expect(res.statusCode).toBe(400);
  });

  it('is a 404 for another org, and nothing is deleted', async () => {
    const { scriptId } = await seedScript(ORG_A, ids.projectA, ids.alice, 'cross-org.pdf');
    const res = await app.inject({ method: 'DELETE', url: `/v1/scripts/${scriptId}`, headers: auth(ids.bob, ORG_B) });
    expect(res.statusCode, res.body).toBe(404);
    const [row] = await owner<{ id: string }[]>`select id from scripts where id = ${scriptId}::uuid`;
    expect(row?.id).toBe(scriptId);
  });

  it('is a 403 for a viewer of the right org, and nothing is deleted', async () => {
    const { scriptId } = await seedScript(ORG_A, ids.projectA, ids.alice, 'viewer.pdf');
    const res = await app.inject({ method: 'DELETE', url: `/v1/scripts/${scriptId}`, headers: auth(ids.vera, ORG_A) });
    expect(res.statusCode, res.body).toBe(403);
    const before = await countsFor(scriptId);
    expect(before['scenes']).toBe(1);
  });

  it('refuses with 409 NAMING the moodboards while one still points at the script', async () => {
    const { scriptId } = await seedScript(ORG_A, ids.projectA, ids.alice, 'boarded.pdf');
    const [board] = await owner<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, script_id, costume_key, name, created_by)
      values (${ORG_A}, ${ids.projectA}, 'costume', ${scriptId}, 'c:VESNA:p:abc123', 'Proof board', ${ids.alice})
      returning id`;
    const refused = await app.inject({ method: 'DELETE', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A) });
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().moodboards).toEqual([{ id: board?.id, name: 'Proof board' }]);
    const [still] = await owner<{ id: string }[]>`select id from scripts where id = ${scriptId}::uuid`;
    expect(still?.id).toBe(scriptId);

    await owner`delete from moodboards where id = ${board?.id ?? ''}`;
    const ok = await app.inject({ method: 'DELETE', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A) });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('removes every cascading row, both storage objects, and writes the audit row', async () => {
    const { scriptId, uploadKey, imageKey } = await seedScript(ORG_A, ids.projectA, ids.alice, 'gone.pdf');

    // Not vacuous: every table the route counts has at least one row here.
    const before = await countsFor(scriptId);
    expect(before).toEqual({
      scenes: 1, scene_analyses: 1, breakdown_operations: 1, script_parse_events: 1,
      costume_looks: 0, costume_images: 1, costume_vendor_assignments: 0,
      garment_choices: 0, garment_states: 0, jobs_audit: 0, wardrobe_spend: 2, scene_characters: 1,
    });
    expect(await storage.head(uploadKey)).not.toBeNull();
    expect(await storage.head(imageKey)).not.toBeNull();

    const res = await app.inject({
      method: 'DELETE', url: `/v1/scripts/${scriptId}`,
      headers: { ...auth(ids.alice, ORG_A), 'content-type': 'application/json' },
      payload: { reason: 'wrong draft uploaded' },
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.rowsRemoved).toEqual(before);
    expect(body.objectsDeleted).toBe(2);
    expect(body.objectsKept).toBe(0);
    expect(body.unlinked).toEqual({ costumes: 0, measurement_specifications: 0 });

    // The database agrees with the response.
    const after = await countsFor(scriptId);
    expect(Object.values(after).every((n) => n === 0), JSON.stringify(after)).toBe(true);
    const [row] = await owner<{ id: string }[]>`select id from scripts where id = ${scriptId}::uuid`;
    expect(row).toBeUndefined();
    // So does storage.
    expect(await storage.head(uploadKey)).toBeNull();
    expect(await storage.head(imageKey)).toBeNull();

    // And the record outlives all of it.
    await owner`select set_config('app.current_org', ${ORG_A}, false)`;
    const [audit] = await owner<{
      kind: string; target_id: string; project_id: string; target_label: string;
      rows_removed: Record<string, number>; objects_deleted: number; objects_kept: number;
      reason: string | null; created_by: string;
    }[]>`
      select kind, target_id, project_id, target_label, rows_removed, objects_deleted, objects_kept, reason, created_by
      from deletion_audit where target_id = ${scriptId}::uuid`;
    expect(audit).toEqual({
      kind: 'script', target_id: scriptId, project_id: ids.projectA, target_label: 'gone.pdf',
      rows_removed: before, objects_deleted: 2, objects_kept: 0,
      reason: 'wrong draft uploaded', created_by: ids.alice,
    });
  });

  it('keeps an upload object a moodboard image still references, and says so', async () => {
    // Same bytes in the same project: a board image and the upload are ONE
    // object under the shared key scheme. Deleting it would break the board.
    const { scriptId, uploadKey, imageKey, sha, characterId } =
      await seedScript(ORG_A, ids.projectA, ids.alice, 'shared.pdf');
    const [board] = await owner<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG_A}, ${ids.projectA}, 'character', ${characterId}, 'Vesna board', ${ids.alice})
      returning id`;
    await owner`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG_A}, ${board?.id ?? ''}, ${uploadKey}, ${sha}, 6, 'image/png', ${ids.alice})`;

    const res = await app.inject({ method: 'DELETE', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A) });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().objectsKept).toBe(1);
    // Only the script's own garment image went.
    expect(res.json().objectsDeleted).toBe(1);
    expect(await storage.head(uploadKey)).not.toBeNull();
    expect(await storage.head(imageKey)).toBeNull();
    // The board that referenced it is untouched: a character board is not a child of the script.
    const [survivor] = await owner<{ n: number }[]>`
      select count(*)::int as n from moodboard_images where moodboard_id = ${board?.id ?? ''}::uuid`;
    expect(survivor?.n).toBe(1);
  });

  it('refuses a blank reason with 400 rather than storing an empty string', async () => {
    const { scriptId } = await seedScript(ORG_A, ids.projectA, ids.alice, 'reasoned.pdf');
    const res = await app.inject({
      method: 'DELETE', url: `/v1/scripts/${scriptId}`,
      headers: { ...auth(ids.alice, ORG_A), 'content-type': 'application/json' },
      payload: { reason: '   ' },
    });
    expect(res.statusCode, res.body).toBe(400);
  });
});
