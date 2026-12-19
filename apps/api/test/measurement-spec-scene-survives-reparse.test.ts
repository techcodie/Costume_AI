/**
 * A MEASUREMENT SPECIFICATION'S SCENE LINK MUST SURVIVE A RE-PARSE.
 *
 * ── THE BUG ──
 *
 * `measurement_specifications.scene_id` was a bare `scenes.id` uuid,
 * `ON DELETE SET NULL` (migration 0054). `reparse.ts` deletes every `scenes`
 * row for a script and reinserts the new parse in the SAME transaction, so
 * the FK fired on every re-parse and the link went null — silently, and
 * indistinguishable from a specification nobody ever linked a scene to.
 *
 * This is the third sighting of exactly the defect CLAUDE.md's "NEVER STORE
 * A REFERENCE TO A ROW THAT CAN BE REGENERATED" rule names. The first two —
 * `costume_looks.costume_key` and its sibling `scene_keys` — are the subject
 * of `costume-identity-survives-reparse.test.ts`, which this file mirrors on
 * purpose: same shape of bug, same shape of proof.
 *
 * ── THE FIX, AND WHAT THIS ASSERTS ──
 *
 * `scene_key` stores the derived `p:<fingerprint>` identity instead — the
 * same scheme `scene_analyses.breakdown_key` and `costume_looks` already use.
 * The standing claim is that a specification's scene link resolves to the
 * SAME scene across a re-parse. Before this fix that is impossible; after
 * it, it must hold — so this test re-parses for real rather than asserting
 * anything about timing or speed, which is the distinction CLAUDE.md's "A FIX
 * THAT REMOVES A RACE" rule makes for a different bug and applies here too:
 * the question is what became impossible, not what got faster.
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
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '5ce4e5ce-4e5c-4e5c-8e5c-4e5ce4e5ce4e';
const EMAIL = 'fitting@test';

const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Fitting Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Fitting') returning id`;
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
  const { url } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'fitting-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe("a measurement specification's scene link survives a re-parse", () => {
  it('KEEPS the scene across a re-parse — the whole bug', async () => {
    const scenes = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=5&projectId=${projectId}`, headers: auth(),
    });
    expect(scenes.statusCode, scenes.body).toBe(200);
    const list = (scenes.json() as { scenes: { id: string; slug: string }[] }).scenes;
    expect(list.length, 'need at least one scene to link').toBeGreaterThan(0);
    const target = list[0];
    if (target === undefined) throw new Error('no scene to link');

    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/measurement-specifications`,
      headers: auth(),
      payload: { name: 'Field jacket', sizeLabels: ['M'], baseSizeLabel: 'M', sceneId: target.id },
    });
    expect(created.statusCode, created.body).toBe(201);
    const createdBody = created.json() as { id: string; sceneId: string | null };
    const specId = createdBody.id;
    expect(createdBody.sceneId, 'the link must be set on creation').not.toBeNull();

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);
    const matched = reparse.json().matched as { byFingerprint: number; unmatched: number };
    expect(matched.unmatched, 'the scene itself must have survived, unchanged').toBe(0);

    const after = await app.inject({
      method: 'GET', url: `/v1/measurement-specifications/${specId}?projectId=${projectId}`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);
    const spec = after.json() as { sceneId: string | null; sceneSlug: string | null };

    // BEFORE THE FIX THIS IS IMPOSSIBLE: scene_id was nulled by ON DELETE SET
    // NULL the moment reparse.ts deleted the old scene row.
    expect(spec.sceneId, 'the scene link must survive the re-parse').not.toBeNull();
    expect(spec.sceneSlug, 'the slug must still resolve through the derived key').toBe(target.slug);
  }, 180_000);

  it('marks an unresolvable link rather than dropping it silently', async () => {
    /*
     * A specification whose scene_key cannot be resolved to any current scene
     * — the state 0070's backfill produces for a pre-existing broken link,
     * and the state any future re-parse produces for a link made against a
     * scene that a later edit removed. "Named a scene we can no longer name"
     * must not read back the same as "named no scene": the first still shows
     * a non-null sceneId with nothing to display for it, never a silent null.
     */
    const [row] = await owner<{ id: string }[]>`
      insert into measurement_specifications
        (org_id, project_id, name, size_labels, base_size_label, scene_key)
      values (${ORG}, ${projectId}::uuid, 'Orphaned', ${owner.array(['M'])}, 'M',
              'u:00000000-0000-0000-0000-000000000000')
      returning id`;
    const specId = row?.id ?? '';
    expect(specId).not.toBe('');

    const after = await app.inject({
      method: 'GET', url: `/v1/measurement-specifications/${specId}?projectId=${projectId}`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);
    const spec = after.json() as { sceneId: string | null; sceneSlug: string | null };
    expect(spec.sceneId, 'an orphaned link is not the same fact as no link').not.toBeNull();
    expect(spec.sceneSlug, 'nothing can resolve an unresolvable marker back to a scene')
      .toBeNull();
  });

  /**
   * A SECOND UPLOAD REPEATS THE SCENE'S FINGERPRINT. IT MUST NOT REPEAT THE SPECIFICATION.
   *
   * Every upload is a new draft, and a fingerprint is the scene's content, so a
   * revised draft carries the same `p:` key for every scene that did not
   * change. The list joined `scenes` on that key with nothing else, and so
   * returned the specification once per copy: two rows with one id, and an
   * inflated count on the page. Counted by id, because the defect is a row
   * that is in the list twice.
   */
  it('lists a specification once when a second upload repeats its scene', async () => {
    const scenes = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=5&projectId=${projectId}`, headers: auth(),
    });
    expect(scenes.statusCode, scenes.body).toBe(200);
    const list = (scenes.json() as { scenes: { id: string; slug: string }[] }).scenes;
    expect(list.length, 'need at least one scene to link').toBeGreaterThan(0);
    const target = list[0];
    if (target === undefined) throw new Error('no scene to link');

    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/measurement-specifications`,
      headers: auth(),
      payload: { name: 'Greatcoat', sizeLabels: ['M'], baseSizeLabel: 'M', sceneId: target.id },
    });
    expect(created.statusCode, created.body).toBe(201);
    const specId = (created.json() as { id: string }).id;

    /* A second draft of the same production, in which this scene did not
       change: same content, so the same fingerprint, in a new row. */
    const [second] = await owner<{ id: string }[]>`
      insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version)
      values (${ORG}, ${projectId}::uuid, 'SCRIPT-A-draft-2.pdf',
              ${createHash('sha256').update('second draft').digest('hex')}, 'pdf', 'test')
      returning id`;
    const secondId = second?.id ?? '';
    expect(secondId, 'no second draft to repeat the scene in').not.toBe('');
    const copied = await owner`
      insert into scenes (
        org_id, project_id, script_id, scene_index, order_key, fingerprint,
        slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
      )
      select org_id, project_id, ${secondId}::uuid, scene_index, order_key, fingerprint,
             slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
      from scenes where id = ${target.id}::uuid`;
    expect(copied.count, 'the scene was not repeated in the second draft').toBe(1);

    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/measurement-specifications`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const mine = (listed.json() as { specifications: { id: string; sceneSlug: string | null }[] })
      .specifications.filter((sp) => sp.id === specId);
    /* BEFORE THE FIX: two rows with this id. */
    expect(mine, 'the specification is listed once per copy of its scene').toHaveLength(1);
    expect(mine[0]?.sceneSlug, 'the scene still resolves').toBe(target.slug);

    const one = await app.inject({
      method: 'GET', url: `/v1/measurement-specifications/${specId}?projectId=${projectId}`, headers: auth(),
    });
    expect(one.statusCode, one.body).toBe(200);
    expect((one.json() as { sceneSlug: string | null }).sceneSlug).toBe(target.slug);
  });
});
