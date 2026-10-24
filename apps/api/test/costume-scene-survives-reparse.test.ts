/**
 * A COSTUME'S SCENE LINK MUST SURVIVE A RE-PARSE — the fourth sighting.
 *
 * `costumes.scene_id` was a bare `scenes.id` uuid with `ON DELETE SET NULL`,
 * and `reparse.ts` deletes every `scenes` row for a script before reinserting
 * the new parse. So the FK fired on every re-parse and the link went null —
 * silently, and indistinguishably from a costume nobody ever linked a scene to.
 *
 * This file mirrors `measurement-spec-scene-survives-reparse.test.ts`, which
 * covers the third sighting on another table; 0075 is 0070's fix applied here.
 *
 * ── WHAT IS ASSERTED, AND WHY IT IS THIS ──
 *
 * CLAUDE.md: a fix that removes a defect is verified by WHAT BECAME IMPOSSIBLE,
 * not by what became faster or by the mechanism looking right. So this
 * re-parses FOR REAL and then asks the API for the costume. Before 0075 the
 * link is gone at that point, with nothing anywhere recording that it ever
 * existed. After it, the costume still names its scene.
 *
 * A test that checked `scene_key` was populated on creation would pass against
 * the broken version too — the bug is not in the write, it is in what survives
 * the delete.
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
const ORG = '7ce4e5ce-4e5c-4e5c-8e5c-4e5ce4e5ce47';
const EMAIL = 'costume-reparse@test';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
let characterId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Reparse Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'SCRIPT-A') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'costume-reparse-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe("a costume's scene link survives a re-parse", () => {
  it('KEEPS the scene across a re-parse — the whole bug', async () => {
    /*
     * A character who actually appears in a scene, found through the API's own
     * roster rather than seeded here: the costume route checks the appearance
     * through `scene_characters`, so an invented pairing would be refused for
     * the wrong reason and the test would prove nothing.
     */
    const roster = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/characters`, headers: auth(),
    });
    expect(roster.statusCode, roster.body).toBe(200);
    const people = (roster.json() as { characters: { id: string }[] }).characters;
    expect(people.length, 'need a character to dress').toBeGreaterThan(0);

    /*
     * The character's own detail carries the appearances, and the pairing is
     * taken from there rather than assembled here: the costume route checks
     * the appearance through `scene_characters`, so an invented pairing would
     * be refused for the wrong reason and the test would prove nothing.
     *
     * Matched on having an appearance, not on being first in the roster.
     */
    let sceneId: string | undefined;
    for (const person of people) {
      const detail = await app.inject({
        method: 'GET', url: `/v1/characters/${person.id}?projectId=${projectId}`, headers: auth(),
      });
      expect(detail.statusCode, detail.body).toBe(200);
      const appearances = (detail.json() as {
        appearances: { sceneId: string }[];
      }).appearances;
      if (appearances.length > 0) {
        characterId = person.id;
        sceneId = appearances[0]?.sceneId;
        break;
      }
    }
    expect(characterId, 'need a character who appears in a scene').not.toBe('');
    expect(sceneId, 'need a scene the character is in').toBeDefined();
    if (sceneId === undefined) throw new Error('no scene to link');

    const costume = await app.inject({
      method: 'POST', url: `/v1/characters/${characterId}/costumes?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Court jacket', sceneId },
    });
    expect(costume.statusCode, costume.body).toBe(201);
    const costumeId = (costume.json() as { id: string }).id;
    expect((costume.json() as { sceneId: string | null }).sceneId,
      'the link must be set on creation').not.toBeNull();

    /*
     * THE DERIVED KEY IS WHAT IS STORED, not the uuid the caller sent. This is
     * the half that 0070's predecessor got wrong: it converted on the way out
     * and wrote the unconverted value back into the column beside it, which is
     * how the second sighting survived the first's repair.
     */
    const [stored] = await owner<{ scene_key: string | null }[]>`
      select scene_key from costumes where id = ${costumeId}::uuid`;
    expect(stored?.scene_key, 'a raw uuid was stored, not a derived key')
      .toMatch(/^p:[0-9a-f]{32}$/);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);
    const matched = reparse.json().matched as { unmatched: number };
    expect(matched.unmatched, 'the scene itself must have survived, unchanged').toBe(0);

    const after = await app.inject({
      method: 'GET', url: `/v1/costumes/${costumeId}?projectId=${projectId}`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);

    /*
     * BEFORE 0075 THIS IS IMPOSSIBLE: ON DELETE SET NULL emptied scene_id the
     * moment reparse.ts deleted the old scenes row, and the costume read back
     * as a character's general look.
     */
    expect((after.json() as { sceneId: string | null }).sceneId,
      'the scene link did not survive the re-parse').not.toBeNull();
  }, 180_000);

  /**
   * "NAMED A SCENE WE CAN NO LONGER NAME" IS NOT "NAMED NO SCENE".
   *
   * `u:<old value>` is what 0075's backfill writes for a link a re-parse had
   * already broken before the migration ran. It must read back as a non-null
   * link with nothing to resolve, never as a silent null — a costume that
   * reads as unlinked is a costume somebody re-links by hand, and the fact
   * that it once pointed somewhere is gone.
   */
  it('marks an unresolvable link rather than dropping it silently', async () => {
    const [row] = await owner<{ id: string }[]>`
      insert into costumes (org_id, project_id, character_id, scene_key, name, config)
      values (${ORG}, ${projectId}::uuid, ${characterId}::uuid,
              'u:3f2504e0-4f89-41d3-9a0c-0305e82c3301', 'Orphaned look', '{}'::jsonb)
      returning id`;
    const orphanId = row?.id ?? '';
    expect(orphanId, 'no orphaned costume to read back').not.toBe('');

    const read = await app.inject({
      method: 'GET', url: `/v1/costumes/${orphanId}?projectId=${projectId}`, headers: auth(),
    });
    expect(read.statusCode, read.body).toBe(200);
    const body = read.json() as { sceneId: string | null };
    expect(body.sceneId, 'an unresolvable link read back as no link at all').not.toBeNull();
    expect(body.sceneId, 'the mark itself must survive to the wire')
      .toMatch(/^u:/);
  }, 60_000);
});
