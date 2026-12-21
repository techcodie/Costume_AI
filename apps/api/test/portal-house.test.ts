/**
 * PREVIEW36 COMPLETION — one production, as its production house reads it
 * (routes/portal-house.ts).
 *
 * Pinned here:
 *   - the house a production linked reads its team, scenes, characters and
 *     script, and every count is the database's;
 *   - a team member reaches the house as a name, a designation and a
 *     department — no phone, email, city or dates, which the design does not
 *     show a house;
 *   - every one of the six routes is the same 404 to a house of ANOTHER
 *     production, to a cast member and a director of THIS one, to the studio's
 *     own owner, for an archived production and for a malformed id; a house of
 *     another organisation reads nothing of this one;
 *   - the routes only read: every route under the house's production is a GET.
 *
 * Cross-tenant tiers (CLAUDE.md): these routes touch the DATABASE only — no
 * object storage, cache or queue — so the tenant assertions are row-level,
 * and the refusals' bodies are identical, so an answer never confirms an id.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f4f4f4f4-f4f4-4f4f-8f4f-f4f4f4f4f4f4';
const OTHER_ORG = 'f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f5f5';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { project: '', other: '', archived: '', foreign: '', vesna: '', dragutin: '', gown: '', coat: '', lost: '' };

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const get = (who: string, url: string, org = ORG) => app.inject({ method: 'GET', url, headers: h(who, org) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
/** A scene's fingerprint, shaped as the parser's are (32 hex), so its `p:` key passes costumes_scene_key_shape. */
const FP = (i: number): string => (i + 10).toString(16).padStart(32, '0');
const KEY = (i: number): string => `p:${FP(i)}`;

