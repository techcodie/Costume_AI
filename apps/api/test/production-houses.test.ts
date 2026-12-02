/**
 * PRODUCTION HOUSES — the list, the refusals, and the merge that never happens.
 *
 * The assertion this file exists for is the NEGATIVE one: `suspectedDuplicates`
 * reports a plausible pair and the two rows are still two rows afterwards.
 * CLAUDE.md's reason is that a wrong merge is indistinguishable from an
 * intended one, so "it offered to merge and did not" is the behaviour, and a
 * test that only checked the suggestion appeared would pass against a version
 * that quietly applied it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

const create = (payload: Record<string, unknown>) => app.inject({
  method: 'POST', url: '/v1/production-houses', headers: auth(), payload,
});

const list = () => app.inject({
  method: 'GET', url: '/v1/production-houses', headers: auth(),
});

async function newHouse(name: string): Promise<string> {
  const r = await create({ name });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json().house as { id: string }).id;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Houses Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('houses@test') returning id`;
  userId = user?.id ?? '';
  expect(userId, 'no user to attribute a house to').not.toBe('');
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'SCRIPT-A') returning id`;
  projectId = project?.id ?? '';
  expect(projectId, 'no project to attach a house to').not.toBe('');

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the directory', () => {
  it('starts empty, and says so without inventing a count', async () => {
    const r = await list();
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { houses: unknown[]; unattributedLegacy: number };
    expect(body.houses).toEqual([]);
    expect(body.unattributedLegacy).toBe(0);
  });

  it('records a house against the authenticated user', async () => {
    const r = await create({ name: 'Backlot Films' });
    expect(r.statusCode, r.body).toBe(201);
    const house = r.json().house as {
      id: string; name: string; retired: boolean; projectCount: number; createdBy: string;
    };
    expect(house.name).toBe('Backlot Films');
    expect(house.retired).toBe(false);
    expect(house.projectCount).toBe(0);
    expect(house.createdBy, 'the house was not attributed to the caller').toBe(userId);
  });

  it('refuses a house with no name', async () => {
    const r = await create({ name: '   ' });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toBe('name is required');
  });

  /** Attribution is not an input: a caller may not sign somebody else's name. */
  it('refuses an attributed createdBy', async () => {
    const r = await create({ name: 'Signed By Someone Else', createdBy: userId });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toBe('attribution is not an input');
  });

  /**
   * The fabricated field is refused BY NAME rather than ignored — a caller
   * sending it believes it recorded something this product does not hold.
   */
  it('refuses a verification or rating field by name', async () => {
    const r = await create({ name: 'Rated House', rating: 5 });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error)
      .toBe('there is no standing on a production house');
  });

  it('refuses the same house differing only by case and spacing, and names the one it has',
    async () => {
      await newHouse('Folded Pictures');
      const r = await create({ name: '  folded PICTURES ' });
      expect(r.statusCode, r.body).toBe(409);
      const body = r.json() as { error: string; house?: { name: string } };
      expect(body.error).toBe('that house is already on this list');
      expect(body.house?.name, 'the refusal did not say which house it already had')
        .toBe('Folded Pictures');
    });
});

describe('suspected duplicates are reported and never applied', () => {
  it('reports a plausible pair, with the reason it suspects them', async () => {
    await newHouse('Dharma Productions');
    await newHouse('Dharma');

    const r = await list();
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as {
      suspectedDuplicates: { houses: { id: string; name: string }[]; sharedTokens: string[] }[];
    };
    const pair = body.suspectedDuplicates
      .find((g) => g.houses.some((h) => h.name === 'Dharma Productions')
        && g.houses.some((h) => h.name === 'Dharma'));
    expect(pair, 'the pair was not suspected at all').toBeDefined();
    expect(pair?.sharedTokens, 'the suggestion did not show its reason')
      .toContain('DHARMA');
  });

  /**
   * WHAT THE SHARED RULE DOES NOT CATCH, ASSERTED SO IT IS NOT MISTAKEN FOR
   * COVERAGE.
   *
   * `suspectedAliases` matches on a PROPER TOKEN SUBSET — every token of the
   * shorter name appearing in the longer one. `Dharma Prod` and `Dharma
   * Productions` share only `DHARMA`; `PROD` is not `PRODUCTIONS`, so no
   * suggestion is made. An ABBREVIATION is therefore invisible to it, exactly
   * as a rename sharing no token is.
   *
   * That limit is the rule's own and is documented in
   * apps/api/src/summary/aliases.ts: it is "a prompt for a person rather than a
   * substitute for one". It is asserted HERE rather than fixed because that
   * function also feeds `/summary` and `/budget`, and widening it would change
   * what those two surfaces suspect about locations — a shared-surface change,
   * not a houses change.
   *
   * This test exists so the gap is a recorded fact rather than a surprise. If
   * somebody later teaches the rule about abbreviations, this goes red and is
   * the place to decide whether that was intended everywhere it applies.
   */
  it('does NOT suspect an abbreviation, which is a limit of the shared rule', async () => {
    await newHouse('Dharma Prod');
    const r = await list();
    const body = r.json() as {
      suspectedDuplicates: { houses: { name: string }[] }[];
    };
    const abbreviation = body.suspectedDuplicates.find(
      (g) => g.houses.some((h) => h.name === 'Dharma Prod')
        && g.houses.some((h) => h.name === 'Dharma Productions'),
    );
    expect(abbreviation, 'the rule now catches abbreviations — see the comment').toBeUndefined();
  });

  /**
   * THE POINT OF THE FILE. A suggestion that quietly became a merge would pass
   * the test above and fail this one.
   */
  it('leaves both rows exactly as they were — nothing is merged', async () => {
    const r = await list();
    const body = r.json() as { houses: { name: string }[] };
    const dharma = body.houses.filter((h) => h.name.startsWith('Dharma'));
    expect(dharma.map((h) => h.name).sort())
      .toEqual(['Dharma', 'Dharma Prod', 'Dharma Productions']);
  });

  it('offers no endpoint that applies one', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/production-houses/merge', headers: auth(),
      payload: { from: 'Dharma Prod', into: 'Dharma Productions' },
    });
    expect(r.statusCode, 'a merge endpoint exists').toBe(404);
  });
});

