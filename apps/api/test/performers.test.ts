/**
 * ACTORS AND FAMILIES — the directory, the cast link, the copy, the analytics.
 *
 * PROPOSAL. `apps/api/**` is Ritik's area. Migration 0091.
 *
 * Five claims:
 *
 *   1. An actor and a family are things a PERSON created; nothing here is
 *      invented, and two families one letter-case apart are refused.
 *   2. Copying saved sizes onto a character moves every column and records
 *      where they came from; an edit afterwards is reported as one.
 *   3. One organisation cannot see, cast or copy another's actors.
 *   4. The cast link SURVIVES A RE-PARSE — asserted across a real one, because
 *      that is the only operation that breaks this class of reference.
 *   5. Analytics carries its denominator and refuses to chart fewer than three
 *      values; every band set accounts for every value it was given.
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
import { bandsOf, busiestOf } from '../src/routes/performers.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER_ORG = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let otherProjectId = '';
let scriptId = '';
/** The roster, read from the API — ids only, never positions. */
let characterIds: string[] = [];

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});
const otherAuth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: otherUserId })}`,
  'x-org-id': OTHER_ORG,
});

interface Performer {
  id: string;
  name: string;
  savedSizes: Record<string, unknown> | null;
  groups: { id: string; name: string }[];
  castAs: { characterId: string; projectId: string }[];
}
interface Family {
  id: string;
  name: string;
  members: { id: string; name: string }[];
  memberCount: number;
  productions: { projectId: string; projectTitle: string }[];
}
interface Casting {
  performer: { id: string; name: string } | null;
  copiedFrom: {
    performerId: string | null; performerName: string | null; copiedAt: string; editedSince: boolean;
  } | null;
}

async function newPerformer(name: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/v1/performers', headers: auth(), payload: { name } });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json().performer as Performer).id;
}

async function directory(headers = auth()): Promise<{ performers: Performer[]; families: Family[] }> {
  const r = await app.inject({ method: 'GET', url: '/v1/performers', headers });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as { performers: Performer[]; families: Family[] };
}

const character = (i: number): string => {
  const id = characterIds[i];
  if (id === undefined) throw new Error(`the fixture roster has no character ${i}`);
  return id;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  for (const [org, name] of [[ORG, 'Families Co'], [OTHER_ORG, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('families@test') returning id`;
  userId = user?.id ?? '';
  const [other] = await owner<{ id: string }[]>`
    insert into users (email) values ('elsewhere@test') returning id`;
  otherUserId = other?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role)
              values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Families') returning id`;
  projectId = project?.id ?? '';
  const [otherProject] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${OTHER_ORG}, 'Elsewhere') returning id`;
  otherProjectId = otherProject?.id ?? '';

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
    headers: { ...auth(), 'idempotency-key': 'families-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  const roster = await app.inject({
    method: 'GET', url: `/v1/projects/${projectId}/characters`, headers: auth(),
  });
  expect(roster.statusCode, roster.body).toBe(200);
  characterIds = (roster.json().characters as { id: string }[]).map((c) => c.id);
  expect(characterIds.length, 'the fixture needs at least three characters').toBeGreaterThanOrEqual(3);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the directory', () => {
  it('accepts an actor known only by name', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/performers', headers: auth(), payload: { name: '  Asha Rao ' },
    });
    expect(r.statusCode, r.body).toBe(201);
    const p = r.json().performer as Performer;
    expect(p.name).toBe('Asha Rao');
    expect(p.savedSizes).toBeNull();
    expect(p.castAs).toEqual([]);
  });

  it('refuses a blank name', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/performers', headers: auth(), payload: { name: '   ' },
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('name is required');
  });

  it('refuses an attribution field — the row is signed by whoever is signed in', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/performers', headers: auth(),
      payload: { name: 'Dev Malhotra', createdBy: otherUserId },
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('attribution is not an input');
  });

  it('saves sizes as a person typed them, in centimetres', async () => {
    const id = await newPerformer('Nadia Fern');
    const r = await app.inject({
      method: 'PUT', url: `/v1/performers/${id}/measurements`, headers: auth(),
      payload: { heightCm: 168.5, waistCm: '71', shoeSize: ' 7 UK ', preferredUnit: 'in' },
    });
    expect(r.statusCode, r.body).toBe(200);
    const saved = (r.json().performer as Performer).savedSizes;
    expect(saved?.['heightCm']).toBe(168.5);
    expect(saved?.['waistCm']).toBe(71);
    expect(saved?.['chestCm']).toBeNull();
    expect(saved?.['shoeSize']).toBe('7 UK');
    expect(saved?.['preferredUnit']).toBe('in');
  });

  it('refuses every bad field at once, naming each', async () => {
    const id = await newPerformer('Rory Banks');
    const r = await app.inject({
      method: 'PUT', url: `/v1/performers/${id}/measurements`, headers: auth(),
      payload: { heightCm: 'tall', chestCm: -3 },
    });
    expect(r.statusCode).toBe(400);
    const detail = r.json().detail as string[];
    expect(detail).toContain('heightCm must be a number');
    expect(detail).toContain('chestCm cannot be negative');
  });
});

describe('families', () => {
  it('creates a family, adds and removes an actor, and counts only real members', async () => {
    const a = await newPerformer('Imran Shah');
    const created = await app.inject({
      method: 'POST', url: '/v1/performer-groups', headers: auth(),
      payload: { name: 'Background pool A', description: 'Crowd scenes, recurring' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const family = created.json().family as Family;
    expect(family.memberCount).toBe(0);

    const added = await app.inject({
      method: 'PUT', url: `/v1/performer-groups/${family.id}/members/${a}`, headers: auth(),
    });
    expect(added.statusCode, added.body).toBe(200);
    expect((added.json().family as Family).members.map((m) => m.id)).toEqual([a]);

    // Adding twice is still one membership.
    const again = await app.inject({
      method: 'PUT', url: `/v1/performer-groups/${family.id}/members/${a}`, headers: auth(),
    });
    expect((again.json().family as Family).memberCount).toBe(1);

    const listed = (await directory()).performers.find((p) => p.id === a);
    expect(listed?.groups.map((g) => g.id)).toEqual([family.id]);

    const removed = await app.inject({
      method: 'DELETE', url: `/v1/performer-groups/${family.id}/members/${a}`, headers: auth(),
    });
    expect((removed.json().family as Family).memberCount).toBe(0);
  });

  it('refuses a second family one letter-case and some spaces apart', async () => {
    const first = await app.inject({
      method: 'POST', url: '/v1/performer-groups', headers: auth(), payload: { name: 'The Sharma family' },
    });
    expect(first.statusCode, first.body).toBe(201);
    const second = await app.inject({
      method: 'POST', url: '/v1/performer-groups', headers: auth(), payload: { name: '  the SHARMA family ' },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('a family with that name exists');
  });

  it('deleting a family leaves its actors and their sizes in place', async () => {
    const a = await newPerformer('Lena Okafor');
    const f = await app.inject({
      method: 'POST', url: '/v1/performer-groups', headers: auth(), payload: { name: 'Short-lived' },
    });
    const familyId = (f.json().family as Family).id;
    await app.inject({ method: 'PUT', url: `/v1/performer-groups/${familyId}/members/${a}`, headers: auth() });
    const del = await app.inject({ method: 'DELETE', url: `/v1/performer-groups/${familyId}`, headers: auth() });
    expect(del.statusCode).toBe(204);
    const after = await directory();
    expect(after.families.some((x) => x.id === familyId)).toBe(false);
    expect(after.performers.some((p) => p.id === a)).toBe(true);
  });
});

describe('casting and the copy', () => {
  let performerId = '';

  beforeAll(async () => {
    performerId = await newPerformer('Theo Varga');
    const r = await app.inject({
      method: 'PUT', url: `/v1/performers/${performerId}/measurements`, headers: auth(),
      payload: { heightCm: 181, chestCm: 98, waistCm: 82, hipsCm: 96, inseamCm: 81, shoeSize: '10 US' },
    });
    expect(r.statusCode, r.body).toBe(200);
  });

  it('refuses to copy before anybody is cast', async () => {
    const r = await app.inject({
      method: 'POST',
      url: `/v1/characters/${character(0)}/measurements/copy-from-performer?projectId=${projectId}`,
      headers: auth(),
    });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('no actor is cast');
  });

  it('casts an actor, and the family and the actor both name the production', async () => {
    const f = await app.inject({
      method: 'POST', url: '/v1/performer-groups', headers: auth(), payload: { name: 'Regular ensemble' },
    });
    const familyId = (f.json().family as Family).id;
    await app.inject({
      method: 'PUT', url: `/v1/performer-groups/${familyId}/members/${performerId}`, headers: auth(),
    });

    const r = await app.inject({
      method: 'PUT', url: `/v1/characters/${character(0)}/performer?projectId=${projectId}`,
      headers: auth(), payload: { performerId },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Casting).performer?.id).toBe(performerId);

    const d = await directory();
    expect(d.performers.find((p) => p.id === performerId)?.castAs.map((c) => c.characterId))
      .toEqual([character(0)]);
    expect(d.families.find((x) => x.id === familyId)?.productions.map((p) => p.projectId))
      .toEqual([projectId]);
  });

  it('copies every saved column and records where they came from', async () => {
    const r = await app.inject({
      method: 'POST',
      url: `/v1/characters/${character(0)}/measurements/copy-from-performer?projectId=${projectId}`,
      headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(200);
    const casting = r.json() as Casting;
    expect(casting.copiedFrom?.performerId).toBe(performerId);
    expect(casting.copiedFrom?.performerName).toBe('Theo Varga');
    expect(casting.copiedFrom?.editedSince).toBe(false);

    const m = await app.inject({
      method: 'GET', url: `/v1/characters/${character(0)}/measurements?projectId=${projectId}`,
      headers: auth(),
    });
    const sizes = m.json().measurements as Record<string, unknown>;
    expect(sizes['heightCm']).toBe(181);
    expect(sizes['chestCm']).toBe(98);
    expect(sizes['inseamCm']).toBe(81);
    expect(sizes['shoeSize']).toBe('10 US');
  });

  it('reports an edit made after the copy', async () => {
    const edit = await app.inject({
      method: 'PUT', url: `/v1/characters/${character(0)}/measurements?projectId=${projectId}`,
      headers: auth(), payload: { heightCm: 181, chestCm: 99, waistCm: 82, hipsCm: 96, inseamCm: 81 },
    });
    expect(edit.statusCode, edit.body).toBe(200);
    const r = await app.inject({
      method: 'GET', url: `/v1/characters/${character(0)}/performer?projectId=${projectId}`,
      headers: auth(),
    });
    expect((r.json() as Casting).copiedFrom?.editedSince).toBe(true);
  });

  it("saves a character's measurements back onto the actor who plays it", async () => {
    const r = await app.inject({
      method: 'POST',
      url: `/v1/performers/${performerId}/measurements/from-character?projectId=${projectId}`,
      headers: auth(), payload: { characterId: character(0) },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json().performer as Performer).savedSizes?.['chestCm']).toBe(99);
  });

  it('refuses to save sizes onto an actor who does not play the character', async () => {
    const stranger = await newPerformer('Unrelated Person');
    const r = await app.inject({
      method: 'POST',
      url: `/v1/performers/${stranger}/measurements/from-character?projectId=${projectId}`,
      headers: auth(), payload: { characterId: character(0) },
    });
    expect(r.statusCode).toBe(409);
  });

  /**
   * THE LINK SURVIVES A RE-PARSE. character_performers holds characters.id,
   * which is safe only while a re-parse keeps character ids. Asserted across a
   * real re-parse, because nothing else breaks this class of reference.
   */
  it('keeps the cast link across a re-parse', async () => {
    const before = await app.inject({
      method: 'GET', url: `/v1/characters/${character(0)}/performer?projectId=${projectId}`,
      headers: auth(),
    });
    expect((before.json() as Casting).performer?.id, 'nobody was cast before the re-parse')
      .toBe(performerId);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`,
      headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const after = await app.inject({
      method: 'GET', url: `/v1/characters/${character(0)}/performer?projectId=${projectId}`,
      headers: auth(),
    });
    expect(after.statusCode, 'the character id did not survive the re-parse').toBe(200);
    expect((after.json() as Casting).performer?.id).toBe(performerId);
  }, 180_000);

  it('deleting the actor removes the link and keeps the copied sizes, with their date', async () => {
    const del = await app.inject({ method: 'DELETE', url: `/v1/performers/${performerId}`, headers: auth() });
    expect(del.statusCode, del.body).toBe(200);
    expect(del.json().removed.castLinks).toBe(1);
    expect(del.json().copiedSizesKept).toBe(1);

    const r = await app.inject({
      method: 'GET', url: `/v1/characters/${character(0)}/performer?projectId=${projectId}`,
      headers: auth(),
    });
    const casting = r.json() as Casting;
    expect(casting.performer).toBeNull();
    expect(casting.copiedFrom?.performerId).toBeNull();
    expect(casting.copiedFrom?.copiedAt).toBeTruthy();
    const m = await app.inject({
      method: 'GET', url: `/v1/characters/${character(0)}/measurements?projectId=${projectId}`,
      headers: auth(),
    });
    expect((m.json().measurements as Record<string, unknown>)['heightCm']).toBe(181);
  });
});

