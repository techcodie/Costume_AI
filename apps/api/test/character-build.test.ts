/**
 * CHOOSING A CHARACTER'S BODY IS NOT MEASURING THEM — over HTTP, against a
 * real Postgres.
 *
 * `PUT /v1/characters/:id/build` stores the woman's or man's body a stand-in
 * photograph is shown on (0131 `build`). For a character nobody has measured
 * that creates a measurement row holding nothing but the build, so every
 * place that asked "is there a row?" to mean "is this character measured?"
 * would now say yes about somebody nobody has held a tape to. Claims:
 *
 *   1. the choice is stored and read back, on a character with no numbers;
 *   2. such a character is still NOT measured — on the roster, in the Sizes
 *      analytics and the size universe, in the next
 *      step, in Needs me — and the roster sends the build beside it;
 *   3. choosing on a measured character keeps every number;
 *   4. a value outside man / woman / child / null is refused, and another
 *      organisation's character is a 404;
 *   5. the feed says "updated", never "measured", for a choice or for a
 *      profile with no number in it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { recordedSql } from '../src/body/measurement-columns.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b11db11d-b11d-4b11-8b11-b11db11db11d';
const OTHER_ORG = 'b12db12d-b12d-4b12-8b12-b12db12db12d';

let app: FastifyInstance;
const ids = { user: '', otherUser: '', project: '', otherProject: '', chosen: '', measured: '', notesOnly: '', otherCharacter: '' };

const call = (
  method: 'GET' | 'PUT', url: string, payload?: unknown, who: 'mine' | 'other' = 'mine',
) => app.inject({
  method, url,
  headers: {
    authorization: `Bearer ${app.jwt.sign({ sub: who === 'mine' ? ids.user : ids.otherUser })}`,
    'x-org-id': who === 'mine' ? ORG : OTHER_ORG,
  },
  ...(payload === undefined ? {} : { payload: payload as object }),
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    for (const [org, name] of [[ORG, 'Build Co'], [OTHER_ORG, 'Elsewhere Build Co']] as const) {
      await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
    }
    const [u] = await owner<{ id: string }[]>`insert into users (email) values ('build@test') returning id`;
    const [o] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-build@test') returning id`;
    ids.user = u?.id ?? '';
    ids.otherUser = o?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ids.user}::uuid, 'designer')`;
    await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${ids.otherUser}::uuid, 'designer')`;
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Build') returning id`;
    const [op] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER_ORG}, 'Elsewhere') returning id`;
    ids.project = p?.id ?? '';
    ids.otherProject = op?.id ?? '';
    const character = async (org: string, project: string, name: string): Promise<string> => {
      const [c] = await owner<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${org}, ${project}, ${name.toUpperCase()}, ${name}) returning id`;
      return c?.id ?? '';
    };
    ids.chosen = await character(ORG, ids.project, 'Vesna');
    ids.measured = await character(ORG, ids.project, 'Dragutin Milosavljevic');
    ids.notesOnly = await character(ORG, ids.project, 'Harbour Master');
    ids.otherCharacter = await character(OTHER_ORG, ids.otherProject, 'Harbour');
  } finally {
    await owner.end({ timeout: 5 });
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
});

interface RosterEntry { id: string; hasMeasurements: boolean; bodyBuild: string | null }

async function roster(): Promise<Map<string, RosterEntry>> {
  const r = await call('GET', `/v1/projects/${ids.project}/characters`);
  expect(r.statusCode, r.body).toBe(200);
  const characters = r.json().characters as RosterEntry[];
  /* Counted first: a map built from an empty roster would make every lookup below vacuous. */
  expect(characters).toHaveLength(3);
  return new Map(characters.map((c) => [c.id, c]));
}

async function verbs(characterId: string): Promise<string[]> {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return (await owner<{ verb: string }[]>`
      select verb from activity_events where entity_identity = ${characterId} order by created_at, id`).map((r) => r.verb);
  } finally {
    await owner.end({ timeout: 5 });
  }
}