describe('a house with productions on it cannot be deleted', () => {
  let attached = '';

  beforeAll(async () => {
    attached = await newHouse('Attached House');
    await owner`update projects set production_house_id = ${attached}::uuid
                where id = ${projectId}::uuid`;
  });

  it('counts the productions that name it', async () => {
    const r = await list();
    const body = r.json() as { houses: { id: string; projectCount: number }[] };
    const found = body.houses.find((h) => h.id === attached);
    expect(found?.projectCount, 'the attached production was not counted').toBe(1);
  });

  /**
   * The FK is ON DELETE SET NULL, so allowing this would empty the link on
   * every production that named the house — silently, and indistinguishably
   * from one nobody ever set. That is the defect 0075 exists to fix elsewhere.
   */
  it('refuses the delete, says how many, and names the remedy', async () => {
    const r = await app.inject({
      method: 'DELETE', url: `/v1/production-houses/${attached}`, headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(409);
    const body = r.json() as { error: string; projectCount: number; remedy: string };
    expect(body.error).toBe('that house has productions on it');
    expect(body.projectCount).toBe(1);
    expect(body.remedy).toBe('retire');
  });

  it('retires instead, and the production keeps its house', async () => {
    const r = await app.inject({
      method: 'PATCH', url: `/v1/production-houses/${attached}`, headers: auth(),
      payload: { retired: true },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json().house as { retired: boolean }).retired).toBe(true);

    const [p] = await owner<{ production_house_id: string | null }[]>`
      select production_house_id from projects where id = ${projectId}::uuid`;
    expect(p?.production_house_id, 'retiring the house unlinked the production')
      .toBe(attached);
  });

  it('does not offer a retired house as a suspected duplicate', async () => {
    const r = await list();
    const body = r.json() as { suspectedDuplicates: { houses: { id: string }[] }[] };
    const mentions = body.suspectedDuplicates
      .some((g) => g.houses.some((h) => h.id === attached));
    expect(mentions, 'a retired house was proposed for merging').toBe(false);
  });

  it('deletes a house nothing points at', async () => {
    const spare = await newHouse('Unused House');
    const r = await app.inject({
      method: 'DELETE', url: `/v1/production-houses/${spare}`, headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(204);
  });
});

describe('productions carrying only legacy free text are counted, not hidden', () => {
  it('counts a project whose house is text with no link', async () => {
    const [legacy] = await owner<{ id: string }[]>`
      insert into projects (org_id, title, production_house)
      values (${ORG}, 'SCRIPT-B', 'Typed Only Pictures') returning id`;
    expect(legacy?.id, 'no legacy project to count').toBeDefined();

    const r = await list();
    const body = r.json() as { unattributedLegacy: number };
    /*
     * A TRUE BUT PARTIAL ANSWER, ON THE INTERFACE. The house exists; we cannot
     * say who asserted it, so 0074 left it. CLAUDE.md: count it, and put the
     * count where the caller decides what it means rather than in a log.
     */
    expect(body.unattributedLegacy, 'a legacy house was silently dropped from the picture')
      .toBeGreaterThan(0);
  });
});

describe('the content-type vocabulary', () => {
  it('is readable, ordered, and every type is selectable', async () => {
    const r = await app.inject({
      method: 'GET', url: '/v1/content-types', headers: auth(),
    });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { contentTypes: { key: string; enabled: boolean }[] };
    // 0074's five, 0136's four (preview36's Content Types) and 0148's seven (the teacher's wizard), in the vocabulary's own order.
    expect(body.contentTypes.map((c) => c.key))
      .toEqual(['feature', 'series', 'ad_film', 'ott', 'music_video', 'reality_show', 'theatre', 'documentary', 'short',
        'web_series', 'tv_commercial', 'fashion_shoot', 'social_film', 'live_concert', 'events', 'wedding']);
    expect(body.contentTypes.every((c) => c.enabled)).toBe(true);
  });

  /** A new type is a migration. The table carries no write grant at all. */
  it('offers no way to add one over HTTP', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/content-types', headers: auth(),
      payload: { key: 'web_short', label: 'Web Short' },
    });
    expect(r.statusCode, 'a content-type write endpoint exists').toBe(404);
  });
});
