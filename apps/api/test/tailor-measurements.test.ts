/**
 * MEASUREMENTS THAT REACH THE WORKSHOP (Update 5, Prompt 14f; migration 0131).
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 *   - a request naming a character takes a snapshot of that character's card,
 *     and one naming nobody takes none;
 *   - the team's read lists EVERY field that changed since — chest and waist
 *     both, so a detector that compared only the chest fails here;
 *   - "Send the update" adds a snapshot superseding the newest, keeps the old
 *     one, and says what moved in the request's thread; with nothing changed
 *     it is refused, and a character not on the request is a 404;
 *   - a character removed after sending leaves the card as sent, named.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readChains } from '../src/body/snapshots.js';
import type { OrgTx } from '../src/org-context.js';
import { writeRequest } from '../src/tailor/requests.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { user: '', project: '', vendor: '', vesna: '', dragutin: '' };

const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload: payload as never }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids.user })}`, 'x-org-id': ORG },
});

/** Writes a request the way every send does, in an org transaction. */
async function request(items: { kind: 'character' | 'costume'; characterId: string; changeKey?: string }[], author: 'member' | 'workshop' = 'member'): Promise<string> {
  return owner.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${ORG}, true)`;
    return writeRequest(tx as unknown as OrgTx, {
      orgId: ORG, projectId: ids.project, vendorId: ids.vendor, kind: 'manual', subject: 'Fitting',
      author: author === 'member' ? { kind: 'member', userId: ids.user } : { kind: 'workshop', vendorId: ids.vendor },
      items: items.map((i) => ({ kind: i.kind, characterId: i.characterId, changeKey: i.changeKey ?? null })),
      message: 'Please make these.',
    });
  });
}

interface Chain {
  key: string; characterId: string | null; characterName: string; removed: boolean;
  newest: { id: string; numbers: Record<string, number | string | null>; build: string | null; measuredBy: string | null; supersedesId: string | null };
  previous: { id: string }[];
  changes: { field: string; text: string }[];
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Snapshot Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('snap@test', 'Mira Hale') returning id`;
  ids.user = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ids.user}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  ids.project = p?.id ?? '';
  const [v] = await owner<{ id: string }[]>`
    insert into vendors (org_id, name, address, created_by) values (${ORG}, 'Needle Row', '4 Dock Lane', ${ids.user}::uuid) returning id`;
  ids.vendor = v?.id ?? '';
  for (const [normalized, name] of [['VESNA', 'Vesna'], ['DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic']] as const) {
    const [c] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}, ${normalized}, ${name}) returning id`;
    if (normalized === 'VESNA') ids.vesna = c?.id ?? ''; else ids.dragutin = c?.id ?? '';
  }
  await owner`
    insert into character_measurements (org_id, project_id, character_id, chest_cm, waist_cm, shirt_size, build, measured_on, measured_by)
    values (${ORG}, ${ids.project}, ${ids.vesna}::uuid, 102, 86, 'M', 'woman', '2026-11-12', 'Wardrobe — fitting 2')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('a request naming a character sends their card', () => {
  it('takes one snapshot per named character, as stored; a request naming nobody takes none', async () => {
    const none = await request([]);
    const [{ n: zero } = { n: -1 }] = await owner<{ n: number }[]>`
      select count(*)::int as n from tailor_request_measurements where request_id = ${none}::uuid`;
    expect(zero).toBe(0);

    const id = await request([{ kind: 'character', characterId: ids.vesna }, { kind: 'character', characterId: ids.vesna }]);
    const chains = await owner.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG}, true)`;
      return readChains(tx as unknown as OrgTx, id);
    });
    expect(chains).toHaveLength(1);
    expect(chains[0]?.newest.numbers).toMatchObject({ chestCm: 102, waistCm: 86, hipsCm: null, shirtSize: 'M', notes: null });
    expect(chains[0]?.newest).toMatchObject({ build: 'woman', measuredOn: '2026-11-12', measuredBy: 'Wardrobe — fitting 2', capturedBy: 'Mira Hale' });
  });

  it('a workshop never sends a character\'s numbers: that path throws rather than sending a card with no sender', async () => {
    await expect(request([{ kind: 'character', characterId: ids.vesna }], 'workshop')).rejects.toThrow(/only a member/);
  });
});

describe('the team sees what changed, and sends the update', () => {
  it('lists every changed field, supersedes on Send the update, keeps the old card and says so in the thread', async () => {
    const id = await request([{ kind: 'character', characterId: ids.vesna }]);
    const first = await call('GET', `/v1/tailor-requests/${id}/measurements`);
    expect(first.statusCode, first.body).toBe(200);
    expect((first.json() as { characters: Chain[] }).characters[0]?.changes).toEqual([]);

    await owner`update character_measurements set chest_cm = 104, waist_cm = 88 where character_id = ${ids.vesna}::uuid`;
    const changed = (await call('GET', `/v1/tailor-requests/${id}/measurements`)).json() as { characters: Chain[] };
    expect(changed.characters[0]?.changes.map((c) => c.text)).toEqual(['chest 102 → 104 cm', 'waist 86 → 88 cm']);

    const sent = await call('POST', `/v1/tailor-requests/${id}/measurements`, { characterId: ids.vesna });
    expect(sent.statusCode, sent.body).toBe(201);
    const after = (sent.json() as { characters: Chain[] }).characters;
    expect(after).toHaveLength(1);
    expect(after[0]?.changes).toEqual([]);
    expect(after[0]?.newest.numbers).toMatchObject({ chestCm: 104, waistCm: 88 });
    expect(after[0]?.previous).toHaveLength(1);
    expect(after[0]?.newest.supersedesId).toBe(after[0]?.previous[0]?.id);
    const rows = await owner<{ id: string }[]>`select id from tailor_request_measurements where request_id = ${id}::uuid`;
    expect(rows.map((r) => r.id).sort()).toEqual([after[0]?.newest.id, after[0]?.previous[0]?.id].sort());

    const thread = await owner<{ body: string }[]>`
      select body from tailor_request_messages where request_id = ${id}::uuid order by created_at, id`;
    expect(thread.map((m) => m.body)).toContain('Measurements updated: Vesna — chest 102 → 104 cm, waist 86 → 88 cm.');

    const again = await call('POST', `/v1/tailor-requests/${id}/measurements`, { characterId: ids.vesna });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toMatch(/^Nothing has changed since these were sent on \d{4}-\d{2}-\d{2}\.$/);

    const stranger = await call('POST', `/v1/tailor-requests/${id}/measurements`, { characterId: ids.dragutin });
    expect(stranger.statusCode).toBe(404);
    expect(stranger.json().error).toBe('that character is not on this request');
  });

  /* Named by a costume item, which carries its character: a CHARACTER item
     cannot outlive its character — see the build log's found-not-fixed. */
  it('a character removed after sending leaves the card as sent, named, and with nothing to compare', async () => {
    const id = await request([{ kind: 'costume', characterId: ids.dragutin, changeKey: 'c:DRAGUTIN MILOSAVLJEVIC:p:fp0a1' }]);
    await owner`delete from characters where id = ${ids.dragutin}::uuid`;
    const read = (await call('GET', `/v1/tailor-requests/${id}/measurements`)).json() as { characters: (Chain & { current: unknown })[] };
    expect(read.characters).toHaveLength(1);
    expect(read.characters[0]).toMatchObject({ characterId: null, characterName: 'Dragutin Milosavljevic', removed: true, current: null, changes: [] });
  });
});