/** Every route of the house's view of one production, for a production id. */
const ROUTES = (projectId: string): string[] => [
  `/v1/portal/house/${projectId}`,
  `/v1/portal/house/${projectId}/team`,
  `/v1/portal/house/${projectId}/breakdown`,
  `/v1/portal/house/${projectId}/scenes/${KEY(0)}`,
  `/v1/portal/house/${projectId}/characters/${ids.vesna}`,
  `/v1/portal/house/${projectId}/script`,
  `/v1/portal/house/${projectId}/proposal`, // the proposal as it was sent (routes/portal-house.ts)
];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'House Studio')`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER_ORG}, ${OTHER_ORG}, 'Elsewhere Studio')`;
  for (const [who, org, role] of [
    ['designer', ORG, 'owner'], ['house', ORG, 'guest'], ['otherHouse', ORG, 'guest'], ['actor', ORG, 'guest'], ['director', ORG, 'guest'],
    ['foreignHouse', OTHER_ORG, 'guest'], ['foreignOwner', OTHER_ORG, 'owner'],
  ] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@house.test`}, ${who}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const by = users['designer'] ?? '';
  const houseRow = await one(owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Pravah Pictures', ${by}::uuid) returning id`);
  ids.project = await one(owner<{ id: string }[]>`insert into projects (org_id, title, content_type, production_house_id) values (${ORG}, 'Monsoon Letters', 'feature', ${houseRow}::uuid) returning id`);
  ids.other = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Other Film') returning id`);
  ids.archived = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Shelved Film') returning id`);
  ids.foreign = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER_ORG}, 'Elsewhere Film') returning id`);

  const script = await one(owner<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
    values (${ORG}, ${ids.project}::uuid, ${'b'.repeat(64)}, 'fountain', 'test', 'ready') returning id`);
  ids.vesna = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}::uuid, 'VESNA', 'Vesna') returning id`);
  ids.dragutin = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}::uuid, 'DRAGUTIN', 'Dragutin') returning id`);
  // Three scenes: Vesna with Dragutin, Vesna alone, Dragutin alone. No printed numbers, so labels are positions.
  const scenes: [string, string, string[]][] = [
    ['INT. WAR ROOM - NIGHT', 'Maps on the table.', ['VESNA', 'DRAGUTIN']],
    ['EXT. RIVER - DAY', 'The water is high.', ['VESNA']],
    ['INT. OFFICE - DAY', 'A clock ticks.', ['DRAGUTIN']],
  ];
  for (const [i, [slug, body, cues]] of scenes.entries()) {
    const scene = await one(owner<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
      values (${ORG}, ${ids.project}::uuid, ${script}::uuid, ${i}, ${1000 * (i + 1)}, ${FP(i)}, ${`sfp-${i}`}, 0, ${slug}, ${owner.array(['X'])}, ${body}, 'slug.intext.v1') returning id`);
    for (const cue of cues) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${ORG}, ${scene}::uuid, ${cue === 'VESNA' ? ids.vesna : ids.dragutin}::uuid, ${cue}, true, true, 2)`;
    }
  }
  const performer = await one(owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Mira Kapoor', ${by}::uuid) returning id`);
  await owner`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${ids.vesna}::uuid, ${performer}::uuid, ${ORG}, ${by}::uuid)`;
  // Vesna's gown is tied to scene 1; Dragutin's coat to scene 1 too; a third look names a scene no longer there.
  ids.gown = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, scene_key, config) values
    (${ORG}, ${ids.project}::uuid, ${ids.vesna}::uuid, 'Ball gown', ${KEY(0)}, ${owner.json({ components: { top: 'Silk bodice', bottom: 'Full skirt' }, accessories: ['Gloves'] })}) returning id`);
  ids.coat = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, scene_key, config) values
    (${ORG}, ${ids.project}::uuid, ${ids.dragutin}::uuid, 'Greatcoat', ${KEY(0)}, ${owner.json({ components: { outerwear: 'Wool greatcoat' } })}) returning id`);
  ids.lost = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, scene_key) values
    (${ORG}, ${ids.project}::uuid, ${ids.vesna}::uuid, 'Travel cape', 'u:00000000-0000-0000-0000-000000000000') returning id`);

  // The team, with the contact details a house is NOT shown.
  const lead = await one(owner<{ id: string }[]>`insert into project_team_members (org_id, project_id, client_id, position, name, role, department, mobile, email, city, from_on, created_by)
    values (${ORG}, ${ids.project}::uuid, 'tm-lead', 0, 'Asha Rao', 'Costume designer', 'Costume', '+91 90000 00001', 'asha@team.test', 'Mumbai', '2026-11-01', ${by}::uuid) returning id`);
  await owner`insert into project_team_members (org_id, project_id, client_id, position, name, role, department, mobile, reports_to, created_by)
    values (${ORG}, ${ids.project}::uuid, 'tm-assist', 1, 'Dev Patil', 'Assistant designer', 'Costume', '+91 90000 00002', ${lead}::uuid, ${by}::uuid)`;
  await owner`insert into project_team_members (org_id, project_id, client_id, position, name, created_by) values (${ORG}, ${ids.other}::uuid, 'tm-other', 0, 'Not On This One', ${by}::uuid)`;

  await owner`insert into proposals (org_id, project_id, status, sent_at, created_by) values (${ORG}, ${ids.project}::uuid, 'sent', now(), ${by}::uuid)`;
  for (const [who, project, role, character, org] of [
    ['house', ids.project, 'production_house', null, ORG], ['otherHouse', ids.other, 'production_house', null, ORG],
    ['house', ids.archived, 'production_house', null, ORG],
    ['actor', ids.project, 'cast', ids.vesna, ORG], ['director', ids.project, 'director', null, ORG],
    ['foreignHouse', ids.foreign, 'production_house', null, OTHER_ORG],
  ] as const) {
    await owner`insert into project_members (org_id, project_id, user_id, role, character_id) values (${org}, ${project}::uuid, ${users[who] ?? ''}::uuid, ${role}, ${character})`;
  }
  // Archived after its house was linked: an archived production refuses new rows.
  await owner`update projects set archived_at = now() where id = ${ids.archived}::uuid`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the house a production linked reads it', () => {
  it('the production: its title, format and house, its proposal, and the counts', async () => {
    const r = await get('house', `/v1/portal/house/${ids.project}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({
      project: { id: ids.project, title: 'Monsoon Letters', contentType: 'feature', contentLabel: 'Feature Film', house: 'Pravah Pictures' },
      proposal: 'sent',
      counts: { team: 2, scenes: 3, looks: 3, awaitingNotes: 0 },
    });
  });

  it('0168: the house opening its production dates the waiting proposal’s first view, once; a refused reader dates nothing', async () => {
    const viewedAt = async (): Promise<string | null> => (await owner<{ v: Date | null }[]>`
      select viewed_at as v from proposals where project_id = ${ids.project}::uuid`)[0]?.v?.toISOString() ?? null;
    await owner`update proposals set viewed_at = null where project_id = ${ids.project}::uuid`;
    expect((await get('designer', `/v1/portal/house/${ids.project}`)).statusCode).toBe(404);
    expect(await viewedAt()).toBeNull();
    expect((await get('house', `/v1/portal/house/${ids.project}`)).statusCode).toBe(200);
    const first = await viewedAt();
    expect(first).not.toBeNull();
    await get('house', `/v1/portal/house/${ids.project}`);
    expect(await viewedAt()).toBe(first);
  });

  it('the team: a name, a designation, a department and who they report to — nothing else', async () => {
    const r = await get('house', `/v1/portal/house/${ids.project}/team`);
    expect(r.statusCode, r.body).toBe(200);
    const { members } = r.json() as { members: Record<string, unknown>[] };
    expect(members).toHaveLength(2);
    expect(members).toEqual([
      { id: 'tm-lead', name: 'Asha Rao', role: 'Costume designer', department: 'Costume', reportsToId: null },
      { id: 'tm-assist', name: 'Dev Patil', role: 'Assistant designer', department: 'Costume', reportsToId: 'tm-lead' },
    ]);
    // The contact details are in the rows; none of them is in the answer.
    expect(r.body).not.toContain('90000');
    expect(r.body).not.toContain('asha@team.test');
    expect(r.body).not.toContain('Mumbai');
  });

  it('scenes and characters: each scene by key with who speaks and its looks; each character with the actor linked', async () => {
    const r = await get('house', `/v1/portal/house/${ids.project}/breakdown`);
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as {
      scenes: { key: string; label: string; heading: string; characters: { id: string; name: string }[]; looks: number; garments: number }[];
      characters: { id: string; name: string; actor: string | null; scenes: number; looks: number; garments: number }[];
    };
    expect(b.scenes).toHaveLength(3);
    expect(b.scenes.map((s) => s.key)).toEqual([KEY(0), KEY(1), KEY(2)]);
    // The mark was "(position)"; it is now the one spelling every paper surface uses, "(our count)"
    // (web lib/format.ts OUR_COUNT_MARK), so a reader never meets two spellings of one fact. The fixture prints no
    // scene numbers, so the label is still our count; only the mark's spelling moved.
    expect(b.scenes.map((s) => s.label)).toEqual(['#1 (our count)', '#2 (our count)', '#3 (our count)']);
    // Who speaks, compared as sets: the loader's order of cues is its own, and a cue is matched by identity.
    expect(b.scenes.map((s) => s.characters.map((c) => c.id).sort())).toEqual([[ids.vesna, ids.dragutin].sort(), [ids.vesna], [ids.dragutin]]);
    // Scene 1 has the gown (3 garments) and the coat (1); the other two have no look tied to them.
    expect(b.scenes.map((s) => [s.looks, s.garments])).toEqual([[2, 4], [0, 0], [0, 0]]);
    expect(b.characters).toHaveLength(2);
    expect(b.characters.map((c) => [c.id, c.actor, c.scenes, c.looks, c.garments])).toEqual([
      [ids.dragutin, null, 2, 1, 1],
      [ids.vesna, 'Mira Kapoor', 2, 2, 3],
    ]);
  });

  it('one scene: its text, who speaks, and their looks for THIS scene only', async () => {
    const r = await get('house', `/v1/portal/house/${ids.project}/scenes/${KEY(0)}`);
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as { scene: { key: string; body: string; heading: string }; characters: { id: string; actor: string | null; looks: { costumeId: string; garments: string[] }[] }[] };
    // displayNumber and bodyElements (23 Nov 2026): what the page sets the text from. This
    // scene was written with no classified lines and no printed number, so both say so.
    // "(position)" became "(our count)": see the scenes test above.
    // headingCorrection (21 Dec 2026): nobody corrected this heading, so it says none.
    expect(b.scene).toEqual({ key: KEY(0), label: '#1 (our count)', heading: 'INT. WAR ROOM - NIGHT', body: 'Maps on the table.', displayNumber: null, bodyElements: [], headingCorrection: null });
    expect(b.characters).toHaveLength(2);
    const byId = new Map(b.characters.map((c) => [c.id, c]));
    expect(byId.get(ids.vesna)?.looks.map((l) => l.costumeId)).toEqual([ids.gown]);
    expect(byId.get(ids.dragutin)?.looks.map((l) => l.costumeId)).toEqual([ids.coat]);
    expect(byId.get(ids.vesna)?.actor).toBe('Mira Kapoor');
    expect(byId.get(ids.vesna)?.looks[0]?.garments).toEqual(['Silk bodice', 'Full skirt', 'Gloves']);
    expect((await get('house', `/v1/portal/house/${ids.project}/scenes/p:nope`)).statusCode).toBe(404);
  });

  it('one character: the scenes they speak in, and every look — a scene that is gone is marked, not dropped', async () => {
    const r = await get('house', `/v1/portal/house/${ids.project}/characters/${ids.vesna}`);
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as { character: { actor: string | null }; scenes: { key: string; looks: { costumeId: string }[] }[]; looks: { costumeId: string; sceneLabel: string | null; sceneMissing: boolean }[] };
    expect(b.character.actor).toBe('Mira Kapoor');
    expect(b.scenes.map((s) => [s.key, s.looks.map((l) => l.costumeId)])).toEqual([[KEY(0), [ids.gown]], [KEY(1), []]]);
    expect(b.looks).toHaveLength(2);
    // "(position)" became "(our count)": see the scenes test above.
    expect(b.looks.map((l) => [l.costumeId, l.sceneLabel, l.sceneMissing])).toEqual([[ids.gown, '#1 (our count)', false], [ids.lost, null, true]]);
    // A character of another production is not this production's.
    expect((await get('house', `/v1/portal/house/${ids.project}/characters/00000000-0000-0000-0000-000000000000`)).statusCode).toBe(404);
  });

  it('the script: every scene in order, with its text and who speaks', async () => {
    const r = await get('house', `/v1/portal/house/${ids.project}/script`);
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as { scenes: { key: string; body: string; displayNumber?: unknown; bodyElements?: unknown; pageStart?: unknown }[]; counts: Record<string, number> };
    expect(b.scenes).toHaveLength(3);
    expect(b.scenes.map((s) => [s.key, s.body])).toEqual([[KEY(0), 'Maps on the table.'], [KEY(1), 'The water is high.'], [KEY(2), 'A clock ticks.']]);
    // The layout fields travel with every scene (23 Nov 2026): present on each, and empty here
    // because these scenes were written with no classified lines, no number and no pages.
    expect(b.scenes.map((s) => [s.displayNumber, s.bodyElements, s.pageStart])).toEqual([[null, [], null], [null, [], null], [null, [], null]]);
    expect(b.counts).toEqual({ scenes: 3, characters: 2, looks: 3, garments: 4 });
  });
});