describe('a character\'s body, chosen before anyone measures them', () => {
  it('stores the choice on a character with no numbers, and reads it back', async () => {
    const put = await call('PUT', `/v1/characters/${ids.chosen}/build?projectId=${ids.project}`, { build: 'woman' });
    expect(put.statusCode, put.body).toBe(200);
    const m = put.json().measurements as Record<string, unknown>;
    expect(m['build']).toBe('woman');
    expect(m['chestCm']).toBeNull();

    const read = await call('GET', `/v1/characters/${ids.chosen}/measurements?projectId=${ids.project}`);
    expect(read.statusCode, read.body).toBe(200);
    expect((read.json().measurements as Record<string, unknown>)['build']).toBe('woman');
  });

  it('is still not measured: the roster says so and sends the build beside it', async () => {
    const one = (await roster()).get(ids.chosen);
    expect(one, 'the chosen character is on the roster').toBeDefined();
    expect(one?.hasMeasurements).toBe(false);
    expect(one?.bodyBuild).toBe('woman');
  });

  it('the Sizes analytics and the size universe count them as not measured either', async () => {
    const a = await call('GET', `/v1/projects/${ids.project}/measurement-analytics?scope=production`);
    expect(a.statusCode, a.body).toBe(200);
    const unmeasured = (a.json().unmeasured as { id: string }[]).map((u) => u.id);
    /* Counted first: an empty list would make the containment below vacuous. */
    expect(unmeasured.length).toBeGreaterThan(0);
    expect(unmeasured).toContain(ids.chosen);

    const u = await call('GET', `/v1/size-universe/cast?production=${ids.project}`);
    expect(u.statusCode, u.body).toBe(200);
    const cast = u.json().characters as { id: string; measured: boolean }[];
    expect(cast.length).toBeGreaterThan(0);
    expect(cast.find((c) => c.id === ids.chosen)?.measured).toBe(false);
  });

  it('the next step is still to measure them, and Needs me still lists them', async () => {
    const step = await call('GET', `/v1/next-step/character/${ids.chosen}`);
    expect(step.statusCode, step.body).toBe(200);
    expect((step.json() as { step: { key: string } | null }).step?.key).toBe('measure');

    const needs = await call('GET', '/v1/needs-me');
    expect(needs.statusCode, needs.body).toBe(200);
    const body = needs.json() as { sources: { key: string; items: { id: string }[] }[]; failed: string[] };
    expect(body.failed, 'the unmeasured list was read, not skipped').not.toContain('unmeasured');
    const sources = body.sources;
    const unmeasured = sources.find((s) => s.key === 'unmeasured');
    expect(unmeasured, 'Needs me has an unmeasured list').toBeDefined();
    expect((unmeasured?.items ?? []).map((i) => i.id)).toContain(ids.chosen);
  });

  it('the feed says the body was chosen, as an update — never "measured"', async () => {
    expect(await verbs(ids.chosen)).toEqual(['updated']);
  });

  it('choosing on a measured character keeps every number, and the roster still counts them', async () => {
    const put = await call('PUT', `/v1/characters/${ids.measured}/measurements?projectId=${ids.project}`, { chestCm: 102, waistCm: 86 });
    expect(put.statusCode, put.body).toBe(200);
    const chose = await call('PUT', `/v1/characters/${ids.measured}/build?projectId=${ids.project}`, { build: 'man' });
    expect(chose.statusCode, chose.body).toBe(200);
    const m = chose.json().measurements as Record<string, unknown>;
    expect(m['chestCm']).toBe(102);
    expect(m['waistCm']).toBe(86);
    expect(m['build']).toBe('man');
    const one = (await roster()).get(ids.measured);
    expect(one?.hasMeasurements).toBe(true);
    expect(one?.bodyBuild).toBe('man');
    expect(await verbs(ids.measured)).toEqual(['measured', 'updated']);
  });

  it('a profile of notes alone is recorded and counted, but the feed calls it an update', async () => {
    const put = await call('PUT', `/v1/characters/${ids.notesOnly}/measurements?projectId=${ids.project}`, { notes: 'Fitting on Tuesday' });
    expect(put.statusCode, put.body).toBe(200);
    expect((await roster()).get(ids.notesOnly)?.hasMeasurements).toBe(true);
    expect(await verbs(ids.notesOnly)).toEqual(['updated']);
  });

  it('a child or null is accepted, anything else refused, and nothing is written by a refusal', async () => {
    const child = await call('PUT', `/v1/characters/${ids.chosen}/build?projectId=${ids.project}`, { build: 'child' });
    expect(child.statusCode, child.body).toBe(200);
    for (const bad of ['girl', '', 3, undefined]) {
      const r = await call('PUT', `/v1/characters/${ids.chosen}/build?projectId=${ids.project}`, bad === undefined ? {} : { build: bad });
      expect(r.statusCode, `build ${JSON.stringify(bad)}`).toBe(400);
    }
    expect((await roster()).get(ids.chosen)?.bodyBuild).toBe('child');
    const cleared = await call('PUT', `/v1/characters/${ids.chosen}/build?projectId=${ids.project}`, { build: null });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect((await roster()).get(ids.chosen)?.bodyBuild).toBeNull();
  });

  it('another organisation\'s character is a 404, and its row is untouched', async () => {
    const r = await call('PUT', `/v1/characters/${ids.otherCharacter}/build?projectId=${ids.project}`, { build: 'woman' });
    expect(r.statusCode, r.body).toBe(404);
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner`select 1 from character_measurements where character_id = ${ids.otherCharacter}::uuid`;
      expect(rows).toHaveLength(0);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});

describe('recordedSql', () => {
  it('refuses anything that is not a plain alias', () => {
    expect(() => recordedSql('m; drop table x')).toThrow(/not an alias/);
    expect(recordedSql('m')).toMatch(/^num_nonnulls\(m\.height_cm, .*\) > 0$/);
    expect(recordedSql('m')).not.toContain('m.build');
    expect(recordedSql('m')).not.toContain('m.preferred_unit');
  });
});