describe('another organisation', () => {
  it('cannot see, cast or copy from this organisation’s actors', async () => {
    const mine = await newPerformer('Private Person');
    const theirs = await directory(otherAuth());
    expect(theirs.performers.some((p) => p.id === mine)).toBe(false);

    // FORCE ROW LEVEL SECURITY: even the owner writes inside an org context.
    const otherCharacter = await owner.begin(async (t) => {
      await t`select set_config('app.current_org', ${OTHER_ORG}, true)`;
      const [row] = await t<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${OTHER_ORG}, ${otherProjectId}, 'THE STRANGER', 'The Stranger') returning id`;
      return row;
    });
    const cast = await app.inject({
      method: 'PUT',
      url: `/v1/characters/${otherCharacter?.id ?? ''}/performer?projectId=${otherProjectId}`,
      headers: otherAuth(), payload: { performerId: mine },
    });
    expect(cast.statusCode).toBe(404);
    expect(cast.json().error).toBe('actor not found');

    const patch = await app.inject({
      method: 'PATCH', url: `/v1/performers/${mine}`, headers: otherAuth(), payload: { name: 'Renamed' },
    });
    expect(patch.statusCode).toBe(404);
  });
});

describe('analytics', () => {
  it('bands account for every value, contiguously, in either unit', () => {
    const values = [151, 158.2, 159.9, 160, 171.5, 190.4];
    const cm = bandsOf(values, 'cm');
    expect(cm.reduce((n, b) => n + b.count, 0)).toBe(values.length);
    expect(cm[0]?.from).toBe(150);
    for (let i = 1; i < cm.length; i += 1) expect(cm[i]?.from).toBe(cm[i - 1]?.to);
    const inches = bandsOf(values, 'in');
    expect(inches.reduce((n, b) => n + b.count, 0)).toBe(values.length);
    for (const b of inches) expect(b.to - b.from).toBe(2);
  });

  it('names every band that ties for the most, and none when nothing was banded', () => {
    // 150–155 holds one value, 155–160 holds two, 160–165 holds one.
    const one = busiestOf(bandsOf([151, 158.2, 159.9, 160], 'cm'));
    expect(one.map((b) => [b.from, b.count])).toEqual([[155, 2]]);
    // Two bands hold two each: both are named, so no line can call either "most".
    const tie = busiestOf(bandsOf([151, 152, 171, 172], 'cm'));
    expect(tie.map((b) => b.from)).toEqual([150, 170]);
    expect(busiestOf([])).toEqual([]);
  });

  it('carries its denominator and refuses to chart fewer than three values', async () => {
    const r = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/measurement-analytics?scope=production`,
      headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as {
      population: { total: number; measured: number };
      unmeasured: { id: string }[];
      fields: { key: string; values: number; missing: number; bands: unknown[] | null }[];
    };
    expect(a.population.total).toBe(characterIds.length);
    // Exactly one character is measured so far — the one the copy filled.
    expect(a.population.measured).toBe(1);
    expect(a.unmeasured.length).toBe(characterIds.length - 1);
    const height = a.fields.find((f) => f.key === 'heightCm');
    expect(height?.values).toBe(1);
    expect(height?.missing).toBe(characterIds.length - 1);
    expect(height?.bands, 'one value was charted').toBeNull();
  });

  it('charts once three characters have a value, and every band sums to them', async () => {
    for (const [i, height] of [[1, 165], [2, 172.4]] as const) {
      const r = await app.inject({
        method: 'PUT', url: `/v1/characters/${character(i)}/measurements?projectId=${projectId}`,
        headers: auth(), payload: { heightCm: height },
      });
      expect(r.statusCode, r.body).toBe(200);
    }
    const r = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/measurement-analytics?scope=production&unit=in`,
      headers: auth(),
    });
    const a = r.json() as {
      unit: string;
      fields: {
        key: string;
        values: number;
        bands: { from: number; to: number; count: number }[] | null;
        busiest: { from: number; to: number; count: number }[];
      }[];
    };
    expect(a.unit).toBe('in');
    const height = a.fields.find((f) => f.key === 'heightCm');
    expect(height?.values).toBe(3);
    expect(height?.bands?.reduce((n, b) => n + b.count, 0)).toBe(3);
    // The busiest band is one of the bands drawn, with the largest count among them.
    const top = Math.max(...(height?.bands ?? []).map((b) => b.count));
    expect(height?.busiest.length).toBeGreaterThan(0);
    for (const b of height?.busiest ?? []) {
      expect(b.count).toBe(top);
      expect(height?.bands?.some((d) => d.from === b.from && d.count === b.count)).toBe(true);
    }
  });

  it('counts actors, not characters, in the saved scope', async () => {
    const r = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/measurement-analytics?scope=saved`, headers: auth(),
    });
    const a = r.json() as { population: { label: string; total: number; measured: number } };
    expect(a.population.label).toBe('actors');
    const d = await directory();
    expect(a.population.total).toBe(d.performers.length);
    expect(a.population.measured).toBe(d.performers.filter((p) => p.savedSizes !== null).length);
  });
});