describe('nobody else reads it', () => {
  const refusedAll = async (who: string, projectId: string, org = ORG): Promise<string[]> => {
    const wrong: string[] = [];
    for (const url of ROUTES(projectId)) {
      const r = await get(who, url, org);
      if (r.statusCode !== 404 || (r.json() as { error?: string }).error !== 'production not found') wrong.push(`${url} → ${r.statusCode} ${r.body.slice(0, 80)}`);
    }
    return wrong;
  };

  it('has seven routes to try — an empty list would pass vacuously', () => {
    expect(ROUTES(ids.project)).toHaveLength(7);
  });

  it('a house of ANOTHER production in the same studio gets the 404 a missing production gets', async () => {
    expect(await refusedAll('otherHouse', ids.project)).toEqual([]);
  });

  it('a cast member and the director of THIS production are not its house', async () => {
    expect(await refusedAll('actor', ids.project)).toEqual([]);
    expect(await refusedAll('director', ids.project)).toEqual([]);
  });

  it('the studio’s own owner is not the house either', async () => {
    expect(await refusedAll('designer', ids.project)).toEqual([]);
  });

  it('an archived production, and an id that is not one, read absent', async () => {
    expect(await refusedAll('house', ids.archived)).toEqual([]);
    expect(await refusedAll('house', 'not-a-uuid')).toEqual([]);
    expect(await refusedAll('house', '00000000-0000-0000-0000-000000000000')).toEqual([]);
  });

  it('a house of another organisation: refused here, and this production reads absent from its own', async () => {
    for (const url of ROUTES(ids.project)) {
      // Not a member of this studio at all: the studio's door, before any production is looked at.
      expect([401, 403], url).toContain((await get('foreignHouse', url, ORG)).statusCode);
    }
    // In its own studio, this production's id names nothing it can see (RLS), so the same 404.
    expect(await refusedAll('foreignHouse', ids.project, OTHER_ORG)).toEqual([]);
    expect(await refusedAll('foreignOwner', ids.project, OTHER_ORG)).toEqual([]);
  });

  it('only reads: every route under a house’s production is a GET', () => {
    const under = app.registeredRoutes.filter((r) => r.url.startsWith('/v1/portal/house/:projectId'));
    expect(under.length).toBe(7);
    expect(under.filter((r) => r.method !== 'GET').map((r) => `${r.method} ${r.url}`)).toEqual([]);
  });
});
